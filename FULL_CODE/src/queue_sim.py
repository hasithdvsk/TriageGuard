"""Stretch goal: 2-doctor OPD queue simulation comparing FCFS vs TriageAssist priority ordering.

Uses data/arrival_log.csv (consult_minutes, arrival_ts, opd_date, token_no, fcfs_consult_start_ts)
combined with predicted triage levels (and true labels on validation/train where available).
"""
from __future__ import annotations

import heapq
import json
from pathlib import Path

import numpy as np
import pandas as pd

from .config import DATA_DIR, MODELS_DIR


def _priority_rank(level: str | int) -> int:
    s = str(level).strip().upper()
    if s == "1":
        return 1
    if s in {"2", "ABSTAIN"}:
        # ABSTAIN goes straight to urgent nurse/doctor attention
        return 2
    if s in {"3", "4", "5"}:
        return int(s)
    return 4


def simulate_two_doctor_queue(
    arrival_df: pd.DataFrame,
    pred_df: pd.DataFrame,
    truth_df: pd.DataFrame | None = None,
) -> dict:
    """Re-simulate the 2-doctor OPD queue per opd_date comparing FCFS vs Priority Triage."""
    m = arrival_df.merge(pred_df[["visit_id", "triage_level"]], on="visit_id", how="inner")
    if truth_df is not None:
        m = m.merge(truth_df[["visit_id", "true_emergency", "triage_level"]].rename(
            columns={"triage_level": "true_level"}
        ), on="visit_id", how="left")
    else:
        m["true_emergency"] = np.nan

    m["arr_dt"] = pd.to_datetime(m["arrival_ts"])
    m["fcfs_dt"] = pd.to_datetime(m["fcfs_consult_start_ts"])
    m["fcfs_wait_min"] = (m["fcfs_dt"] - m["arr_dt"]).dt.total_seconds() / 60.0
    m["prio_rank"] = m["triage_level"].map(_priority_rank)
    m["consult_min"] = pd.to_numeric(m["consult_minutes"], errors="coerce").fillna(4.0)

    prio_waits = np.zeros(len(m), dtype=float)
    m = m.sort_values(["opd_date", "arr_dt", "token_no"]).reset_index(drop=True)

    # Simulate day-by-day with 2 doctors starting at 08:00:00
    for opd_date, grp in m.groupby("opd_date", sort=False):
        idxs = grp.index.values
        arr_sec = (grp["arr_dt"] - pd.Timestamp(f"{opd_date}T08:00:00")).dt.total_seconds().values / 60.0
        dur = grp["consult_min"].values
        ranks = grp["prio_rank"].values
        tokens = grp["token_no"].values

        doc_free = [0.0, 0.0]  # minutes since 08:00
        heap: list[tuple[int, float, int, int]] = []  # (prio_rank, arr_min, token_no, local_i)
        n_day = len(idxs)
        ptr = 0

        while ptr < n_day or heap:
            # Earliest available doctor
            doc_free.sort()
            t_free = doc_free[0]

            # If heap empty and next arrival is after t_free, jump to next arrival
            if not heap and ptr < n_day and arr_sec[ptr] > t_free:
                t_free = max(t_free, float(arr_sec[ptr]))

            # Push all patients who arrived by t_free
            while ptr < n_day and arr_sec[ptr] <= t_free + 1e-9:
                heapq.heappush(heap, (int(ranks[ptr]), float(arr_sec[ptr]), int(tokens[ptr]), ptr))
                ptr += 1

            if not heap:
                continue

            _, a_min, _, loc_i = heapq.heappop(heap)
            start_min = max(t_free, a_min)
            wait_min = max(0.0, start_min - a_min)
            prio_waits[idxs[loc_i]] = wait_min
            doc_free[0] = start_min + float(dur[loc_i])

    m["prio_wait_min"] = prio_waits

    # Summarize overall & emergency wait times
    if m["true_emergency"].notna().any():
        em_mask = m["true_emergency"] == 1
        em_label = "true_emergencies"
    else:
        em_mask = m["triage_level"].astype(str).isin(["1", "2", "ABSTAIN"])
        em_label = "predicted_emergencies"

    non_em = ~em_mask

    def _stats(s: pd.Series) -> dict:
        if len(s) == 0:
            return {"count": 0, "mean_min": 0.0, "median_min": 0.0, "p90_min": 0.0}
        return {
            "count": int(len(s)),
            "mean_min": round(float(s.mean()), 2),
            "median_min": round(float(s.median()), 2),
            "p90_min": round(float(s.quantile(0.90)), 2),
        }

    fcfs_em = _stats(m.loc[em_mask, "fcfs_wait_min"])
    prio_em = _stats(m.loc[em_mask, "prio_wait_min"])
    fcfs_all = _stats(m["fcfs_wait_min"])
    prio_all = _stats(m["prio_wait_min"])
    fcfs_non = _stats(m.loc[non_em, "fcfs_wait_min"])
    prio_non = _stats(m.loc[non_em, "prio_wait_min"])

    reduction_pct = (
        round(100.0 * (fcfs_em["mean_min"] - prio_em["mean_min"]) / max(fcfs_em["mean_min"], 1e-6), 1)
        if fcfs_em["mean_min"] > 0
        else 0.0
    )

    return {
        "cohort_label": em_label,
        "total_visits_simulated": int(len(m)),
        "opd_days": int(m["opd_date"].nunique()),
        "emergency_wait_reduction_pct": reduction_pct,
        "emergencies": {"fcfs": fcfs_em, "triage_priority": prio_em},
        "non_emergencies": {"fcfs": fcfs_non, "triage_priority": prio_non},
        "overall": {"fcfs": fcfs_all, "triage_priority": prio_all},
    }


def run_and_save_simulation(pred_csv: Path | None = None, out_json: Path | None = None) -> dict:
    arr = pd.read_csv(DATA_DIR / "arrival_log.csv", encoding="utf-8")
    p_csv = pred_csv or (MODELS_DIR / "val_predictions.csv")
    pred = pd.read_csv(p_csv, encoding="utf-8")
    truth_path = DATA_DIR / "train_labels.csv"
    truth = pd.read_csv(truth_path, encoding="utf-8") if truth_path.exists() else None

    res = simulate_two_doctor_queue(arr, pred, truth)
    out = out_json or (MODELS_DIR / "queue_simulation.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(res, f, indent=2)
    return res
