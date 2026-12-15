"""Module G: Submission validator mimicking official evaluate.py format & sanity checks."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from .config import DATA_DIR, DEPARTMENTS, RED_FLAG_CODES, SUBMISSION_PATH

SUB_COLS = ["visit_id", "triage_level", "department", "red_flags", "confidence"]
DEPT_CANON = {d.lower(): d for d in DEPARTMENTS}
RF_SET = set(RED_FLAG_CODES)


def validate_submission(sub_path: Path = SUBMISSION_PATH, test_path: Path | None = None) -> dict:
    test_csv = test_path or (DATA_DIR / "intake_test.csv")
    if not sub_path.exists():
        raise FileNotFoundError(f"Submission file not found: {sub_path}")

    sub = pd.read_csv(sub_path, dtype=str, keep_default_na=False, encoding="utf-8")
    sub.columns = [c.strip().lower() for c in sub.columns]
    if list(sub.columns) != SUB_COLS:
        raise ValueError(f"Expected columns {SUB_COLS}, got {list(sub.columns)}")

    sub["visit_id"] = sub["visit_id"].str.strip()
    if (sub["visit_id"] == "").any():
        raise ValueError("Found empty visit_id rows")
    if sub["visit_id"].duplicated().any():
        raise ValueError("Found duplicate visit_id values")

    test_df = pd.read_csv(test_csv, dtype=str, keep_default_na=False, encoding="utf-8")
    test_ids = set(test_df["visit_id"].str.strip())
    sub_ids = set(sub["visit_id"])
    missing = sorted(test_ids - sub_ids)
    extra = sorted(sub_ids - test_ids)
    if missing:
        raise ValueError(f"Missing {len(missing)} test visit_ids, e.g. {missing[:5]}")
    if len(sub) != len(test_df):
        raise ValueError(f"Row count mismatch: sub={len(sub)} vs test={len(test_df)}")

    # Validate triage_level
    levels = []
    for vid, raw in zip(sub["visit_id"], sub["triage_level"]):
        r = str(raw).strip()
        if r.upper() == "ABSTAIN":
            levels.append("ABSTAIN")
        elif r in {"1", "2", "3", "4", "5"}:
            levels.append(int(r))
        else:
            raise ValueError(f"Invalid triage_level '{raw}' for {vid}")

    # Validate department
    for vid, lvl, dept in zip(sub["visit_id"], levels, sub["department"].str.strip()):
        if lvl == "ABSTAIN":
            if dept != "":
                raise ValueError(f"Department must be empty when ABSTAIN ({vid}: '{dept}')")
        else:
            if dept.lower() not in DEPT_CANON:
                raise ValueError(f"Unknown department '{dept}' for {vid}")

    # Validate red_flags
    rf_counts = 0
    for vid, raw in zip(sub["visit_id"], sub["red_flags"]):
        s = str(raw).strip()
        if not s:
            continue
        codes = [t.strip().upper() for t in s.split(";") if t.strip()]
        unk = [c for c in codes if c not in RF_SET]
        if unk:
            raise ValueError(f"Unknown red_flag code(s) {unk} for {vid}")
        rf_counts += len(codes)

    # Validate confidence
    conf = pd.to_numeric(sub["confidence"], errors="coerce")
    if conf.isna().any() or (conf < 0).any() or (conf > 1).any():
        raise ValueError("Confidence must be numeric in [0, 1]")

    vc = pd.Series(levels).astype(str).value_counts().sort_index().to_dict()
    return {
        "valid": True,
        "rows": len(sub),
        "extra_ids": len(extra),
        "level_distribution": vc,
        "abstain_count": vc.get("ABSTAIN", 0),
        "emergency_rate": round((vc.get("1", 0) + vc.get("2", 0)) / len(sub), 4),
        "total_red_flags_emitted": rf_counts,
        "mean_confidence": round(float(conf.mean()), 4),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--submission", default=str(SUBMISSION_PATH))
    ap.add_argument("--test", default=str(DATA_DIR / "intake_test.csv"))
    args = ap.parse_args()
    try:
        res = validate_submission(Path(args.submission), Path(args.test))
        print("SUBMISSION VALIDATION PASSED:", res)
    except Exception as e:
        print("SUBMISSION VALIDATION FAILED:", e, file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
