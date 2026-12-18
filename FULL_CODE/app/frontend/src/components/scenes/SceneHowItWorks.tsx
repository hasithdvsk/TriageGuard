import { Droplets, Languages, Layers, Scale } from "lucide-react";

const STEPS = [
  {
    num: "01",
    title: "Vitals Sanitization",
    icon: Droplets,
    stat: "0/0 · °F · Swapped BP",
    detail: "Automatically detects implausible readings, converts Fahrenheit to Celsius, and swaps inverted systolic/diastolic pairs with explicit nurse alerts.",
  },
  {
    num: "02",
    title: "Multilingual & Voice NLP",
    icon: Languages,
    stat: "11 Indian Languages",
    detail: "Devanagari transliteration, clinical shorthand expansion, negation scoping, and voice-assisted intake parsed via Whisper/Groq/NIM or offline regex.",
  },
  {
    num: "03",
    title: "5-Fold Stacked Ensemble",
    icon: Layers,
    stat: "TF-IDF + SVD(64) + HGB",
    detail: "Combines tuned per-code linear red-flag models with HistGradientBoosting and IsotonicRegression calibration trained on 21,455 clinical visits.",
  },
  {
    num: "04",
    title: "Asymmetric Cost & Surge",
    icon: Scale,
    stat: "20× Missed Penalty · ABSTAIN",
    detail: "Selects optimal urgency minimizing expected clinical harm, routes uncertain visits to ABSTAIN, and resolves multi-patient simultaneous waves.",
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
          <div className="col-span-12 lg:col-span-9 flex flex-col gap-4 pb-6">
            <span className="text-xs font-mono uppercase tracking-widest" style={{ color: "var(--accent)" }}>
              04 · Hybrid Clinical Architecture
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Four deterministic and ML stages under 200 ms.
            </h2>
            <div className="h-[2px] w-full max-w-md rounded-full overflow-hidden mt-2" style={{ backgroundColor: "var(--line)" }}>
              <div
                data-how-progress
                className="h-full w-full origin-left rounded-full"
                style={{ backgroundColor: "var(--accent)", transform: "scaleX(0.25)" }}
              />
            </div>
          </div>

          <div data-how-viewport className="col-span-12 overflow-hidden">
            <div data-how-track className="grid grid-cols-1 md:flex md:w-max gap-6">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <article
                    key={step.num}
                    data-how-step
                    className="tg-card tg-brass-frame p-8 md:w-[380px] md:shrink-0 flex flex-col justify-between gap-8"
                  >
                    <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: "var(--line)" }}>
                      <span className="text-xs font-mono font-semibold" style={{ color: "var(--accent)" }}>
                        STAGE {step.num}
                      </span>
                      <Icon size={18} strokeWidth={1.75} style={{ color: "var(--ink)" }} aria-hidden="true" />
                    </div>
                    <div className="flex flex-col gap-3">
                      <span className="text-xs font-mono" style={{ color: "var(--olive)" }}>
                        {step.stat}
                      </span>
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
