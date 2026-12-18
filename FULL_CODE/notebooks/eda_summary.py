"""Reproducible Exploratory Data Analysis script for H1 OPD Triage dataset."""
from __future__ import annotations

import pandas as pd

from FULL_CODE.src.config import DATA_DIR


def main() -> None:
    tr = pd.read_csv(DATA_DIR / "intake_train.csv")
    lb = pd.read_csv(DATA_DIR / "train_labels.csv")
    te = pd.read_csv(DATA_DIR / "intake_test.csv")
    df = tr.merge(lb, on="visit_id")

    print(f"Train shape: {tr.shape} | Test shape: {te.shape}")
    print(f"Train window: {tr['arrival_ts'].min()} -> {tr['arrival_ts'].max()}")
    print(f"Test window:  {te['arrival_ts'].min()} -> {te['arrival_ts'].max()}")
    print("\nTriage level counts:\n", df["triage_level"].value_counts().sort_index())
    print("\nAssessable counts:\n", df["assessable"].value_counts())
    print("\nTrue emergency rate:", df["true_emergency"].mean().round(4))
    print("\nDepartment distribution:\n", df["department"].value_counts())


if __name__ == "__main__":
    main()
