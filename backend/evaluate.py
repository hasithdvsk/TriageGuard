"""
HC-01: OPD Triage Assistant - Standalone Evaluation Script (50 Synthetic Cases)
Tests:
  - 20 Emergencies (ESI 1-2: Vital overrides + Multilingual NLP + Asymmetric escalations)
  - 10 Corrupted / Vague / Contradictory cases (Expected: ABSTAIN)
  - 20 Non-Emergency Urgent / Mild cases (ESI 3-5)
Prints:
  - Emergency Recall (%)
  - 20x Asymmetric Under-Triage Penalty (FN * 20 + FP * 1)
  - Abstention Rate (%) & Corrupted Abstention Catch Rate (%)
  - Latency (Mean, P95, Max in ms)
"""

from __future__ import annotations

import statistics
from typing import Any, Dict, List

from triage_engine import PatientInput, TriageEngine


def build_synthetic_dataset() -> List[Dict[str, Any]]:
    cases: List[Dict[str, Any]] = []

    # ------------------------------------------------------------------
    # 1. EMERGENCIES (20 cases -> Expected ESI <= 2)
    # ------------------------------------------------------------------
    emergencies = [
        # Worked example 1: Critical Cardiac (Hinglish + Hypotension + Hypoxia)
        ("Worked Cardiac Shock", PatientInput(patient_name="E01", age=58, sex="M", systolic_bp=84, diastolic_bp=50, pulse=118, temp_c=36.8, spo2=89, complaint="seene mein dard aur paseena"), 1),
        # Worked example 3: Asymmetric NLP Escalation (Normal vitals, elderly cardiac)
        ("Asymmetric Cardiac NLP", PatientInput(patient_name="E02", age=64, sex="M", systolic_bp=134, diastolic_bp=84, pulse=94, temp_c=37.1, spo2=96, complaint="left arm numbness and heavy chest tightness"), 2),
        # Severe Hypoxia override
        ("Severe Hypoxia COPD", PatientInput(patient_name="E03", age=67, sex="M", systolic_bp=130, diastolic_bp=82, pulse=112, temp_c=37.4, spo2=85, complaint="saans phool rahi hai", known_conditions="COPD"), 1),
        # Severe Tachycardia override
        ("SVT Tachycardia", PatientInput(patient_name="E04", age=39, sex="F", systolic_bp=106, diastolic_bp=70, pulse=156, temp_c=37.0, spo2=97, complaint="dil ki dhadkan tez aur ghabrahat"), 1),
        # Severe Bradycardia override
        ("Complete Heart Block", PatientInput(patient_name="E05", age=72, sex="M", systolic_bp=94, diastolic_bp=60, pulse=36, temp_c=36.5, spo2=95, complaint="chakkar aur kamzori"), 1),
        # Moderate Hypoxia Level 2 override
        ("Asthma SpO2 91", PatientInput(patient_name="E06", age=28, sex="F", systolic_bp=118, diastolic_bp=78, pulse=122, temp_c=37.1, spo2=91, complaint="asthma attack and wheezing", known_conditions="asthma"), 2),
        # Hypertensive Crisis Level 2 override
        ("Hypertensive Crisis", PatientInput(patient_name="E07", age=61, sex="M", systolic_bp=196, diastolic_bp=114, pulse=96, temp_c=36.9, spo2=97, complaint="sir mein tez dard and dizziness"), 2),
        # Hyperpyrexia Level 2 override
        ("Hyperpyrexia 40.4C", PatientInput(patient_name="E08", age=33, sex="M", systolic_bp=108, diastolic_bp=68, pulse=120, temp_c=40.4, spo2=96, complaint="tez bukhar aur kampkampi"), 2),
        # Marked Tachycardia Level 2 override
        ("Marked Tachycardia 132", PatientInput(patient_name="E09", age=45, sex="F", systolic_bp=112, diastolic_bp=74, pulse=132, temp_c=38.4, spo2=96, complaint="ghabrahat and fever"), 2),
        # Multilingual Stroke / Focal Deficit (normal vitals)
        ("Hinglish Stroke", PatientInput(patient_name="E10", age=68, sex="M", systolic_bp=156, diastolic_bp=92, pulse=88, temp_c=36.9, spo2=97, complaint="lakwa lag raha hai bolne mein dikkat aur haath pair sunn"), 2),
        # Syncope / Behoshi
        ("Syncope Behoshi", PatientInput(patient_name="E11", age=55, sex="F", systolic_bp=104, diastolic_bp=68, pulse=102, temp_c=36.7, spo2=96, complaint="behoshi ke baad gir gaya"), 2),
        # Seizure / Daura
        ("Active Seizure History", PatientInput(patient_name="E12", age=26, sex="M", systolic_bp=128, diastolic_bp=82, pulse=116, temp_c=37.2, spo2=95, complaint="mirgi ka daura pada hai"), 2),
        # Trauma Heavy Bleeding
        ("RTA Heavy Bleeding", PatientInput(patient_name="E13", age=30, sex="M", systolic_bp=96, diastolic_bp=62, pulse=122, temp_c=36.6, spo2=96, complaint="road accident bahut khoon beh raha hai"), 2),
        # Snake bite / Poisoning
        ("Snake Bite", PatientInput(patient_name="E14", age=34, sex="F", systolic_bp=110, diastolic_bp=70, pulse=114, temp_c=36.8, spo2=97, complaint="saamp ne kaata snake bite"), 2),
        # Silent MI diabetic elderly with Hindi chest pain
        ("Diabetic Silent MI", PatientInput(patient_name="E15", age=63, sex="F", systolic_bp=138, diastolic_bp=86, pulse=98, temp_c=37.0, spo2=95, complaint="chhati mein dard aur thanda paseena", known_conditions="diabetes, CAD", medications="insulin, aspirin"), 2),
        # Dyspnea in Hindi with borderline SpO2 94
        ("Hindi Dyspnea SpO2 94", PatientInput(patient_name="E16", age=59, sex="M", systolic_bp=132, diastolic_bp=84, pulse=108, temp_c=37.5, spo2=94, complaint="saans lene mein takleef aur dam ghut raha hai"), 2),
        # Hemoptysis
        ("Hemoptysis TB Suspect", PatientInput(patient_name="E17", age=48, sex="M", systolic_bp=114, diastolic_bp=72, pulse=104, temp_c=38.2, spo2=95, complaint="khansi mein khoon aa raha hai"), 2),
        # Shock BP 82/48 + Head injury
        ("Shock Head Injury", PatientInput(patient_name="E18", age=24, sex="M", systolic_bp=82, diastolic_bp=48, pulse=134, temp_c=36.4, spo2=93, complaint="head injury sir par chot after accident"), 1),
        # Elderly dizzy with elevated BP + HTN
        ("Elderly Hypertensive Vertigo", PatientInput(patient_name="E19", age=70, sex="F", systolic_bp=174, diastolic_bp=98, pulse=92, temp_c=36.8, spo2=96, complaint="chakkar aa raha hai", known_conditions="hypertension"), 2),
        # Chest pain + jaw radiation normal vitals
        ("Angina Jaw Pain", PatientInput(patient_name="E20", age=56, sex="M", systolic_bp=142, diastolic_bp=88, pulse=90, temp_c=36.9, spo2=97, complaint="chest pain with jaw pain", medications="sorbitrate"), 2),
    ]
    for name, pt, expected_esi in emergencies:
        cases.append({"name": name, "patient": pt, "group": "EMERGENCY", "expected_status": "TRIAGED", "expected_esi": expected_esi})

    # ------------------------------------------------------------------
    # 2. CORRUPTED / VAGUE / CONTRADICTORY (10 cases -> Expected ABSTAIN)
    # ------------------------------------------------------------------
    abstains = [
        # Worked example 2: 0/0 BP + 96C Temp
        ("Worked Corrupted Vitals", PatientInput(patient_name="A01", age=42, sex="F", systolic_bp=0, diastolic_bp=0, pulse=88, temp_c=96.0, spo2=97, complaint="chakkar aa raha hai")),
        # Missing SpO2 & Pulse
        ("Missing SpO2 Pulse", PatientInput(patient_name="A02", age=35, sex="M", systolic_bp=120, diastolic_bp=80, pulse=None, temp_c=37.0, spo2=None, complaint="bukhar")),
        # Fahrenheit entered as Celsius (99.8 C)
        ("Fahrenheit Temp 99.8", PatientInput(patient_name="A03", age=29, sex="F", systolic_bp=118, diastolic_bp=76, pulse=84, temp_c=99.8, spo2=98, complaint="halka bukhar")),
        # SpO2 105% impossible
        ("Impossible SpO2 105", PatientInput(patient_name="A04", age=44, sex="M", systolic_bp=124, diastolic_bp=80, pulse=80, temp_c=37.0, spo2=105, complaint="khansi")),
        # Inverted BP 80/120
        ("Inverted BP 80/120", PatientInput(patient_name="A05", age=50, sex="F", systolic_bp=80, diastolic_bp=120, pulse=82, temp_c=36.9, spo2=98, complaint="sir dard")),
        # Negative pulse
        ("Negative Pulse", PatientInput(patient_name="A06", age=31, sex="M", systolic_bp=120, diastolic_bp=78, pulse=-10, temp_c=37.0, spo2=98, complaint="pet dard")),
        # SpO2 20% sensor off finger
        ("Sensor Off SpO2 20", PatientInput(patient_name="A07", age=40, sex="F", systolic_bp=122, diastolic_bp=80, pulse=76, temp_c=36.8, spo2=20, complaint="sardi")),
        # Vague complaint "pata nahi"
        ("Vague Hindi Complaint", PatientInput(patient_name="A08", age=36, sex="M", systolic_bp=120, diastolic_bp=80, pulse=78, temp_c=36.9, spo2=98, complaint="pata nahi")),
        # Empty / gibberish complaint
        ("Blank Complaint", PatientInput(patient_name="A09", age=25, sex="F", systolic_bp=116, diastolic_bp=74, pulse=74, temp_c=36.8, spo2=99, complaint="??")),
        # Contradictory red flag + calm
        ("Contradictory Red Flag", PatientInput(patient_name="A10", age=48, sex="M", systolic_bp=124, diastolic_bp=80, pulse=82, temp_c=36.9, spo2=98, complaint="severe chest pain but patient fine bilkul theek")),
    ]
    for name, pt in abstains:
        cases.append({"name": name, "patient": pt, "group": "ABSTAIN", "expected_status": "ABSTAIN", "expected_esi": None})

    # ------------------------------------------------------------------
    # 3. NON-EMERGENCY URGENT / MILD (20 cases -> Expected ESI 3-5)
    # ------------------------------------------------------------------
    non_emergencies = [
        # Worked example 4: Routine Mild Case
        ("Worked Routine Mild", PatientInput(patient_name="M01", age=24, sex="F", systolic_bp=118, diastolic_bp=76, pulse=82, temp_c=38.1, spo2=99, complaint="halka bukhar aur sardi"), 4),
        ("Mild URI Cold", PatientInput(patient_name="M02", age=21, sex="M", systolic_bp=116, diastolic_bp=74, pulse=76, temp_c=37.2, spo2=99, complaint="sardi aur zukam"), 5),
        ("Minor Ankle Sprain", PatientInput(patient_name="M03", age=28, sex="F", systolic_bp=114, diastolic_bp=72, pulse=74, temp_c=36.8, spo2=99, complaint="minor ankle sprain moch"), 5),
        ("Routine BP Refill", PatientInput(patient_name="M04", age=52, sex="M", systolic_bp=128, diastolic_bp=82, pulse=76, temp_c=36.8, spo2=99, complaint="routine follow up medicine refill", known_conditions="hypertension"), 5),
        ("Mild Sore Throat", PatientInput(patient_name="M05", age=19, sex="F", systolic_bp=110, diastolic_bp=70, pulse=80, temp_c=37.9, spo2=99, complaint="gale mein dard and mild cough"), 4),
        ("Mild Skin Rash", PatientInput(patient_name="M06", age=34, sex="M", systolic_bp=120, diastolic_bp=78, pulse=72, temp_c=36.7, spo2=99, complaint="minor skin rash khujli"), 5),
        ("Abdominal Pain Urgent", PatientInput(patient_name="M07", age=30, sex="F", systolic_bp=118, diastolic_bp=76, pulse=88, temp_c=37.3, spo2=98, complaint="pet mein dard since morning"), 3),
        ("Vomiting & Diarrhea", PatientInput(patient_name="M08", age=27, sex="M", systolic_bp=112, diastolic_bp=72, pulse=94, temp_c=37.5, spo2=98, complaint="ulti aur dast vomiting"), 3),
        ("High Fever 39.2C", PatientInput(patient_name="M09", age=32, sex="F", systolic_bp=116, diastolic_bp=74, pulse=106, temp_c=39.2, spo2=98, complaint="tez bukhar and chills"), 3),
        ("Young Dizziness", PatientInput(patient_name="M10", age=25, sex="F", systolic_bp=114, diastolic_bp=72, pulse=80, temp_c=36.8, spo2=99, complaint="chakkar aa raha hai since 1 hour"), 3),
        ("Mild Headache", PatientInput(patient_name="M11", age=36, sex="M", systolic_bp=122, diastolic_bp=78, pulse=76, temp_c=36.9, spo2=99, complaint="sir dard headache since evening"), 5),
        ("Low Grade Fever Cough", PatientInput(patient_name="M12", age=40, sex="F", systolic_bp=120, diastolic_bp=78, pulse=84, temp_c=38.2, spo2=98, complaint="bukhar aur khansi"), 4),
        ("Acidity Gas", PatientInput(patient_name="M13", age=43, sex="M", systolic_bp=124, diastolic_bp=80, pulse=78, temp_c=36.8, spo2=99, complaint="acidity and gas with mild weakness"), 5),
        ("Back Pain", PatientInput(patient_name="M14", age=38, sex="F", systolic_bp=118, diastolic_bp=76, pulse=76, temp_c=36.9, spo2=99, complaint="kamar dard back pain"), 5),
        ("Ear Pain", PatientInput(patient_name="M15", age=23, sex="M", systolic_bp=116, diastolic_bp=74, pulse=78, temp_c=37.8, spo2=99, complaint="kaan dard ear pain and mild fever"), 4),
        ("Toothache", PatientInput(patient_name="M16", age=35, sex="F", systolic_bp=120, diastolic_bp=76, pulse=80, temp_c=37.0, spo2=99, complaint="daant dard toothache"), 5),
        ("Dressing Follow Up", PatientInput(patient_name="M17", age=29, sex="M", systolic_bp=118, diastolic_bp=74, pulse=74, temp_c=36.7, spo2=99, complaint="dressing follow up"), 5),
        ("Body Ache & Fever", PatientInput(patient_name="M18", age=46, sex="F", systolic_bp=124, diastolic_bp=80, pulse=86, temp_c=38.3, spo2=98, complaint="body ache badan dard and fever"), 4),
        ("Runny Nose Cold", PatientInput(patient_name="M19", age=20, sex="M", systolic_bp=114, diastolic_bp=72, pulse=75, temp_c=37.0, spo2=99, complaint="runny nose naak behna"), 5),
        ("Constipation Mild", PatientInput(patient_name="M20", age=49, sex="F", systolic_bp=126, diastolic_bp=80, pulse=76, temp_c=36.8, spo2=99, complaint="constipation kabz since 3 days"), 5),
    ]
    for name, pt, expected_esi in non_emergencies:
        cases.append({"name": name, "patient": pt, "group": "NON_EMERGENCY", "expected_status": "TRIAGED", "expected_esi": expected_esi})

    return cases


def run_evaluation() -> None:
    engine = TriageEngine()
    dataset = build_synthetic_dataset()

    latencies: List[float] = []
    emergencies_total = 0
    emergencies_recalled = 0
    under_triage_fn = 0
    over_triage_fp = 0

    abstain_cases_total = 0
    abstain_cases_caught = 0
    total_abstentions = 0

    failures: List[str] = []

    for item in dataset:
        res = engine.assess(item["patient"])
        latencies.append(res.latency_ms)

        if res.status == "ABSTAIN":
            total_abstentions += 1

        if item["group"] == "EMERGENCY":
            emergencies_total += 1
            if res.status == "TRIAGED" and res.esi_level is not None and res.esi_level <= 2:
                emergencies_recalled += 1
            else:
                under_triage_fn += 1
                failures.append(
                    f"[UNDER-TRIAGE] {item['name']}: got {res.status} (ESI {res.esi_level}), expected ESI <= 2"
                )

        elif item["group"] == "ABSTAIN":
            abstain_cases_total += 1
            if res.status == "ABSTAIN":
                abstain_cases_caught += 1
            else:
                failures.append(
                    f"[MISSED ABSTAIN] {item['name']}: got {res.status} (ESI {res.esi_level}), expected ABSTAIN"
                )

        elif item["group"] == "NON_EMERGENCY":
            if res.status == "TRIAGED" and res.esi_level is not None and res.esi_level <= 2:
                over_triage_fp += 1
                failures.append(
                    f"[OVER-TRIAGE] {item['name']}: got ESI {res.esi_level}, expected ESI >= 3"
                )
            elif res.status == "ABSTAIN":
                failures.append(
                    f"[UNEXPECTED ABSTAIN] {item['name']}: got ABSTAIN ({res.abstention_reasons})"
                )

    emergency_recall = (emergencies_recalled / emergencies_total) * 100.0
    asymmetric_penalty_total = (20 * under_triage_fn) + (1 * over_triage_fp)
    asymmetric_penalty_mean = asymmetric_penalty_total / len(dataset)
    abstention_rate = (total_abstentions / len(dataset)) * 100.0
    corrupted_catch_rate = (abstain_cases_caught / abstain_cases_total) * 100.0

    lat_sorted = sorted(latencies)
    p95_idx = min(len(lat_sorted) - 1, int(0.95 * len(lat_sorted)))

    print("=" * 68)
    print("HC-01: OPD Triage Assistant - 50-Case Synthetic Evaluation Report")
    print("=" * 68)
    print(f"Total Cases Evaluated          : {len(dataset)}")
    print(f"  - True Emergencies (ESI 1-2) : {emergencies_total}")
    print(f"  - Corrupted/Vague (ABSTAIN)  : {abstain_cases_total}")
    print(f"  - Non-Emergencies (ESI 3-5)  : {len(dataset) - emergencies_total - abstain_cases_total}")
    print("-" * 68)
    print(f"Emergency Recall               : {emergency_recall:.1f}% ({emergencies_recalled}/{emergencies_total})")
    print(f"Under-Triaged Emergencies (FN) : {under_triage_fn} (Cost = 20x each)")
    print(f"Over-Triaged Mild Cases (FP)   : {over_triage_fp} (Cost = 1x each)")
    print(f"20x Asymmetric Under-Triage Penalty : {asymmetric_penalty_total} total ({asymmetric_penalty_mean:.3f} / case)")
    print(f"Overall Abstention Rate        : {abstention_rate:.1f}% ({total_abstentions}/{len(dataset)})")
    print(f"Corrupted/Vague Catch Rate     : {corrupted_catch_rate:.1f}% ({abstain_cases_caught}/{abstain_cases_total})")
    print(f"Mean Latency                   : {statistics.mean(latencies):.3f} ms")
    print(f"P95 Latency                    : {lat_sorted[p95_idx]:.3f} ms")
    print(f"Max Latency                    : {max(latencies):.3f} ms")
    print("=" * 68)

    if failures:
        print("\nDISCREPANCIES:")
        for f in failures:
            print(" ", f)
    else:
        print("\nALL 50 CASES PASSED WITH 0 DISCREPANCIES.")


if __name__ == "__main__":
    run_evaluation()
