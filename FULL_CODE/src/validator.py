"""Module G: Submission format validator mirroring official evaluate.py checks."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from .config import DATA_DIR, DEPARTMENTS, RED_FLAG_CODES, SUBMISSION_PATH

SUB_COLS = ["visit_id", "triage_level", "department", "red_flags", "confidence"]
_DEPT_CANON = {d.lower(): d for d in DEPARTMENTS}
_RF_SET = set(RED_FLAG_CODES)


def validate_submission(submission_path: Path = SUBMISSION_PATH, test_intake_path: Path | None = None) -> dict:
    """Validate submission CSV against all evaluate.py format & completeness rules."""
    resolved_test_path = test_intake_path or (DATA_DIR / "intake_test.csv")
    errors: list[str] = []
    if not submission_path.exists():
        raise FileNotFoundError(f"Submission not found: {submission_path}")

    sub = pd.read_csv(submission_path, dtype=str, keep_default_na=False, encoding="utf-8")
    sub.columns = [c.strip().lower() for c in sub.columns]
    if list(sub.columns) != SUB_COLS:
        errors.append(f"Columns mismatch: got {list(sub.columns)}, expected {SUB_COLS}")

    sub["visit_id"] = sub["visit_id"].str.strip()
    if (sub["visit_id"] == "").any():
        errors.append(f"{int((sub['visit_id'] == '').sum())} rows have empty visit_id")
    dup = sub["visit_id"][sub["visit_id"].duplicated()]
    if len(dup):
        errors.append(f"{len(dup)} duplicate visit_ids found")

    test_df = pd.read_csv(resolved_test_path, dtype=str, keep_default_na=False, encoding="utf-8")
    test_ids = set(test_df["visit_id"].str.strip())
    sub_ids = set(sub["visit_id"])
    missing = sorted(test_ids - sub_ids)
    extra = sorted(sub_ids - test_ids)
    if missing:
        errors.append(f"Missing {len(missing)} test visit_ids (e.g. {missing[:5]})")
    if extra:
        errors.append(f"Unexpected {len(extra)} extra visit_ids (e.g. {extra[:5]})")

    # Triage levels
    bad_lvl = 0
    is_abstain = []
    for raw in sub["triage_level"]:
        r = str(raw).strip()
        if r.upper() == "ABSTAIN":
            is_abstain.append(True)
            continue
        is_abstain.append(False)
        try:
            f = float(r)
            if f.is_integer() and 1 <= int(f) <= 5:
                continue
        except ValueError:
            pass
        bad_lvl += 1
    if bad_lvl:
        errors.append(f"{bad_lvl} invalid triage_level values")

    # Departments
    dep = sub["department"].str.strip()
    canon = dep.str.lower().map(_DEPT_CANON)
    ab_series = pd.Series(is_abstain, index=sub.index)
    bad_dept = int((canon.isna() & ~((dep == "") & ab_series)).sum())
    if bad_dept:
        errors.append(f"{bad_dept} invalid/empty non-ABSTAIN department values")

    # Red flags
    bad_rf = 0
    for raw in sub["red_flags"]:
        s = str(raw).strip()
        if not s:
            continue
        toks = [t.strip().upper() for t in s.replace(",", ";").split(";") if t.strip()]
        if any(t not in _RF_SET for t in toks):
            bad_rf += 1
    if bad_rf:
        errors.append(f"{bad_rf} rows contain unknown red-flag codes")

    # Confidence
    conf = pd.to_numeric(sub["confidence"].replace("", np.nan), errors="coerce")
    bad_conf = int(((conf.isna() & (sub["confidence"].str.strip() != "")) | (conf < 0) | (conf > 1)).sum())
    if bad_conf:
        errors.append(f"{bad_conf} invalid confidence values outside [0, 1]")

    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "rows": int(len(sub)),
        "n_rows": int(len(sub)),
        "n_test_rows": int(len(test_df)),
        "level_counts": sub["triage_level"].value_counts().to_dict(),
        "abstain_count": int(ab_series.sum()),
    }


def main() -> None:
    ap = argparse.ArgumentParser(description="Validate H1 submission format.")
    ap.add_argument("--submission", default=str(SUBMISSION_PATH))
    ap.add_argument("--test", default=str(DATA_DIR / "intake_test.csv"))
    args = ap.parse_args()
    res = validate_submission(Path(args.submission), Path(args.test))
    print(res)
    if not res["valid"]:
        sys.exit(2)


if __name__ == "__main__":
    main()
