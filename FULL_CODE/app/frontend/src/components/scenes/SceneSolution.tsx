import { useState } from "react";
import { Activity, ShieldAlert, UserCheck } from "lucide-react";

const PILLARS = [
  {
    icon: Activity,
    title: "Clean & Normalize",
    body: "Recovers °F temperatures, swapped SBP/DBP, 0/0 unmeasured vitals, and Indic/Hinglish shorthand in milliseconds.",
  },
  {
    icon: ShieldAlert,
    title: "Deterministic Escalation",
    body: "Critical SpO2, pediatric shock limits, and detected red-flag probabilities override scores upward—never downward.",
  },
  {
    icon: UserCheck,
    title: "Nurse Authority & ABSTAIN",
    body: "Flags insufficient inputs cleanly to Duty Triage Nurse and logs mandatory clinical reasons for every manual override.",
  },
];

const PIPELINE_EXAMPLES = [
  {
    id: "vitals",
    label: "01 · Messy Vitals",
    raw: "BP 76/118 mmHg · Temp 101.6 · SpO2 999%",
    out: "Recovered BP 118/76 · Converted Temp 38.7°C · SpO2 999% flagged implausible",
  },
  {
    id: "nlp",
    label: "02 · Multilingual NLP",
    raw: "“मुझे कमज़ोरी है और ठंडा पसीना आ रहा है” (DM2)",
    out: "Transliterated Devanagari → Matched cardiac-equivalent sweat risk → RF_CHEST_PAIN_CARDIAC",
  },
  {
    id: "rush",
    label: "03 · Simultaneous Surge",
    raw: "3 patients checked in at identical timestamp 14:22:08",
    out: "Tie-broken deterministically by Acuity → Safety Rule → P(Emergency) → Ambulance/Vulnerability",
  },
];

const QUEUE_SLOTS = Array.from({ length: 10 }, (_, i) => i);

export function SceneSolution() {
  const [exId, setExId] = useState(PIPELINE_EXAMPLES[0].id);
  const activeEx = PIPELINE_EXAMPLES.find((e) => e.id === exId) ?? PIPELINE_EXAMPLES[0];

  return (
    <section
      id="scene-3"
      data-scene="2"
      className="relative min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-16 border-t overflow-hidden"
      style={{ borderColor: "var(--line)" }}
    >
      {/* Subtle botanical/clinical arc watermark */}
      <svg
        aria-hidden="true"
        viewBox="0 0 600 600"
        className="pointer-events-none absolute -left-24 bottom-0 w-[440px] opacity-15"
        fill="none"
      >
        <path
          data-wave-path
          d="M40 560 C 120 380, 260 220, 480 80"
          stroke="rgba(217, 165, 58, 0.55)"
          strokeWidth="1.2"
        />
        <path
          data-wave-path
          d="M80 560 C 180 410, 320 270, 520 140"
          stroke="rgba(125, 139, 94, 0.5)"
          strokeWidth="1"
        />
        <circle data-wave-path cx="340" cy="240" r="140" stroke="rgba(217, 165, 58, 0.28)" strokeWidth="1" />
      </svg>

      <div className="tg-container relative z-10">
        <div className="tg-grid gap-y-8">
          <div className="col-span-12 lg:col-span-9 flex flex-col gap-4">
            <span className="text-xs font-mono uppercase tracking-widest" style={{ color: "var(--accent)" }}>
              03 · Priority Routing &amp; Normalization
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Urgent patients leapfrog routine queues on arrival.
            </h2>
          </div>

          {/* Animated Promotion Lane + Interactive Data Transform */}
          <div
            data-clip-reveal
            className="col-span-12 grid grid-cols-1 lg:grid-cols-12 gap-8 border-y py-6"
            style={{ borderColor: "var(--line)" }}
          >
            <div className="lg:col-span-6 flex flex-col justify-center overflow-hidden">
              <div className="relative flex items-center gap-3 sm:gap-4 py-3">
                {QUEUE_SLOTS.map((slot) => (
                  <span
                    key={slot}
                    data-solution-grey
                    className="block h-5 w-5 shrink-0 rounded-full border"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--muted)",
                    }}
                  />
                ))}
                <span
                  data-solution-red
                  className="block h-6 w-6 shrink-0 rounded-full shadow-sm"
                  style={{ backgroundColor: "var(--l1)", boxShadow: "0 0 12px rgba(244, 107, 104, 0.6)" }}
                  title="Emergency patient promoted to front"
                />
              </div>
              <p className="mt-3 mb-0 text-xs" style={{ color: "var(--muted)" }}>
                Emergencies move to position #1 ahead of non-urgent tokens across all 13 OPD counters.
              </p>
            </div>

            <div className="lg:col-span-6 lg:border-l lg:pl-8 flex flex-col gap-3" style={{ borderColor: "var(--line)" }}>
              <div className="flex flex-wrap gap-2">
                {PIPELINE_EXAMPLES.map((ex) => {
                  const selected = ex.id === activeEx.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setExId(ex.id)}
                      className="rounded-lg border px-3 py-1 text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: selected ? "var(--accent)" : "var(--surface)",
                        color: selected ? "var(--accent-ink)" : "var(--muted)",
                        borderColor: selected ? "var(--accent)" : "var(--line)",
                      }}
                    >
                      {ex.label}
                    </button>
                  );
                })}
              </div>
              <div className="text-xs font-mono" style={{ color: "var(--ink)" }}>
                Input: <span style={{ color: "var(--muted)" }}>{activeEx.raw}</span>
              </div>
              <div className="text-xs font-mono" style={{ color: "var(--accent)" }}>
                Output: {activeEx.out}
              </div>
            </div>
          </div>

          <div className="col-span-12">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {PILLARS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} data-solution-caption className="flex flex-col gap-2.5">
                    <Icon size={18} strokeWidth={1.75} style={{ color: "var(--accent)" }} aria-hidden="true" />
                    <h3 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                      {item.title}
                    </h3>
                    <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                      {item.body}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
