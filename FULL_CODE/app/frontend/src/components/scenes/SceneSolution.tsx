import { Activity, ShieldAlert, UserCheck } from "lucide-react";

const PILLARS = [
  {
    icon: Activity,
    title: "Assess",
    body: "Clean dirty vitals and read Hinglish, Devanagari, and Indic complaints in milliseconds.",
  },
  {
    icon: ShieldAlert,
    title: "Escalate",
    body: "Hard-coded critical-vital rails and calibrated risk move emergencies straight to the front.",
  },
  {
    icon: UserCheck,
    title: "Assist",
    body: "Surfaces evidence, ABSTAIN uncertainty, and keeps the triage nurse in full override control.",
  },
];

const QUEUE_SLOTS = Array.from({ length: 10 }, (_, i) => i);

export function SceneSolution() {
  return (
    <section
      id="scene-3"
      data-scene="2"
      className="min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-16 border-t"
      style={{ borderColor: "var(--line)" }}
    >
      <div className="tg-container">
        <div className="tg-grid">
          <div className="col-span-12 lg:col-span-9 flex flex-col gap-4">
            <span className="type-14 font-medium uppercase tracking-wider" style={{ color: "var(--accent)" }}>
              03 · Priority Routing
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Emergencies jump the queue immediately.
            </h2>
          </div>

          <div className="col-span-12 pt-2">
            <div className="tg-card p-6 sm:p-8 overflow-hidden">
              <div className="relative flex items-center gap-3 sm:gap-4 py-3">
                {QUEUE_SLOTS.map((slot) => (
                  <span
                    key={slot}
                    data-solution-grey
                    className="block h-5 w-5 shrink-0 rounded-full border"
                    style={{
                      backgroundColor: "var(--line)",
                      borderColor: "var(--muted)",
                    }}
                  />
                ))}
                <span
                  data-solution-red
                  className="block h-6 w-6 shrink-0 rounded-full shadow-sm"
                  style={{ backgroundColor: "var(--l1)" }}
                  title="Emergency patient promoted to front"
                />
              </div>
              <p className="mt-4 mb-0 type-14" style={{ color: "var(--muted)" }}>
                True emergencies leapfrog routine tokens while non-urgent visits wait in safe priority order.
              </p>
            </div>
          </div>

          <div className="col-span-12 pt-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {PILLARS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} data-solution-caption className="tg-card p-6 flex flex-col gap-3">
                    <Icon size={20} strokeWidth={1.75} style={{ color: "var(--accent)" }} aria-hidden="true" />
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
