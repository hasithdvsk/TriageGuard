"""Module D: Time-validated training, OOF stacking, isotonic calibration,
per-code red-flag threshold tuning, and cost-optimal decision optimization.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from scipy.sparse import hstack
from sklearn.decomposition import TruncatedSVD
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.impute import SimpleImputer
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold
from sklearn.preprocessing import MaxAbsScaler

from .config import DATA_DIR, MODELS_DIR, PROJECT_ROOT, RED_FLAG_CODES, VAL_START_DATE
from .features import build_features
from .predict import TriageEngine, cost_optimal_actions
from .rules import RuleEvalResult, apply_post_ml_escalation

# Import official scorer from FULL_CODE/evaluate.py
sys.path.insert(0, str(PROJECT_ROOT / "FULL_CODE"))
import evaluate as official_eval  # noqa: E402


def _parse_rf_matrix(series: pd.Series) -> np.ndarray:
    code_idx = {c: i for i, c in enumerate(RED_FLAG_CODES)}
    mat = np.zeros((len(series), len(RED_FLAG_CODES)), dtype=int)
    for row_i, raw in enumerate(series.fillna("").astype(str)):
        for tok in raw.replace(",", ";").split(";"):
            t = tok.strip().upper()
            if t in code_idx:
                mat[row_i, code_idx[t]] = 1
    return mat


def _tune_rf_thresholds(y_true: np.ndarray, oof_probs: np.ndarray) -> dict[str, float]:
    """Coordinate-ascent per-code threshold tuning on OOF predictions for micro-F1."""
    thresholds = np.full(len(RED_FLAG_CODES), 0.22, dtype=float)
    grid = [0.05, 0.08, 0.11, 0.14, 0.18, 0.22, 0.26, 0.30, 0.35, 0.40, 0.45, 0.50, 0.60]

    pos_counts = y_true.sum(axis=0)
    preds = (oof_probs >= thresholds[None, :]).astype(int)
    tp = int((preds & y_true).sum())
    fp = int((preds & (1 - y_true)).sum())
    fn = int(((1 - preds) & y_true).sum())

    for _ in range(2):
        for j in range(len(RED_FLAG_CODES)):
            if pos_counts[j] < 2:
                thresholds[j] = 0.25
                continue
            cur_col = preds[:, j]
            yt_col = y_true[:, j]
            base_tp = tp - int((cur_col & yt_col).sum())
            base_fp = fp - int((cur_col & (1 - yt_col)).sum())
            base_fn = fn - int(((1 - cur_col) & yt_col).sum())

            best_th = float(thresholds[j])
            best_f1 = -1.0
            for th in grid:
                cand = (oof_probs[:, j] >= th).astype(int)
                ntp = base_tp + int((cand & yt_col).sum())
                nfp = base_fp + int((cand & (1 - yt_col)).sum())
                nfn = base_fn + int(((1 - cand) & yt_col).sum())
                denom = 2 * ntp + nfp + nfn
                f1 = (2.0 * ntp / denom) if denom > 0 else 0.0
                if f1 > best_f1:
                    best_f1 = f1
                    best_th = th
            thresholds[j] = best_th
            preds[:, j] = (oof_probs[:, j] >= best_th).astype(int)
            tp = base_tp + int((preds[:, j] & yt_col).sum())
            fp = base_fp + int((preds[:, j] & (1 - yt_col)).sum())
            fn = base_fn + int(((1 - preds[:, j]) & yt_col).sum())

    return {RED_FLAG_CODES[j]: round(float(thresholds[j]), 3) for j in range(len(RED_FLAG_CODES))}


def _fit_pipeline(
    X_tab: pd.DataFrame,
    meta_df: pd.DataFrame,
    text_main: list[str],
    text_char: list[str],
    y_level: np.ndarray,
    y_emerg: np.ndarray,
    y_dept: np.ndarray,
    y_rf: np.ndarray,
    y_unassess: np.ndarray,
    visit_ids: np.ndarray,
    tune_decision: bool = True,
    fixed_params: dict | None = None,
):
    """Fit full stacked pipeline with 5-fold OOF for zero-leakage calibration."""
    n = len(X_tab)
    tab_cols = list(X_tab.columns)

    tfidf_word = TfidfVectorizer(ngram_range=(1, 2), min_df=2, max_features=30000, sublinear_tf=True)
    tfidf_char = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=3, max_features=40000, sublinear_tf=True)

    Xw = tfidf_word.fit_transform(text_main)
    Xc = tfidf_char.fit_transform(text_char)
    X_text = hstack([Xw, Xc]).tocsr()

    svd = TruncatedSVD(n_components=40, random_state=42)
    svd_feats = svd.fit_transform(X_text)

    tab_imputer = SimpleImputer(strategy="median")
    tab_scaler = MaxAbsScaler()
    X_tab_scaled = tab_scaler.fit_transform(tab_imputer.fit_transform(X_tab))
    X_lin = hstack([X_text, X_tab_scaled]).tocsr()

    # Stage 1 OOF linear text experts
    skf = StratifiedKFold(n_splits=4, shuffle=True, random_state=42)
    oof_lr_lvl = np.zeros((n, 5), dtype=float)
    oof_lr_em = np.zeros(n, dtype=float)
    oof_rf = np.zeros((n, len(RED_FLAG_CODES)), dtype=float)

    print(f"  Running 4-fold OOF linear experts on {n} rows...", flush=True)
    for fold, (tr_i, va_i) in enumerate(skf.split(X_lin, y_level)):
        lr_l = LogisticRegression(C=1.5, max_iter=300, tol=1e-3)
        lr_l.fit(X_lin[tr_i], y_level[tr_i])
        oof_lr_lvl[va_i] = lr_l.predict_proba(X_lin[va_i])

        lr_e = LogisticRegression(C=1.5, max_iter=300, tol=1e-3)
        lr_e.fit(X_lin[tr_i], y_emerg[tr_i])
        oof_lr_em[va_i] = lr_e.predict_proba(X_lin[va_i])[:, 1]

        for j in range(len(RED_FLAG_CODES)):
            yj_tr = y_rf[tr_i, j]
            if yj_tr.sum() >= 2:
                clf = LogisticRegression(C=4.0, max_iter=200, tol=1e-3)
                clf.fit(X_lin[tr_i], yj_tr)
                oof_rf[va_i, j] = clf.predict_proba(X_lin[va_i])[:, 1]

    # Fit full linear experts on all training data
    print("  Fitting full linear experts...", flush=True)
    lr_level = LogisticRegression(C=1.5, max_iter=300, tol=1e-3).fit(X_lin, y_level)
    lr_emerg = LogisticRegression(C=1.5, max_iter=300, tol=1e-3).fit(X_lin, y_emerg)

    # Department classifier trained ONLY on assessable Level 3-5 cases (Level 1-2 always go to Emergency/Casualty)
    dept_mask = y_level >= 3
    lr_dept = LogisticRegression(C=3.0, max_iter=300, tol=1e-3).fit(X_lin[dept_mask], y_dept[dept_mask])

    rf_models = {}
    for j, code in enumerate(RED_FLAG_CODES):
        if y_rf[:, j].sum() >= 2:
            rf_models[code] = LogisticRegression(C=4.0, max_iter=220, tol=1e-3).fit(X_lin, y_rf[:, j])
        else:
            rf_models[code] = None

    rf_thresholds = _tune_rf_thresholds(y_rf, oof_rf) if tune_decision else fixed_params["rf_thresholds"]

    # Build meta matrix using OOF linear predictions (zero leakage!)
    X_meta = np.hstack([
        X_tab.values,
        svd_feats,
        oof_lr_lvl,
        oof_lr_em[:, None],
        oof_rf.max(axis=1, keepdims=True),
        oof_rf.sum(axis=1, keepdims=True),
        oof_rf,
    ])

    # Stage 2 OOF HGB predictions for isotonic calibration
    oof_hgb_lvl = np.zeros((n, 5), dtype=float)
    oof_hgb_em = np.zeros(n, dtype=float)
    oof_hgb_un = np.zeros(n, dtype=float)

    hgb_params = dict(max_iter=300, learning_rate=0.05, max_leaf_nodes=45, min_samples_leaf=20, random_state=42)
    print(f"  Running 4-fold OOF HGB meta-models on shape {X_meta.shape}...", flush=True)
    for tr_i, va_i in skf.split(X_meta, y_level):
        hl = HistGradientBoostingClassifier(**hgb_params).fit(X_meta[tr_i], y_level[tr_i])
        oof_hgb_lvl[va_i] = hl.predict_proba(X_meta[va_i])

        he = HistGradientBoostingClassifier(**hgb_params).fit(X_meta[tr_i], y_emerg[tr_i])
        oof_hgb_em[va_i] = he.predict_proba(X_meta[va_i])[:, 1]

        hu = HistGradientBoostingClassifier(max_iter=150, learning_rate=0.06, max_leaf_nodes=20, random_state=42).fit(X_meta[tr_i], y_unassess[tr_i])
        oof_hgb_un[va_i] = hu.predict_proba(X_meta[va_i])[:, 1]

    # Fit isotonic calibrators on OOF HGB probabilities
    cal_level_isos = []
    cal_oof_lvl = np.zeros_like(oof_hgb_lvl)
    for k in range(5):
        iso = IsotonicRegression(out_of_bounds="clip").fit(oof_hgb_lvl[:, k], (y_level == (k + 1)).astype(float))
        cal_level_isos.append(iso)
        cal_oof_lvl[:, k] = iso.transform(oof_hgb_lvl[:, k])
    cal_oof_lvl = np.clip(cal_oof_lvl, 1e-6, 1.0)
    cal_oof_lvl /= cal_oof_lvl.sum(axis=1, keepdims=True)

    cal_emerg_iso = IsotonicRegression(out_of_bounds="clip").fit(oof_hgb_em, y_emerg.astype(float))
    cal_oof_em = np.clip(cal_emerg_iso.transform(oof_hgb_em), 1e-6, 0.9999)

    # Fit full HGB models
    hgb_level = HistGradientBoostingClassifier(**hgb_params).fit(X_meta, y_level)
    hgb_emerg = HistGradientBoostingClassifier(**hgb_params).fit(X_meta, y_emerg)
    hgb_unassess = HistGradientBoostingClassifier(max_iter=150, learning_rate=0.06, max_leaf_nodes=20, random_state=42).fit(X_meta, y_unassess)

    # Tune decision layer (safety_boost, emerg_blend) on OOF with rule escalation!
    if tune_decision:
        best_score = -1e9
        best_cfg = (2.0, 0.5)
        oof_dept = lr_dept.predict(X_lin)
        for emerg_blend in [0.35, 0.5, 0.65]:
            for safety_boost in [1.25, 1.6, 2.0, 2.5, 3.2, 4.0]:
                actions, _, _ = cost_optimal_actions(
                    cal_oof_lvl, cal_oof_em, oof_hgb_un, safety_boost=safety_boost, emerg_blend=emerg_blend
                )
                # Apply rules on OOF
                sub_rows = []
                for i in range(n):
                    is_uninf = int(X_tab["is_uninformative"].iloc[i]) == 1
                    ml_flags = [] if is_uninf else [
                        RED_FLAG_CODES[j]
                        for j in range(len(RED_FLAG_CODES))
                        if oof_rf[i, j] >= rf_thresholds[RED_FLAG_CODES[j]]
                    ]
                    ve = RuleEvalResult(
                        vital_level_cap=int(meta_df["vital_level_cap"].iloc[i]),
                        fired_rules=meta_df["vital_rules_fired"].iloc[i],
                        vital_red_flags=meta_df["vital_red_flags"].iloc[i],
                    )
                    all_flags = sorted(set(ml_flags) | set(ve.vital_red_flags))
                    spo2_v = float(meta_df["spo2"].iloc[i]) if not pd.isna(meta_df["spo2"].iloc[i]) else float("nan")
                    fl, fd, _ = apply_post_ml_escalation(
                        actions[i], ve, all_flags, float(meta_df["age_exact_years"].iloc[i]), oof_dept[i], spo2=spo2_v
                    )
                    sub_rows.append((visit_ids[i], fl, fd, ";".join(all_flags), 0.8))
                # Quick cost/recall check
                p_arr = np.array([0 if r[1] == "ABSTAIN" else int(r[1]) for r in sub_rows])
                caught = ((p_arr[y_emerg == 1] >= 1) & (p_arr[y_emerg == 1] <= 2)) | (p_arr[y_emerg == 1] == 0)
                rec = float(caught.mean())
                costs = np.array([
                    official_eval.case_cost(int(y_level[i]), int(p_arr[i]), int(y_emerg[i]), int(1 - y_unassess[i]))
                    for i in range(n)
                ])
                # Target recall >= 0.97 while minimizing total cost
                penalty = 0.0 if rec >= 0.97 else (0.97 - rec) * 150000.0
                obj = -float(costs.sum()) - penalty
                if obj > best_score:
                    best_score = obj
                    best_cfg = (safety_boost, emerg_blend)
        safety_boost, emerg_blend = best_cfg
    else:
        safety_boost = fixed_params["safety_boost"]
        emerg_blend = fixed_params["emerg_blend"]

    bundle = {
        "tab_cols": tab_cols,
        "tfidf_word": tfidf_word,
        "tfidf_char": tfidf_char,
        "tab_imputer": tab_imputer,
        "tab_scaler": tab_scaler,
        "svd": svd,
        "lr_level": lr_level,
        "lr_emerg": lr_emerg,
        "lr_dept": lr_dept,
        "rf_models": rf_models,
        "rf_thresholds": rf_thresholds,
        "hgb_level": hgb_level,
        "hgb_emerg": hgb_emerg,
        "hgb_unassess": hgb_unassess,
        "cal_level_isos": cal_level_isos,
        "cal_emerg_iso": cal_emerg_iso,
        "safety_boost": safety_boost,
        "emerg_blend": emerg_blend,
    }
    return bundle


def _calibration_bins(y_true_emerg: np.ndarray, p_pred_emerg: np.ndarray, n_bins: int = 10) -> list[dict]:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    out = []
    for b in range(n_bins):
        lo, hi = bins[b], bins[b + 1]
        mask = (p_pred_emerg >= lo) & (p_pred_emerg <= hi if b == n_bins - 1 else p_pred_emerg < hi)
        cnt = int(mask.sum())
        if cnt > 0:
            out.append({
                "bin": f"{lo:.1f}-{hi:.1f}",
                "mean_pred": round(float(p_pred_emerg[mask].mean()), 4),
                "empirical_rate": round(float(y_true_emerg[mask].mean()), 4),
                "count": cnt,
            })
    return out


def run_training():
    t0 = time.time()
    print("Loading training data...")
    intake = pd.read_csv(DATA_DIR / "intake_train.csv", encoding="utf-8")
    labels = pd.read_csv(DATA_DIR / "train_labels.csv", encoding="utf-8")
    df = intake.merge(labels, on="visit_id", how="inner")

    print("Building features (cleaning, text normalization, vital rules)...")
    X_tab, meta_df, text_main, text_char = build_features(df)

    y_level = df["triage_level"].astype(int).values
    y_emerg = df["true_emergency"].astype(int).values
    y_dept = df["department"].astype(str).values
    y_rf = _parse_rf_matrix(df["red_flags"])
    y_unassess = (df["assessable"].astype(int).values == 0).astype(int)
    visit_ids = df["visit_id"].astype(str).values

    tr_mask = (df["arrival_ts"].astype(str) < VAL_START_DATE).values
    va_mask = ~tr_mask
    print(f"Temporal split: train={tr_mask.sum()} (< {VAL_START_DATE}), val={va_mask.sum()} (>= {VAL_START_DATE})")

    # 1. Train on first ~3 weeks, evaluate on last week
    tr_idx = np.where(tr_mask)[0]
    va_idx = np.where(va_mask)[0]

    bundle_val = _fit_pipeline(
        X_tab.iloc[tr_idx],
        meta_df.iloc[tr_idx],
        [text_main[i] for i in tr_idx],
        [text_char[i] for i in tr_idx],
        y_level[tr_idx],
        y_emerg[tr_idx],
        y_dept[tr_idx],
        y_rf[tr_idx],
        y_unassess[tr_idx],
        visit_ids[tr_idx],
        tune_decision=True,
    )
    print(f"Tuned decision layer: safety_boost={bundle_val['safety_boost']}, emerg_blend={bundle_val['emerg_blend']}")

    engine_val = TriageEngine(bundle_val)
    df_val = df.iloc[va_idx][intake.columns].reset_index(drop=True)
    labels_val = df.iloc[va_idx][labels.columns].reset_index(drop=True)
    pred_val_df, val_details = engine_val.predict_batch(df_val, return_details=True)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    val_pred_path = MODELS_DIR / "val_predictions.csv"
    pred_val_df.to_csv(val_pred_path, index=False, encoding="utf-8")

    # Score using official evaluate.py (strictly aligned with df.iloc[va_idx]!)
    sub_loaded = official_eval.load_submission(str(val_pred_path))
    truth_val_path = MODELS_DIR / "val_truth.csv"
    labels_val.to_csv(truth_val_path, index=False, encoding="utf-8")
    truth_loaded = official_eval.load_truth(str(truth_val_path))

    val_res = official_eval.score(sub_loaded, truth_loaded)
    official_eval.report(val_res)

    # Add calibration curve & latency benchmarks
    p_em_val = np.array([d["emergency_probability"] for d in val_details])
    y_em_val = labels_val["true_emergency"].astype(int).values
    val_res["calibration_curve"] = _calibration_bins(y_em_val, p_em_val)
    val_res["safety_boost"] = bundle_val["safety_boost"]
    val_res["emerg_blend"] = bundle_val["emerg_blend"]
    val_res["n_escalated_by_rule_val"] = int(sum(1 for d in val_details if d["was_escalated_by_rule"]))
    val_res["n_warnings_val"] = int(sum(1 for d in val_details if d["data_quality_warnings"]))

    # Benchmark single-record latency
    sample_rec = df_val.iloc[0].to_dict()
    lat_runs = [engine_val.predict_one(sample_rec)["inference_ms"] for _ in range(10)]
    val_res["single_patient_inference_ms"] = round(float(np.median(lat_runs)), 2)

    with open(MODELS_DIR / "val_metrics.json", "w", encoding="utf-8") as f:
        json.dump(val_res, f, indent=2)

    # 2. Refit on ALL 21,455 training rows using validated decision hyperparameters
    print("\nRefitting full production bundle on all 21,455 training visits...")
    full_bundle = _fit_pipeline(
        X_tab,
        meta_df,
        text_main,
        text_char,
        y_level,
        y_emerg,
        y_dept,
        y_rf,
        y_unassess,
        visit_ids,
        tune_decision=False,
        fixed_params={
            "rf_thresholds": bundle_val["rf_thresholds"],
            "safety_boost": bundle_val["safety_boost"],
            "emerg_blend": bundle_val["emerg_blend"],
        },
    )
    bundle_path = MODELS_DIR / "triage_bundle.joblib"
    joblib.dump(full_bundle, bundle_path, compress=3)
    print(f"Saved model bundle to {bundle_path} ({time.time() - t0:.1f}s total)")


if __name__ == "__main__":
    run_training()
