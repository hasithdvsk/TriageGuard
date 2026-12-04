# TriageGuard — HC-01: OPD Triage Assistant

TriageGuard is a real-time, safety-first OPD triage and dynamic queue engine that prioritizes critical emergencies in overloaded public hospitals in under 60 seconds.

A local-first, zero-external-API clinical triage command center designed for overloaded government hospital OPDs.

## Architecture (4-Stage Pipeline)
1. **Vitals Sanitizer (`backend/rules.yaml` + `triage_engine.py`)** — Detects missing, inverted, or physiologically impossible readings (e.g., `BP 0/0`, `Temp 96°C`, `SpO2 > 100%`) before any scoring runs.
2. **Hard-Coded ESI Overrides** — Deterministically forces **ESI 1** (`SpO2 < 90%`, `Systolic BP < 90`, `Pulse > 140` or `< 40`) and **ESI 2** (`SpO2 90–92%`, `Systolic BP > 180`, `Temp >= 40.0°C`, `Pulse 125–140`) strictly on valid vitals.
3. **Multilingual NLP + 20x Asymmetric Scorer** — Parses English and transliterated Indian-language complaints (e.g., `"seene mein dard aur paseena"`, `"saans phool rahi hai"`, `"chakkar"`, `"behoshi"`) and applies a 20:1 cost-sensitive risk model (`20 × P(emergency) >= 1 × (1 - P(emergency))`) to catch hidden cardiac/neuro emergencies even when vitals look borderline.
4. **Abstention & Live Queue Re-Ranking** — Abstains (`"Cannot assess, send to nurse now"`) on corrupted vitals (when no Level-1 override fired) or vague/contradictory inputs; otherwise ranks patients by `(esi_level ASC, arrival_order ASC)` in SQLite and computes FCFS vs. Triage wait times (2 doctors, 10 mins/consult).

## Quickstart

### 1. Backend (FastAPI + SQLite)
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Run the 50-case synthetic evaluation suite:
```bash
cd backend
python evaluate.py
```

### 2. Frontend (Next.js + Tailwind CSS)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000`.
