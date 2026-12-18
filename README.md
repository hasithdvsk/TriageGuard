# TriageGuard — ML & Clinical Rules Stack (ml-pipeline branch)

Hybrid clinical rules + stacked calibrated ML + expected-cost triage engine (FULL_CODE/src/), official temporal scorer (FULL_CODE/evaluate.py), queue simulator (FULL_CODE/src/queue_sim.py), EDA (FULL_CODE/notebooks/eda_summary.py), and CLI demo (FULL_CODE/demo_script.py).
See the [main](../../tree/main) branch for the full integrated repository.

## Train & Evaluate
```bash
pip install -r FULL_CODE/requirements.txt
cd FULL_CODE
python -u -m src.train
python demo_script.py
```
