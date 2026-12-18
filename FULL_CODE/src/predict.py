"""Module F & G: Cost-optimal decision layer, inference engine (<200ms/patient),
and official submission writer.
"""
from __future__ import annotations

import os
import time
from typing import Any

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("LOKY_MAX_CPU_COUNT", str(os.cpu_count() or 1))

import joblib  # noqa: E402
import numpy as np
import pandas as pd
from scipy.sparse import hstack

from .config import (
    COST_ABSTAIN_ASSESSABLE,
    COST_MISSED_EMERGENCY,
    COST_OVER_CAP,
    COST_OVER_PER_LEVEL,
    COST_UNDER_PER_LEVEL,
    MODELS_DIR,
    RED_FLAG_CODES,
    SUBMISSION_PATH,
)
from .features import build_features
from .rules import RuleEvalResult, apply_post_ml_escalation

# Precompute 5x5 cost matrix C[true_idx 0..4, pred_idx 0..4] matching evaluate.py
_COST_MATRIX = np.zeros((5, 5), dtype=float)
for _t in range(1, 6):
    for _p in range(1, 6):
        if _t <= 2:
            _COST_MATRIX[_t - 1, _p - 1] = 0.0 if _p <= 2 else COST_MISSED_EMERGENCY
        elif _p > _t:
            _COST_MATRIX[_t - 1, _p - 1] = COST_UNDER_PER_LEVEL * (_p - _t)
        elif _p < _t:
            _COST_MATRIX[_t - 1, _p - 1] = min(COST_OVER_PER_LEVEL * (_t - _p), COST_OVER_CAP)
        else:
            _COST_MATRIX[_t - 1, _p - 1] = 0.0


def cost_optimal_actions(
    p_levels: np.ndarray,
    p_emerg_bin: np.ndarray,
    p_unassess: np.ndarray,
    safety_boost: float = 1.0,
    emerg_blend: float = 0.5,
    abstain_thresh: float = 0.45,
) -> tuple[list[int | str], np.ndarray, np.ndarray]:
    """Choose action in {1, 2, 3, 4, 5, ABSTAIN} minimizing expected cost.

    Args:
        p_levels: (N, 5) calibrated probabilities for levels 1..5
        p_emerg_bin: (N,) calibrated binary emergency probability
        p_unassess: (N,) calibrated probability that assessable == 0
        safety_boost: >= 1.0 multiplier on missed-emergency cost to enforce target recall
        emerg_blend: weight for blending binary emergency probability into P(L1+L2)
        abstain_thresh: calibrated P(unassessable) floor before abstaining
    """
    n = len(p_levels)
    p = np.clip(p_levels.copy(), 1e-6, 1.0)
    p /= p.sum(axis=1, keepdims=True)

    # Blend level-sum emergency prob with dedicated binary emergency expert
    p_em_lvl = p[:, 0] + p[:, 1]
    p_em = np.clip((1.0 - emerg_blend) * p_em_lvl + emerg_blend * p_emerg_bin, 1e-6, 0.9999)

    # Rescale L1/L2 and L3/L4/L5 so p[:,0]+p[:,1] == p_em while keeping internal ratios
    p_non = np.maximum(1.0 - p_em_lvl, 1e-6)
    p_adj = np.zeros_like(p)
    p_adj[:, 0] = p[:, 0] * (p_em / np.maximum(p_em_lvl, 1e-6))
    p_adj[:, 1] = p[:, 1] * (p_em / np.maximum(p_em_lvl, 1e-6))
    for k in range(2, 5):
        p_adj[:, k] = p[:, k] * ((1.0 - p_em) / p_non)

    # Build effective cost matrix (optionally boosting missed-emergency penalty for high recall)
    cost_mat = _COST_MATRIX.copy()
    cost_mat[0:2, 2:5] = COST_MISSED_EMERGENCY * safety_boost

    exp_costs = p_adj @ cost_mat  # (N, 5)
    # Expected cost of ABSTAIN = 1.5 * P(assessable=1) * P(non-emergency)
    cost_abstain = COST_ABSTAIN_ASSESSABLE * (1.0 - np.clip(p_unassess, 0.0, 1.0)) * (1.0 - p_em)

    actions: list[int | str] = []
    confs = np.zeros(n, dtype=float)
    for i in range(n):
        best_lvl = int(np.argmin(exp_costs[i])) + 1
        # Preserve L1 when P(L1) is clearly dominant over L2 (since cost(t<=2, p<=2)==0 for both)
        if best_lvl == 2 and p_adj[i, 0] > p_adj[i, 1] and p_adj[i, 0] >= 0.35:
            best_lvl = 1

        if p_unassess[i] >= abstain_thresh and cost_abstain[i] <= exp_costs[i, best_lvl - 1]:
            actions.append("ABSTAIN")
            confs[i] = float(max(p_unassess[i], 0.5))
        else:
            actions.append(best_lvl)
            confs[i] = float(np.max(p_adj[i]))

    return actions, confs, p_adj


class TriageEngine:
    """Loaded inference engine supporting fast single-visit and batch triage."""

    def __init__(self, bundle: dict[str, Any]) -> None:
        self.bundle = bundle
        self.tab_cols: list[str] = bundle["tab_cols"]
        self.tfidf_word = bundle["tfidf_word"]
        self.tfidf_char = bundle["tfidf_char"]
        self.tab_imputer = bundle["tab_imputer"]
        self.tab_scaler = bundle["tab_scaler"]
        self.svd = bundle["svd"]
        self.lr_level = bundle["lr_level"]
        self.lr_emerg = bundle["lr_emerg"]
        self.lr_dept = bundle["lr_dept"]
        self.rf_models: dict[str, Any] = bundle["rf_models"]
        self.rf_thresholds: dict[str, float] = bundle["rf_thresholds"]
        self.hgb_level = bundle["hgb_level"]
        self.hgb_emerg = bundle["hgb_emerg"]
        self.hgb_unassess = bundle["hgb_unassess"]
        self.cal_level_isos = bundle["cal_level_isos"]
        self.cal_emerg_iso = bundle["cal_emerg_iso"]
        self.cal_unassess_iso = bundle.get("cal_unassess_iso")
        self.safety_boost = float(bundle.get("safety_boost", 1.15))
        self.emerg_blend = float(bundle.get("emerg_blend", 0.5))
        self.abstain_thresh = float(bundle.get("abstain_thresh", 0.45))
        # Pre-stack the 30 one-vs-rest linear red-flag models into a single matrix for fast inference
        self._rf_active_idx: list[int] = []
        rf_weights: list[np.ndarray] = []
        rf_biases: list[float] = []
        for idx, code in enumerate(RED_FLAG_CODES):
            clf = self.rf_models.get(code)
            if clf is not None and hasattr(clf, "coef_"):
                self._rf_active_idx.append(idx)
                rf_weights.append(clf.coef_[0])
                rf_biases.append(float(clf.intercept_[0]))
        self._rf_w_t = np.vstack(rf_weights).T if rf_weights else None
        self._rf_b = np.array(rf_biases, dtype=float) if rf_biases else None

        # Precompute linear feature names & contiguous weight blocks for low-latency inference
        word_names = [f"word: {w}" for w in self.tfidf_word.get_feature_names_out()]
        tab_names = [f"vital: {t}" for t in self.tab_cols]
        self._nw = len(word_names)
        self._nc = len(self.tfidf_char.get_feature_names_out())
        self._word_names = word_names
        self._tab_names = tab_names
        self._emerg_coef = self.lr_emerg.coef_[0] if hasattr(self.lr_emerg, "coef_") else None
        self._imp_stats = getattr(self.tab_imputer, "statistics_", None)
        self._scale_mean = getattr(self.tab_scaler, "mean_", None)
        self._scale_std = getattr(self.tab_scaler, "scale_", None)
        self._has_fast_scaler = self._imp_stats is not None and self._scale_std is not None
        self._svd_blocks = self._split_blocks(self.svd.components_.T, include_tab=False) if hasattr(self.svd, "components_") else None
        self._lvl_blocks = self._split_blocks(self.lr_level.coef_.T) if hasattr(self.lr_level, "coef_") else None
        self._lr_lvl_b = self.lr_level.intercept_ if hasattr(self.lr_level, "intercept_") else None
        self._em_blocks = self._split_blocks(self.lr_emerg.coef_[0]) if hasattr(self.lr_emerg, "coef_") else None
        self._lr_em_b = float(self.lr_emerg.intercept_[0]) if hasattr(self.lr_emerg, "intercept_") else 0.0
        self._dept_blocks = self._split_blocks(self.lr_dept.coef_.T) if hasattr(self.lr_dept, "coef_") else None
        self._lr_dept_b = self.lr_dept.intercept_ if hasattr(self.lr_dept, "intercept_") else None
        self._rf_blocks = self._split_blocks(self._rf_w_t) if self._rf_w_t is not None else None

    def _split_blocks(self, wt: np.ndarray, include_tab: bool = True) -> tuple[np.ndarray, np.ndarray, np.ndarray | None]:
        """Split a stacked linear weight matrix into contiguous (word, char, tab) blocks."""
        nw, nc = self._nw, self._nc
        w_blk = np.ascontiguousarray(wt[:nw])
        c_blk = np.ascontiguousarray(wt[nw:nw + nc])
        t_blk = np.ascontiguousarray(wt[nw + nc:]) if include_tab else None
        return w_blk, c_blk, t_blk

    @staticmethod
    def _block_dot(
        Xw: Any,
        Xc: Any,
        X_tab_scaled: np.ndarray | None,
        blocks: tuple[np.ndarray, np.ndarray, np.ndarray | None],
    ) -> np.ndarray:
        """Compute [Xw, Xc, X_tab_scaled] @ wt quickly, using direct index gather for 1-row inputs."""
        w_blk, c_blk, t_blk = blocks
        if Xw.shape[0] == 1:
            out = (Xw.data @ w_blk[Xw.indices]) if Xw.nnz else np.zeros(w_blk.shape[1:] or (), dtype=float)
            if Xc.nnz:
                out = out + (Xc.data @ c_blk[Xc.indices])
            out = np.atleast_2d(out) if w_blk.ndim == 2 else np.atleast_1d(out)
        else:
            out = np.asarray(Xw @ w_blk) + np.asarray(Xc @ c_blk)
        if t_blk is not None and X_tab_scaled is not None:
            tab_contrib = X_tab_scaled @ t_blk
            out = out + (tab_contrib.ravel() if w_blk.ndim == 1 else tab_contrib)
        return out

    @classmethod
    def load(cls, path=None) -> "TriageEngine":
        p = path or (MODELS_DIR / "triage_bundle.joblib")
        bundle = joblib.load(p)
        engine = cls(bundle)
        # Warm up sklearn / OpenMP buffers once at load time so first single-visit API call is <200ms
        engine.predict_one({
            "visit_id": "WARMUP-0",
            "arrival_ts": "2026-08-23T09:00:00",
            "age_years": 30,
            "sex": "M",
            "arrival_mode": "walk-in",
            "bp_systolic": 120,
            "bp_diastolic": 80,
            "pulse_bpm": 76,
            "temp_c": 36.8,
            "spo2_pct": 98,
            "chief_complaint": "warmup",
            "known_conditions": "",
            "current_medications": "",
        })
        return engine

    def _transform_meta(
        self, df: pd.DataFrame
    ) -> tuple[pd.DataFrame, pd.DataFrame, Any, Any, np.ndarray, np.ndarray, np.ndarray]:
        X_tab, meta_df, text_main, text_char = build_features(df)
        raw_tab = np.column_stack([X_tab[c].to_numpy(dtype=float) for c in self.tab_cols])

        Xw = self.tfidf_word.transform(text_main)
        Xc = self.tfidf_char.transform(text_char)

        if self._has_fast_scaler:
            X_tab_scaled = raw_tab.copy()
            nan_mask = np.isnan(X_tab_scaled)
            if nan_mask.any():
                X_tab_scaled[nan_mask] = np.take(self._imp_stats, np.where(nan_mask)[1])
            if self._scale_mean is not None:
                X_tab_scaled = (X_tab_scaled - self._scale_mean) / self._scale_std
            else:
                X_tab_scaled = X_tab_scaled / self._scale_std
        else:
            X_tab_scaled = self.tab_scaler.transform(self.tab_imputer.transform(X_tab[self.tab_cols]))

        if self._lvl_blocks is not None and self._lr_lvl_b is not None:
            lvl_logits = self._block_dot(Xw, Xc, X_tab_scaled, self._lvl_blocks) + self._lr_lvl_b
            lvl_logits -= lvl_logits.max(axis=1, keepdims=True)
            lvl_exp = np.exp(lvl_logits)
            p_lr_lvl = lvl_exp / lvl_exp.sum(axis=1, keepdims=True)
        else:
            X_lin = hstack([Xw, Xc, X_tab_scaled]).tocsr()
            p_lr_lvl = self.lr_level.predict_proba(X_lin)

        if self._em_blocks is not None:
            em_logits = self._block_dot(Xw, Xc, X_tab_scaled, self._em_blocks).reshape(-1, 1) + self._lr_em_b
            p_lr_em = 1.0 / (1.0 + np.exp(-np.clip(em_logits, -30.0, 30.0)))
        else:
            X_lin = hstack([Xw, Xc, X_tab_scaled]).tocsr()
            p_lr_em = self.lr_emerg.predict_proba(X_lin)[:, 1:2]

        if self._svd_blocks is not None:
            svd_feats = self._block_dot(Xw, Xc, None, self._svd_blocks)
        else:
            svd_feats = self.svd.transform(hstack([Xw, Xc]).tocsr())

        rf_probs = np.zeros((len(df), len(RED_FLAG_CODES)), dtype=float)
        if self._rf_blocks is not None and self._rf_b is not None:
            logits = self._block_dot(Xw, Xc, X_tab_scaled, self._rf_blocks) + self._rf_b
            rf_probs[:, self._rf_active_idx] = 1.0 / (1.0 + np.exp(-np.clip(logits, -30.0, 30.0)))
        else:
            X_lin = hstack([Xw, Xc, X_tab_scaled]).tocsr()
            for j, code in enumerate(RED_FLAG_CODES):
                clf = self.rf_models.get(code)
                if clf is not None:
                    rf_probs[:, j] = clf.predict_proba(X_lin)[:, 1]

        rf_max = rf_probs.max(axis=1, keepdims=True)
        rf_sum = rf_probs.sum(axis=1, keepdims=True)
        X_meta = np.hstack([raw_tab, svd_feats, p_lr_lvl, p_lr_em, rf_max, rf_sum, rf_probs])
        return X_tab, meta_df, Xw, Xc, X_tab_scaled, X_meta, rf_probs

    def _explain_row(self, w_csr: Any, tab_row: np.ndarray, top_k: int = 5) -> list[dict[str, Any]]:
        """Extract top positive word/clinical feature drivers from the linear emergency expert."""
        if self._emerg_coef is None:
            return []
        candidates: list[tuple[float, str]] = []
        if w_csr.nnz > 0:
            w_idx = w_csr.indices
            w_vals = w_csr.data * self._emerg_coef[w_idx]
            for j in range(len(w_idx)):
                if w_vals[j] > 0.05:
                    candidates.append((float(w_vals[j]), self._word_names[int(w_idx[j])]))
        tab_coef = self._emerg_coef[self._nw + self._nc:]
        t_vals = tab_row * tab_coef
        for j in np.where(t_vals > 0.05)[0]:
            candidates.append((float(t_vals[j]), self._tab_names[int(j)]))
        candidates.sort(key=lambda x: -x[0])
        return [{"feature": feat, "weight": round(val, 3)} for val, feat in candidates[:top_k]]

    def predict_batch(
        self, df: pd.DataFrame, return_details: bool = False
    ) -> pd.DataFrame | tuple[pd.DataFrame, list[dict[str, Any]]]:
        X_tab, meta_df, Xw, Xc, X_tab_scaled, X_meta, rf_probs = self._transform_meta(df)

        # Uncalibrated HGB probs -> isotonic calibrated probs
        raw_lvl = self.hgb_level.predict_proba(X_meta)
        cal_lvl = np.zeros_like(raw_lvl)
        for k in range(5):
            cal_lvl[:, k] = self.cal_level_isos[k].transform(raw_lvl[:, k])
        cal_lvl = np.clip(cal_lvl, 1e-6, 1.0)
        cal_lvl /= cal_lvl.sum(axis=1, keepdims=True)

        raw_em = self.hgb_emerg.predict_proba(X_meta)[:, 1]
        cal_em = np.clip(self.cal_emerg_iso.transform(raw_em), 1e-6, 0.9999)

        raw_un = self.hgb_unassess.predict_proba(X_meta)[:, 1]
        if self.cal_unassess_iso is not None:
            p_unassess = np.clip(self.cal_unassess_iso.transform(raw_un), 1e-6, 0.9999)
        else:
            p_unassess = raw_un

        ml_actions, base_confs, p_adj = cost_optimal_actions(
            cal_lvl,
            cal_em,
            p_unassess,
            safety_boost=self.safety_boost,
            emerg_blend=self.emerg_blend,
            abstain_thresh=self.abstain_thresh,
        )

        # Department probabilities
        dept_classes = list(self.lr_dept.classes_)
        if self._dept_blocks is not None and self._lr_dept_b is not None:
            dept_logits = self._block_dot(Xw, Xc, X_tab_scaled, self._dept_blocks) + self._lr_dept_b
            dept_best_idx = np.argmax(dept_logits, axis=1)
        else:
            dept_probs = self.lr_dept.predict_proba(hstack([Xw, Xc, X_tab_scaled]).tocsr())
            dept_best_idx = np.argmax(dept_probs, axis=1)

        rows = []
        details = []
        visit_ids = df["visit_id"].astype(str).tolist() if "visit_id" in df.columns else [f"OPD-{i}" for i in range(len(df))]

        for i in range(len(df)):
            # ML red flags (suppress text-driven ML red flags when complaint is uninformative)
            is_uninf = int(X_tab["is_uninformative"].iloc[i]) == 1
            ml_flags = [] if is_uninf else [
                RED_FLAG_CODES[j]
                for j in range(len(RED_FLAG_CODES))
                if rf_probs[i, j] >= self.rf_thresholds.get(RED_FLAG_CODES[j], 0.35)
            ]
            vital_eval = RuleEvalResult(
                vital_level_cap=int(meta_df["vital_level_cap"].iloc[i]),
                fired_rules=meta_df["vital_rules_fired"].iloc[i],
                vital_red_flags=meta_df["vital_red_flags"].iloc[i],
            )
            all_flags = sorted(set(ml_flags) | set(vital_eval.vital_red_flags))
            ml_dept = dept_classes[int(dept_best_idx[i])]
            age_y = float(meta_df["age_exact_years"].iloc[i])
            spo2_v = float(meta_df["spo2"].iloc[i]) if not pd.isna(meta_df["spo2"].iloc[i]) else float("nan")

            final_lvl, final_dept, fired_rules = apply_post_ml_escalation(
                ml_actions[i], vital_eval, all_flags, age_y, ml_dept, spo2=spo2_v
            )

            # Data-quality penalty on confidence
            n_usable = int(meta_df["n_usable_vitals"].iloc[i])
            conf = float(base_confs[i]) * (0.85 + 0.0375 * min(n_usable, 4))
            if final_lvl in (1, 2) and fired_rules:
                conf = max(conf, 0.90 if final_lvl == 1 else 0.82)
            conf = round(float(np.clip(conf, 0.05, 0.99)), 4)

            rf_str = ";".join(all_flags)
            rows.append((visit_ids[i], final_lvl, final_dept, rf_str, conf))

            if return_details:
                p_emerg_final = float(p_adj[i, 0] + p_adj[i, 1])
                details.append({
                    "visit_id": visit_ids[i],
                    "triage_level": final_lvl,
                    "department": final_dept,
                    "red_flags": all_flags,
                    "red_flag_scores": {
                        code: round(float(rf_probs[i, j]), 4)
                        for j, code in enumerate(RED_FLAG_CODES)
                        if code in all_flags or rf_probs[i, j] >= 0.15
                    },
                    "confidence": conf,
                    "emergency_probability": round(p_emerg_final, 4),
                    "unassessable_probability": round(float(p_unassess[i]), 4),
                    "level_probabilities": {str(k + 1): round(float(p_adj[i, k]), 4) for k in range(5)},
                    "fired_rules": fired_rules,
                    "data_quality_warnings": meta_df["data_quality_warnings"].iloc[i],
                    "cleaned_vitals": {
                        "sbp": None if pd.isna(meta_df["sbp"].iloc[i]) else float(meta_df["sbp"].iloc[i]),
                        "dbp": None if pd.isna(meta_df["dbp"].iloc[i]) else float(meta_df["dbp"].iloc[i]),
                        "hr": None if pd.isna(meta_df["hr"].iloc[i]) else float(meta_df["hr"].iloc[i]),
                        "temp_c": None if pd.isna(meta_df["temp"].iloc[i]) else float(meta_df["temp"].iloc[i]),
                        "spo2_pct": None if pd.isna(meta_df["spo2"].iloc[i]) else float(meta_df["spo2"].iloc[i]),
                        "n_usable_vitals": n_usable,
                    },
                    "ml_explanations": self._explain_row(Xw[i], X_tab_scaled[i]),
                    "normalized_complaint": meta_df["norm_complaint"].iloc[i],
                    "ml_suggested_level": ml_actions[i],
                    "was_escalated_by_rule": bool(
                        any(r["rule_id"].startswith("RULE_L") for r in fired_rules)
                        and str(final_lvl) != str(ml_actions[i])
                    ),
                })

        pred_df = pd.DataFrame(rows, columns=["visit_id", "triage_level", "department", "red_flags", "confidence"])
        if return_details:
            return pred_df, details
        return pred_df

    def predict_one(self, record: dict[str, Any]) -> dict[str, Any]:
        t0 = time.perf_counter()
        df = pd.DataFrame([record])
        _, details = self.predict_batch(df, return_details=True)
        res = details[0]
        res["inference_ms"] = round((time.perf_counter() - t0) * 1000.0, 2)
        return res


def generate_submission(input_csv=None, out_csv=None, model_path=None) -> pd.DataFrame:
    from .config import DATA_DIR

    in_path = input_csv or (DATA_DIR / "intake_test.csv")
    out_path = out_csv or SUBMISSION_PATH
    df = pd.read_csv(in_path, encoding="utf-8")
    engine = TriageEngine.load(model_path)
    pred = engine.predict_batch(df, return_details=False)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    pred.to_csv(out_path, index=False, encoding="utf-8")
    return pred
