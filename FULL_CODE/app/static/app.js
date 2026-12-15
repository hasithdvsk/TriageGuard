/* TriageGuard — GSAP-Choreographed Clinician-Assisting OPD Frontend */

const hasGSAP = typeof window.gsap !== "undefined";
const LEVEL_NAMES = {
  "1": "RESUSCITATION · IMMEDIATE",
  "2": "EMERGENT · TARGET ≤ 10–15 MIN",
  "3": "URGENT · TARGET ≤ 30–60 MIN",
  "4": "LESS URGENT · TARGET ≤ 2 H",
  "5": "NON-URGENT · ROUTINE QUEUE",
  "ABSTAIN": "ABSTAIN · SEND TO NURSE NOW",
};
const LEVEL_COLORS = {
  "1": "#ff2e4c",
  "2": "#ff7a18",
  "3": "#facc15",
  "4": "#22d3ee",
  "5": "#10b981",
  "ABSTAIN": "#a855f7",
};

let currentResult = null;
let queueMode = "priority";
let metricsLoaded = false;

/* ---------- GSAP Ambient & Boot Animations ---------- */
function initAwwwardsMotion() {
  if (!hasGSAP) return;
  if (window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  // Silky cursor spotlight via gsap.quickTo
  const glow = document.getElementById("cursorGlow");
  if (glow) {
    const xTo = gsap.quickTo(glow, "left", { duration: 0.45, ease: "power3" });
    const yTo = gsap.quickTo(glow, "top", { duration: 0.45, ease: "power3" });
    window.addEventListener("pointermove", (e) => {
      xTo(e.clientX);
      yTo(e.clientY);
    });
  }

  // Hero kinetic typography & shell reveal
  const tl = gsap.timeline({ defaults: { ease: "power4.out" } });
  tl.from(".topbar", { y: -24, opacity: 0, duration: 0.55 })
    .from(".eyebrow", { y: 12, opacity: 0, duration: 0.45 }, "-=0.3")
    .from(".line-inner", { yPercent: 110, duration: 0.75, stagger: 0.1 }, "-=0.35")
    .from(".kpi-tile", { y: 18, opacity: 0, duration: 0.5, stagger: 0.07 }, "-=0.45")
    .from(".panel", { y: 22, opacity: 0, duration: 0.55, stagger: 0.09 }, "-=0.4");

  // Magnetic CTA hover micro-interaction
  document.querySelectorAll(".magnetic").forEach((btn) => {
    btn.addEventListener("pointermove", (e) => {
      const r = btn.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) * 0.14;
      const dy = (e.clientY - (r.top + r.height / 2)) * 0.18;
      gsap.to(btn, { x: dx, y: dy, duration: 0.25, ease: "power2.out" });
    });
    btn.addEventListener("pointerleave", () => {
      gsap.to(btn, { x: 0, y: 0, duration: 0.45, ease: "elastic.out(1, 0.5)" });
    });
  });
}

function positionNavIndicator(activeBtn) {
  const ind = document.getElementById("navIndicator");
  if (!ind || !activeBtn) return;
  const x = activeBtn.offsetLeft - 4;
  const w = activeBtn.offsetWidth;
  if (hasGSAP) {
    gsap.to(ind, { x, width: w, duration: 0.38, ease: "power3.out" });
  } else {
    ind.style.transform = `translateX(${x}px)`;
    ind.style.width = `${w}px`;
  }
}

/* ---------- Tabs ---------- */
function initTabs() {
  const btns = document.querySelectorAll(".nav-btn");
  const active = document.querySelector(".nav-btn.active");
  requestAnimationFrame(() => positionNavIndicator(active));
  window.addEventListener("resize", () => positionNavIndicator(document.querySelector(".nav-btn.active")));

  btns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      btns.forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      positionNavIndicator(btn);

      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      const panel = document.getElementById(`tab-${target}`);
      panel.classList.add("active");
      if (hasGSAP) {
        gsap.fromTo(panel, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.42, ease: "power3.out" });
      }
      if (target === "queue") refreshQueue();
      if (target === "metrics" && !metricsLoaded) loadMetrics();
    });
  });
}

/* ---------- Health, Reference & Presets ---------- */
async function loadBootstrap() {
  try {
    const [hRes, refRes, samRes] = await Promise.all([
      fetch("/health"),
      fetch("/reference"),
      fetch("/samples"),
    ]);
    const h = await hRes.json();
    const ref = await refRes.json();
    const sam = await samRes.json();

    const healthText = document.getElementById("healthText");
    healthText.textContent = h.model_loaded ? `Engine Ready · ${h.n_departments} Depts` : "Model Missing";
    document.getElementById("queueCountBadge").textContent = h.queue_size ?? 0;

    // Populate override dept select
    const ovDept = document.getElementById("ovDept");
    ovDept.innerHTML = ref.departments.map((d) => `<option value="${d}">${d}</option>`).join("");

    // Populate presets
    const plist = document.getElementById("presetsList");
    plist.innerHTML = "";
    sam.samples.forEach((s) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "preset-chip";
      b.innerHTML = `<span class="preset-badge">${s.badge}</span><span>${s.label}</span>`;
      b.addEventListener("click", () => applyPreset(s.record));
      plist.appendChild(b);
    });
    if (hasGSAP) {
      gsap.from(".preset-chip", { opacity: 0, y: 10, duration: 0.35, stagger: 0.04, ease: "power2.out" });
    }
  } catch (err) {
    document.getElementById("healthText").textContent = "Backend Error";
  }

  // Also fetch metrics silently to populate hero KPIs
  loadMetrics(true);
}

function applyPreset(rec) {
  document.getElementById("fAgeYears").value = rec.age_years ?? 35;
  document.getElementById("fAgeMonths").value = rec.age_months ?? "";
  document.getElementById("fSex").value = rec.sex || "M";
  document.getElementById("fPregnant").value = rec.pregnant ?? "";
  document.getElementById("fArrivalMode").value = rec.arrival_mode || "walk-in";
  document.getElementById("fSbp").value = rec.bp_systolic ?? "";
  document.getElementById("fDbp").value = rec.bp_diastolic ?? "";
  document.getElementById("fHr").value = rec.pulse_bpm ?? "";
  document.getElementById("fTemp").value = rec.temp_c ?? "";
  document.getElementById("fSpo2").value = rec.spo2_pct ?? "";
  document.getElementById("fComplaint").value = rec.chief_complaint ?? "";
  document.getElementById("fConditions").value = rec.known_conditions ?? "";
  document.getElementById("fMeds").value = rec.current_medications ?? "";
  submitTriageForm();
}

/* ---------- Triage Submission & Animated Result ---------- */
function readNumOrNull(id) {
  const v = document.getElementById(id).value.trim();
  return v === "" ? null : Number(v);
}

async function submitTriageForm() {
  const payload = {
    age_years: Number(document.getElementById("fAgeYears").value || 0),
    age_months: readNumOrNull("fAgeMonths"),
    sex: document.getElementById("fSex").value,
    pregnant: document.getElementById("fPregnant").value,
    arrival_mode: document.getElementById("fArrivalMode").value,
    bp_systolic: readNumOrNull("fSbp"),
    bp_diastolic: readNumOrNull("fDbp"),
    pulse_bpm: readNumOrNull("fHr"),
    temp_c: readNumOrNull("fTemp"),
    spo2_pct: readNumOrNull("fSpo2"),
    chief_complaint: document.getElementById("fComplaint").value,
    known_conditions: document.getElementById("fConditions").value,
    current_medications: document.getElementById("fMeds").value,
    add_to_queue: document.getElementById("fEnqueue").checked,
  };

  const btn = document.getElementById("submitTriageBtn");
  btn.disabled = true;
  try {
    const res = await fetch("/triage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    renderDecision(data);
    refreshQueue();
  } finally {
    btn.disabled = false;
  }
}

function renderDecision(d) {
  currentResult = d;
  document.getElementById("emptyDecision").classList.add("hidden");
  const content = document.getElementById("decisionContent");
  content.classList.remove("hidden");
  document.getElementById("overrideForm").classList.add("hidden");
  document.getElementById("overrideMsg").textContent = "";

  const lvlKey = String(d.triage_level);
  const color = LEVEL_COLORS[lvlKey] || "#38bdf8";

  // Latency pill
  if (d.inference_ms != null) {
    document.getElementById("latencyPill").textContent = `${d.inference_ms} ms inference`;
  }

  // ABSTAIN banner
  const ab = document.getElementById("abstainBanner");
  ab.classList.toggle("hidden", lvlKey !== "ABSTAIN");

  // Level Pill & Dept
  const pill = document.getElementById("resLevelPill");
  pill.className = `level-pill lvl-${lvlKey}`;
  pill.textContent = lvlKey === "ABSTAIN" ? "ABSTAIN" : `LEVEL ${lvlKey}`;
  document.getElementById("resLevelTitle").textContent = LEVEL_NAMES[lvlKey] || "";
  document.getElementById("resDept").textContent = d.department || "Nurse Review (No Dept)";
  document.getElementById("resMetaMicro").textContent =
    `Visit ${d.visit_id} · ML suggested: ${d.ml_suggested_level} · P(Emerg): ${(d.emergency_probability * 100).toFixed(1)}% · ${d.inference_ms} ms`;

  // Confidence ring SVG
  const pct = Math.round((d.confidence || 0) * 100);
  const circ = 2 * Math.PI * 44; // 276.46
  const gauge = document.getElementById("gaugeFill");
  gauge.style.stroke = color;
  const targetOffset = circ * (1 - (d.confidence || 0));
  document.getElementById("resConfNum").textContent = `${pct}%`;

  // Warnings
  const wCard = document.getElementById("warningsCard");
  const wList = document.getElementById("warningsList");
  if (d.data_quality_warnings && d.data_quality_warnings.length) {
    wCard.classList.remove("hidden");
    wList.innerHTML = d.data_quality_warnings.map((w) => `<span class="warn-chip">${w}</span>`).join("");
  } else {
    wCard.classList.add("hidden");
    wList.innerHTML = "";
  }

  // Cleaned Vitals Strip
  const cv = d.cleaned_vitals || {};
  const fmt = (v, unit = "") => (v == null ? "—" : `${v}${unit}`);
  document.getElementById("cleanedVitalsStrip").innerHTML = `
    <div class="cv-cell"><span class="cv-k">CLEAN BP</span><span class="cv-v">${cv.sbp != null && cv.dbp != null ? `${Math.round(cv.sbp)}/${Math.round(cv.dbp)}` : "—"}</span></div>
    <div class="cv-cell"><span class="cv-k">PULSE</span><span class="cv-v">${fmt(cv.hr != null ? Math.round(cv.hr) : null, " bpm")}</span></div>
    <div class="cv-cell"><span class="cv-k">TEMP</span><span class="cv-v">${fmt(cv.temp_c, " °C")}</span></div>
    <div class="cv-cell"><span class="cv-k">SpO2</span><span class="cv-v">${fmt(cv.spo2_pct != null ? Math.round(cv.spo2_pct) : null, "%")}</span></div>
    <div class="cv-cell"><span class="cv-k">USABLE</span><span class="cv-v">${cv.n_usable_vitals ?? 0}/4</span></div>
  `;

  // Escalation Rules Fired
  const stamp = document.getElementById("escalatedStamp");
  stamp.classList.toggle("hidden", !d.was_escalated_by_rule);
  const rList = document.getElementById("rulesList");
  if (d.fired_rules && d.fired_rules.length) {
    rList.innerHTML = d.fired_rules
      .map((r) => `<div class="rule-item"><span class="rule-id">${r.rule_id} (→ L${r.level})</span><div>${r.reason}</div></div>`)
      .join("");
  } else {
    rList.innerHTML = `<div class="muted-note">No critical vital or floor escalation rule triggered; ML cost-optimal policy applied.</div>`;
  }

  // Red Flags with Evidence
  const rfList = document.getElementById("redFlagsList");
  const details = d.red_flags_detail || [];
  if (details.length) {
    rfList.innerHTML = details
      .map(
        (rf) => `
        <div class="rf-item">
          <div class="rf-code">${rf.code}${rf.score != null ? ` · p=${(rf.score * 100).toFixed(0)}%` : ""}</div>
          <div class="rf-ev">${rf.evidence}</div>
          <div class="rf-def">${rf.definition}</div>
        </div>`
      )
      .join("");
  } else {
    rfList.innerHTML = `<div class="muted-note">No red-flag warning signs detected.</div>`;
  }

  // Prob bars
  const pBars = document.getElementById("probBars");
  const lp = d.level_probabilities || {};
  pBars.innerHTML = ["1", "2", "3", "4", "5"]
    .map((k) => {
      const val = Number(lp[k] || 0);
      const p = (val * 100).toFixed(1);
      return `
        <div class="prob-row">
          <span>Level ${k}</span>
          <div class="prob-track"><div class="prob-fill" data-width="${p}%" style="background:${LEVEL_COLORS[k]}"></div></div>
          <span class="prob-pct">${p}%</span>
        </div>`;
    })
    .join("");

  // Prefill override defaults
  document.getElementById("ovLevel").value = lvlKey;
  if (d.department) document.getElementById("ovDept").value = d.department;

  // GSAP 3-stage result reveal
  if (hasGSAP) {
    const rtl = gsap.timeline();
    rtl.fromTo("#resultHero", { scale: 0.97, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: "power3.out" })
      .fromTo(gauge, { strokeDashoffset: circ }, { strokeDashoffset: targetOffset, duration: 0.75, ease: "power3.out" }, "-=0.2")
      .fromTo(".subcard, .cleaned-vitals-strip", { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, stagger: 0.05, ease: "power2.out" }, "-=0.55");
    document.querySelectorAll(".prob-fill").forEach((bar) => {
      gsap.to(bar, { width: bar.dataset.width, duration: 0.65, ease: "power3.out" });
    });
    if (d.was_escalated_by_rule) {
      gsap.fromTo(stamp, { scale: 1.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: "back.out(2)" });
    }
  } else {
    gauge.style.strokeDashoffset = targetOffset;
    document.querySelectorAll(".prob-fill").forEach((b) => (b.style.width = b.dataset.width));
  }
}

/* ---------- Override Logging ---------- */
async function submitOverride(e) {
  e.preventDefault();
  if (!currentResult) return;
  const body = {
    visit_id: currentResult.visit_id,
    original_level: currentResult.triage_level,
    override_level: document.getElementById("ovLevel").value,
    override_department: document.getElementById("ovDept").value,
    clinician_name: document.getElementById("ovClinician").value,
    reason: document.getElementById("ovReason").value,
  };
  const res = await fetch("/override", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) {
    document.getElementById("overrideMsg").textContent = "✓ Override logged & queue updated";
    document.getElementById("ovReason").value = "";
    refreshQueue();
  }
}

/* ---------- Live Queue ---------- */
async function refreshQueue() {
  try {
    const [qRes, fcfsRes, ovRes] = await Promise.all([
      fetch(`/queue?mode=${queueMode}`),
      fetch(`/queue?mode=fcfs`),
      fetch(`/overrides`),
    ]);
    const qData = await qRes.json();
    const fcfsData = await fcfsRes.json();
    const ovData = await ovRes.json();

    document.getElementById("queueCountBadge").textContent = qData.count ?? 0;

    const fcfsRankMap = {};
    (fcfsData.queue || []).forEach((item, idx) => (fcfsRankMap[item.visit_id] = idx + 1));

    const tbody = document.getElementById("queueTbody");
    tbody.innerHTML = (qData.queue || [])
      .map((item, idx) => {
        const lvl = String(item.triage_level);
        const col = LEVEL_COLORS[lvl] || "#38bdf8";
        const fcfsPos = fcfsRankMap[item.visit_id] || idx + 1;
        const delta = fcfsPos - (idx + 1);
        const deltaHtml =
          queueMode === "priority" && delta > 0
            ? `<span class="delta-up">▲ +${delta} vs FCFS</span>`
            : `<span class="delta-down">FCFS #${fcfsPos}</span>`;
        const rfStr = (item.red_flags || []).join(", ") || "—";
        const ruleStr = (item.fired_rules || []).map((r) => r.rule_id).slice(0, 2).join(", ");
        return `
          <tr class="q-row">
            <td><strong>#${idx + 1}</strong></td>
            <td><code>#${item.token_no}</code></td>
            <td>
              <div><strong>${item.age_years ?? "?"}y ${item.sex || ""}</strong> · ${item.arrival_mode || "walk-in"}</div>
              <div class="muted-note">${item.chief_complaint || "(blank complaint)"}</div>
            </td>
            <td><span class="q-badge" style="background:${col}22;color:${col};border:1px solid ${col}">${lvl === "ABSTAIN" ? "ABSTAIN" : "L" + lvl}</span>${item.overridden ? '<div class="muted-note">Overridden</div>' : ""}</td>
            <td>${item.department || "Nurse Review"}</td>
            <td><div class="rf-code">${rfStr}</div><div class="muted-note">${ruleStr}</div></td>
            <td>${deltaHtml}</td>
            <td><button class="btn-ghost btn-sm" onclick="completeVisit('${item.visit_id}')">Seen ✓</button></td>
          </tr>`;
      })
      .join("");

    if (hasGSAP) {
      gsap.from(".q-row", { opacity: 0, y: 8, duration: 0.28, stagger: 0.03, ease: "power2.out" });
    }

    const feed = document.getElementById("overridesFeed");
    const ovs = ovData.overrides || [];
    feed.innerHTML = ovs.length
      ? ovs
          .map(
            (o) => `
          <div class="audit-row">
            <div><strong>${o.visit_id}</strong> · ${o.original_level} → <strong>${o.override_level}</strong> (${o.override_department || "—"})</div>
            <div>"${o.reason}" — <em>${o.clinician_name}</em> (${o.timestamp})</div>
          </div>`
          )
          .join("")
      : `<div class="muted-note">No clinician overrides logged in this session yet.</div>`;
  } catch (_) {}
}

window.completeVisit = async function (visitId) {
  await fetch(`/queue/${encodeURIComponent(visitId)}/complete`, { method: "POST" });
  refreshQueue();
};

/* ---------- Safety & Metrics Dashboard ---------- */
async function loadMetrics(onlyHero = false) {
  try {
    const res = await fetch("/metrics");
    if (!res.ok) return;
    const data = await res.json();
    const vm = data.validation_metrics || {};
    const base = data.baseline_train_reference || {};
    const sim = data.queue_simulation;

    // Hero KPIs
    document.getElementById("heroRecall").textContent = vm.emergency_recall != null ? `${(vm.emergency_recall * 100).toFixed(1)}%` : "--";
    document.getElementById("heroSafety").textContent = vm.normalised_safety_score != null ? vm.normalised_safety_score.toFixed(3) : "--";
    document.getElementById("heroLatency").textContent = vm.single_patient_inference_ms != null ? `${vm.single_patient_inference_ms} ms` : "--";
    if (sim && sim.emergency_wait_reduction_pct != null) {
      document.getElementById("heroWaitSaved").textContent = `${sim.emergency_wait_reduction_pct.toFixed(1)}%`;
    }

    if (onlyHero) return;
    metricsLoaded = true;

    // 6 Score Cards
    const cards = [
      { lbl: "Primary Score", val: vm.primary_score?.toFixed(4), delta: `vs baseline ${base.primary_score?.toFixed(4)}` },
      { lbl: "Emergency Recall", val: `${(vm.emergency_recall * 100).toFixed(2)}%`, delta: `${vm.n_true_emergencies - vm.n_missed_emergencies}/${vm.n_true_emergencies} caught` },
      { lbl: "Normalised Safety", val: vm.normalised_safety_score?.toFixed(4), delta: `vs baseline ${base.normalised_safety_score?.toFixed(4)}` },
      { lbl: "Dept Accuracy", val: `${(vm.department_accuracy * 100).toFixed(1)}%`, delta: `vs baseline ${(base.department_accuracy * 100).toFixed(1)}%` },
      { lbl: "Red-Flag Micro-F1", val: vm.red_flag_micro_f1?.toFixed(4), delta: `P ${vm.red_flag_precision?.toFixed(2)} / R ${vm.red_flag_recall?.toFixed(2)}` },
      { lbl: "Team Cost (Val)", val: vm.team_cost?.toFixed(1), delta: `Always-4 ref: ${vm.reference_cost_all_level4?.toFixed(1)}` },
    ];
    document.getElementById("scoreCardsGrid").innerHTML = cards
      .map(
        (c) => `
      <div class="score-box">
        <div class="lbl">${c.lbl}</div>
        <div class="val">${c.val ?? "--"}</div>
        <div class="delta">${c.delta}</div>
      </div>`
      )
      .join("");

    // Cost comparison bars
    const refC = vm.reference_cost_all_level4 || 1;
    const teamC = vm.team_cost || 0;
    const baseEstC = refC * (1 - (base.normalised_safety_score || 0.42));
    document.getElementById("costCompareBars").innerHTML = `
      <div class="cc-row">
        <div class="cc-head"><span>TriageAssist (Hybrid + Cost Argmin)</span><strong>${teamC.toFixed(1)}</strong></div>
        <div class="cc-track"><div class="cc-fill" style="width:${Math.min(100, (teamC / refC) * 100).toFixed(1)}%;background:var(--l5)"></div></div>
      </div>
      <div class="cc-row">
        <div class="cc-head"><span>Rules-Only Baseline (~58% ref cost)</span><strong>~${baseEstC.toFixed(0)}</strong></div>
        <div class="cc-track"><div class="cc-fill" style="width:${Math.min(100, (baseEstC / refC) * 100).toFixed(1)}%;background:var(--l3)"></div></div>
      </div>
      <div class="cc-row">
        <div class="cc-head"><span>Always Level-4 Reference</span><strong>${refC.toFixed(1)}</strong></div>
        <div class="cc-track"><div class="cc-fill" style="width:100%;background:var(--l1)"></div></div>
      </div>
    `;

    // Calibration SVG Plot
    renderCalibrationSVG(vm.calibration_curve || []);

    // Confusion Matrix
    renderConfusionMatrix(vm.confusion_true_by_pred || {});

    // Stretch Simulation
    if (sim) {
      const emFcfs = sim.emergencies?.fcfs || {};
      const emPrio = sim.emergencies?.triage_priority || {};
      const nemFcfs = sim.non_emergencies?.fcfs || {};
      const nemPrio = sim.non_emergencies?.triage_priority || {};
      document.getElementById("stretchSimWrap").innerHTML = `
        <div class="stretch-cards">
          <div class="stretch-box">
            <div class="lbl">Emergency Mean Wait Reduction</div>
            <div class="stretch-big">-${sim.emergency_wait_reduction_pct}%</div>
            <div class="muted-note">FCFS ${emFcfs.mean_min}m → Priority ${emPrio.mean_min}m</div>
          </div>
          <div class="stretch-box">
            <div class="lbl">Emergency P90 Wait</div>
            <div class="stretch-big">${emPrio.p90_min}m</div>
            <div class="muted-note">Was ${emFcfs.p90_min}m under FCFS</div>
          </div>
          <div class="stretch-box">
            <div class="lbl">Simulated Validation Visits</div>
            <div class="val">${sim.total_visits_simulated?.toLocaleString()}</div>
            <div class="muted-note">${sim.opd_days} OPD days (2 doctors)</div>
          </div>
          <div class="stretch-box">
            <div class="lbl">Non-Emergency Mean Wait</div>
            <div class="val">${nemPrio.mean_min}m</div>
            <div class="muted-note">FCFS baseline: ${nemFcfs.mean_min}m</div>
          </div>
        </div>
      `;
    }
  } catch (_) {}
}

function renderCalibrationSVG(bins) {
  const wrap = document.getElementById("calibrationPlotWrap");
  if (!bins.length) {
    wrap.innerHTML = `<div class="muted-note">No calibration bins available.</div>`;
    return;
  }
  const w = 360, h = 230, pad = 34;
  const sx = (x) => pad + x * (w - 2 * pad);
  const sy = (y) => h - pad - y * (h - 2 * pad);
  const pts = bins.map((b) => `${sx(b.mean_pred).toFixed(1)},${sy(b.empirical_rate).toFixed(1)}`).join(" ");
  const dots = bins
    .map((b) => `<circle cx="${sx(b.mean_pred).toFixed(1)}" cy="${sy(b.empirical_rate).toFixed(1)}" r="4.5" fill="#38bdf8" stroke="#070b12" stroke-width="1.5"><title>Pred ${b.mean_pred} | Emp ${b.empirical_rate} (n=${b.count})</title></circle>`)
    .join("");
  wrap.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}">
      <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="#334155" />
      <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${h - pad}" stroke="#334155" />
      <line x1="${sx(0)}" y1="${sy(0)}" x2="${sx(1)}" y2="${sy(1)}" stroke="#64748b" stroke-dasharray="4 4" />
      <polyline id="calLine" fill="none" stroke="#38bdf8" stroke-width="2.5" points="${pts}" />
      ${dots}
      <text x="${w / 2}" y="${h - 8}" fill="#94a3b8" font-size="10" text-anchor="middle">Predicted P(Emergency)</text>
      <text x="12" y="${h / 2}" fill="#94a3b8" font-size="10" transform="rotate(-90 12 ${h / 2})" text-anchor="middle">Observed Rate</text>
    </svg>`;
  const line = document.getElementById("calLine");
  if (hasGSAP && line && line.getTotalLength) {
    const len = line.getTotalLength();
    gsap.fromTo(line, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.0, ease: "power2.out" });
  }
}

function renderConfusionMatrix(cm) {
  const cols = ["1", "2", "3", "4", "5", "ABSTAIN"];
  const rows = ["1", "2", "3", "4", "5"];
  const body = rows
    .map((r) => {
      const rowObj = cm[r] || {};
      const cells = cols
        .map((c) => {
          const val = rowObj[c] || 0;
          const isDiag = r === c;
          const isDangerMiss = (r === "1" || r === "2") && ["3", "4", "5"].includes(c) && val > 0;
          const bg = isDiag ? "rgba(16,185,129,0.22)" : isDangerMiss ? "rgba(255,46,76,0.28)" : "transparent";
          return `<td style="background:${bg}">${val}</td>`;
        })
        .join("");
      return `<tr><th>True ${r}</th>${cells}</tr>`;
    })
    .join("");
  document.getElementById("confusionMatrixWrap").innerHTML = `
    <table class="cm-table">
      <thead><tr><th>True \\ Pred</th>${cols.map((c) => `<th>${c}</th>`).join("")}</tr></thead>
      <tbody>${body}</tbody>
    </table>`;
}

/* ---------- Init ---------- */
document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  initAwwwardsMotion();
  loadBootstrap();
  refreshQueue();

  document.getElementById("triageForm").addEventListener("submit", (e) => {
    e.preventDefault();
    submitTriageForm();
  });
  document.getElementById("clearFormBtn").addEventListener("click", () => {
    document.getElementById("triageForm").reset();
  });
  document.getElementById("toggleOverrideBtn").addEventListener("click", () => {
    document.getElementById("overrideForm").classList.toggle("hidden");
  });
  document.getElementById("overrideForm").addEventListener("submit", submitOverride);

  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      queueMode = btn.dataset.qmode;
      refreshQueue();
    });
  });
  document.getElementById("reseedQueueBtn").addEventListener("click", async () => {
    await fetch("/queue/seed?count=12", { method: "POST" });
    refreshQueue();
  });
});
