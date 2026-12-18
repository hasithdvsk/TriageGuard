import { Droplets, Languages, Gauge, Scale } from "lucide-react";

const STEPS = [
  {
    num: "01",
    title: "Clean vitals",
    icon: Droplets,
    detail: "0 → NaN, °F → °C conversion, swapped SBP/DBP recovery, and age plausibility checks with explicit nurse warnings.",
  },
  {
    num: "02",
    title: "Read complaint",
    icon: Languages,
    detail: "Devanagari transliteration, shorthand expansion (c/o, x3d), negation tagging, and Hinglish/Indic symptom lexicons.",
  },
  {
    num: "03",
    title: "Estimate risk",
    icon: Gauge,
    detail: "Stacked TF-IDF linear experts + HistGradientBoosting calibrated via isotonic regression across 5 levels and 30 red flags.",
  },
  {
    num: "04",
    title: "Cost-aware decision",
    icon: Scale,
    detail: "Minimizes asymmetric clinical cost (20× missed emergency penalty) with ABSTAIN routing when evidence is insufficient.",
  },
];

export function SceneHowItWorks() {
  return (
    <section
      id="scene-4"
      data-scene="3"
      className="min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-16 border-t overflow-hidden"
      style={{ borderColor: "var(--line)" }}
    >
      <div className="tg-container">
        <div className="tg-grid">
          <div className="col-span-12 lg:col-span-9 flex flex-col gap-4 pb-4">
            <span className="type-14 font-medium uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              04 · How It Works
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Four deterministic and ML stages under 200 ms.
            </h2>
          </div>

          <div data-how-viewport className="col-span-12 overflow-hidden">
            <div data-how-track className="grid grid-cols-1 md:flex md:w-max gap-6">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <article
                    key={step.num}
                    data-how-step
                    className="tg-card p-8 md:w-[360px] md:shrink-0 flex flex-col justify-between gap-6"
                  >
                    <div className="flex items-center justify-between">
                      <span className="type-14 font-semibold" style={{ color: "var(--accent)" }}>
                        STEP {step.num}
                      </span>
                      <Icon size={20} strokeWidth={1.75} style={{ color: "var(--ink)" }} aria-hidden="true" />
                    </div>
                    <div className="flex flex-col gap-3">
                      <h3 className="type-24 font-heading" style={{ color: "var(--ink)" }}>
                        {step.title}
                      </h3>
                      <p className="type-14 m-0" style={{ color: "var(--muted)" }}>
                        {step.detail}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
