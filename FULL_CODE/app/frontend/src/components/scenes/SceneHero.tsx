import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Activity, ShieldAlert, Sparkles, Stethoscope, UserCheck } from "lucide-react";
import { animateRevealElement } from "../../animations/timelines";

const HERO_DOCK_CARDS = [
  {
    to: "/triage",
    title: "Patient Intake",
    body: "Assess vitals and multilingual complaints in under 200 ms with rule guardrails.",
  },
  {
    to: "/queue",
    title: "Priority OPD Queue",
    body: "Live acuity ordering across 13 departments with SLA timers and nurse overrides.",
  },
  {
    to: "/simultaneous",
    title: "Simultaneous Rush",
    body: "Deterministic bay dispatch when multiple emergency arrivals hit at once.",
  },
  {
    to: "/metrics",
    title: "Safety & Metrics",
    body: "5,533 Week 4 holdout validation, calibration plot, and wait-cut simulation.",
  },
];

interface HeroCase {
  id: string;
  tab: string;
  patient: string;
  complaint: string;
  cleaned: string;
  signal: string;
  rule: string;
  verdict: string;
  verdictColor: string;
  dept: string;
  latency: string;
}

const HERO_CASES: HeroCase[] = [
  {
    id: "silent-mi",
    tab: "Silent MI · Hinglish",
    patient: "68y M · Family · BP 98/64 · HR 112 · SpO2 95%",
    complaint: "“subah se pet mein gas aur ghabrahat, thanda pasina”",
    cleaned: "All vitals plausible · Shock index 1.14",
    signal: "RF_CHEST_PAIN_CARDIAC (p = 0.89) · Diabetic + Epigastric",
    rule: "RULE_L2_RED_FLAG_FLOOR",
    verdict: "Level 2 · Emergent",
    verdictColor: "#E6B84D",
    dept: "Emergency/Casualty · Token #14 → Dispatch #1",
    latency: "78 ms",
  },
  {
    id: "critical-spo2",
    tab: "Hypoxia + °F Temp",
    patient: "62y M · Ambulance · BP 0/0 · Temp 101.6°F · SpO2 81%",
    complaint: "“saans bilkul nahi aa rahi, severe breathlessness”",
    cleaned: "BP 0/0 → Missing · Temp 101.6°F → 38.7°C",
    signal: "RF_RESP_DISTRESS · Critical Oxygen Deficit (19%)",
    rule: "RULE_L1_SPO2_CRITICAL (SpO2 < 85%)",
    verdict: "Level 1 · Resuscitation",
    verdictColor: "#F46B68",
    dept: "Casualty Bay Immediate",
    latency: "64 ms",
  },
  {
    id: "abstain-blank",
    tab: "Uninformative → ABSTAIN",
    patient: "41y F · Walk-in · BP 0/0 · HR — · SpO2 99%",
    complaint: "“doctor ko dikhana hai” (uninformative)",
    cleaned: "Only 1 usable vital (SpO2) · Unassessable P = 0.96",
    signal: "Insufficient clinical evidence for automated routing",
    rule: "ABSTAIN_SAFETY_GUARD (99/99 verified)",
    verdict: "ABSTAIN · Nurse Now",
    verdictColor: "#E6B84D",
    dept: "Direct Duty Triage Nurse Assessment",
    latency: "52 ms",
  },
];

export function SceneHero() {
  const [activeId, setActiveId] = useState(HERO_CASES[0].id);
  const previewBodyRef = useRef<HTMLDivElement>(null);
  const current = HERO_CASES.find((c) => c.id === activeId) ?? HERO_CASES[0];

  const handleSelectCase = (id: string) => {
    setActiveId(id);
    animateRevealElement(previewBodyRef.current);
  };

  return (
    <section
      id="scene-1"
      data-scene="0"
      className="relative min-h-[calc(100vh-4rem)] flex items-center py-12 lg:py-16 overflow-hidden"
    >
      {/* Dramatic Crimson + Brass ambient beam */}
      <div
        data-hero-beam
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 right-[16%] h-[135%] w-56 -rotate-12 opacity-40 blur-3xl"
        style={{
          background:
            "linear-gradient(180deg, rgba(163, 28, 27, 0.72) 0%, rgba(217, 165, 58, 0.22) 55%, transparent 100%)",
        }}
      />

      <div className="tg-container relative z-10">
        <div className="tg-grid items-center gap-y-12">
          {/* Left: Editorial Hook & Structured Entry CTAs */}
          <div className="col-span-12 lg:col-span-6 flex flex-col items-start gap-6">
            <span
              className="text-xs font-mono uppercase tracking-widest"
              style={{ color: "var(--accent)" }}
            >
              Safety-First Clinical Triage Engine
            </span>

            <h1 data-hero-title className="type-72 font-heading" style={{ color: "var(--ink)" }}>
              Triage<span style={{ color: "var(--crimson)" }}>Guard</span>
            </h1>

            <p
              data-hero-sub
              className="type-24 max-w-xl font-normal m-0"
              style={{ color: "var(--muted)" }}
            >
              Multilingual OPD decision support that promotes silent emergencies ahead of routine queues in under 200 ms.
            </p>

            <div data-hero-cta className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 text-sm font-semibold no-underline transition-transform hover:scale-[1.02]"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                <span>Open Clinical Dashboard</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                to="/triage"
                className="inline-flex items-center gap-2 rounded-full border px-6 py-3.5 text-sm font-medium no-underline transition-colors"
                style={{
                  backgroundColor: "rgba(23, 23, 23, 0.7)",
                  borderColor: "var(--olive)",
                  color: "var(--ink)",
                }}
              >
                <Stethoscope size={15} aria-hidden="true" />
                <span>Launch Patient Intake</span>
              </Link>
            </div>

            {/* Crisp Monograph Trust Strip */}
            <div
              data-hero-trust
              className="w-full pt-6 mt-2 border-t grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs"
              style={{ borderColor: "var(--line)" }}
            >
              <div>
                <div className="font-semibold" style={{ color: "var(--ink)" }}>5-Fold Ensemble</div>
                <div style={{ color: "var(--muted)" }}>Linear + HGB + Isotonic</div>
              </div>
              <div>
                <div className="font-semibold" style={{ color: "var(--ink)" }}>11 Languages</div>
                <div style={{ color: "var(--muted)" }}>Voice + Devanagari</div>
              </div>
              <div>
                <div className="font-semibold" style={{ color: "var(--ink)" }}>99/99 ABSTAIN</div>
                <div style={{ color: "var(--muted)" }}>Zero false abstains</div>
              </div>
              <div>
                <div className="font-semibold" style={{ color: "var(--ink)" }}>3-Way Rush</div>
                <div style={{ color: "var(--muted)" }}>Parallel bay resolver</div>
              </div>
            </div>
          </div>

          {/* Right: Interactive Live Decision Core Window */}
          <div className="col-span-12 lg:col-span-6">
            <div className="relative">
              <div
                data-hero-frame
                aria-hidden="true"
                className="tg-brass-frame pointer-events-none absolute -inset-3 rounded-2xl opacity-35"
              />
              <div
                data-hero-frame
                className="tg-brass-frame relative rounded-2xl p-6 sm:p-7 flex flex-col gap-5 backdrop-blur-sm"
                style={{ backgroundColor: "rgba(10, 14, 12, 0.94)" }}
              >
                {/* Header + Case Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b" style={{ borderColor: "var(--line)" }}>
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider" style={{ color: "var(--brass)" }}>
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--crimson)" }} />
                    <span>Live Decision Preview</span>
                  </div>
                  <span className="text-[11px] font-mono" style={{ color: "var(--muted)" }}>
                    {current.latency}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sample clinical cases">
                  {HERO_CASES.map((item) => {
                    const active = item.id === current.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => handleSelectCase(item.id)}
                        className="rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors"
                        style={{
                          backgroundColor: active ? "var(--accent)" : "var(--surface)",
                          color: active ? "var(--accent-ink)" : "var(--muted)",
                          borderColor: active ? "var(--accent)" : "var(--line)",
                        }}
                      >
                        {item.tab}
                      </button>
                    );
                  })}
                </div>

                <div ref={previewBodyRef} className="flex flex-col gap-5">
                  {/* Simulated Intake Stream */}
                  <div className="space-y-3 border-b pb-4" style={{ borderColor: "var(--line)" }}>
                    <div className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                      {current.patient}
                    </div>
                    <div className="text-sm font-medium" style={{ color: "var(--ink)" }}>
                      {current.complaint ?? "—"}
                    </div>
                  </div>

                  {/* 3-Layer Resolution Trace */}
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-start gap-2.5">
                      <Activity size={14} className="shrink-0 mt-0.5" style={{ color: "var(--olive)" }} aria-hidden="true" />
                      <div>
                        <span className="font-semibold" style={{ color: "var(--ink)" }}>Vitals Clean: </span>
                        <span style={{ color: "var(--muted)" }}>{current.cleaned}</span>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <Sparkles size={14} className="shrink-0 mt-0.5" style={{ color: "var(--brass)" }} aria-hidden="true" />
                      <div>
                        <span className="font-semibold" style={{ color: "var(--ink)" }}>ML Signal: </span>
                        <span style={{ color: "var(--muted)" }}>{current.signal}</span>
                      </div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert size={14} className="shrink-0 mt-0.5" style={{ color: "var(--crimson)" }} aria-hidden="true" />
                      <div>
                        <span className="font-semibold" style={{ color: "var(--ink)" }}>Safety Rail: </span>
                        <span className="font-mono" style={{ color: "var(--accent)" }}>{current.rule}</span>
                      </div>
                    </div>
                  </div>

                  {/* Verdict Strip */}
                  <div
                    className="pt-4 border-t flex flex-wrap items-center justify-between gap-2"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <div className="flex items-center gap-2">
                      <UserCheck size={15} style={{ color: current.verdictColor }} aria-hidden="true" />
                      <span className="font-heading font-bold text-sm" style={{ color: current.verdictColor }}>
                        {current.verdict}
                      </span>
                    </div>
                    <span className="text-xs font-mono" style={{ color: "var(--ink)" }}>
                      {current.dept}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom 4-Card Translucent Quick-Action Strip */}
          <div className="col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            {HERO_DOCK_CARDS.map((card) => (
              <Link
                key={card.to}
                to={card.to}
                data-hero-dock
                className="tg-glass-dock-card rounded-2xl p-5 flex flex-col justify-between gap-4 no-underline group"
              >
                <div className="space-y-1.5">
                  <h2 className="text-base font-heading font-semibold" style={{ color: "var(--ink)" }}>
                    {card.title}
                  </h2>
                  <p className="text-xs leading-relaxed m-0" style={{ color: "var(--muted)" }}>
                    {card.body}
                  </p>
                </div>
                <span
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  style={{
                    borderColor: "rgba(217, 165, 58, 0.35)",
                    backgroundColor: "rgba(217, 165, 58, 0.1)",
                    color: "var(--accent)",
                  }}
                >
                  <ArrowUpRight size={14} aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
