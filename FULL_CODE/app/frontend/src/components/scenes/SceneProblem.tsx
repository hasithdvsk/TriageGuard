const GREY_DOTS = Array.from({ length: 24 }, (_, i) => i);

export function SceneProblem() {
  return (
    <section
      id="scene-2"
      data-scene="1"
      className="relative min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-20 border-t overflow-hidden"
      style={{ borderColor: "var(--line)" }}
    >
      {/* Sweeping multi-strand architectural ECG/flow contour lines */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 460"
        className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 w-full opacity-25"
        fill="none"
      >
        <path
          data-wave-path
          d="M-60 360 C 260 360, 420 80, 740 120 C 1060 160, 1180 340, 1500 220"
          stroke="rgba(217, 165, 58, 0.5)"
          strokeWidth="1.2"
        />
        <path
          data-wave-path
          d="M-60 385 C 280 375, 440 110, 760 145 C 1080 180, 1200 355, 1500 245"
          stroke="rgba(125, 139, 94, 0.45)"
          strokeWidth="1"
          strokeDasharray="6 6"
        />
        <path
          data-wave-path
          d="M-60 410 C 300 390, 460 140, 780 170 C 1100 200, 1220 370, 1500 270"
          stroke="rgba(217, 165, 58, 0.25)"
          strokeWidth="1"
        />
      </svg>

      <div className="tg-container relative z-10">
        <div className="tg-grid gap-y-10">
          <div className="col-span-12 lg:col-span-8 flex flex-col gap-5">
            <span className="text-xs font-mono uppercase tracking-widest" style={{ color: "var(--accent)" }}>
              02 · The Outpatient Bottleneck
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              800 walk-ins a day. Two doctors. First-come, first-served fails silent emergencies.
            </h2>
            <p className="type-18 max-w-2xl m-0" style={{ color: "var(--muted)" }}>
              Under paper token counters, a diabetic patient reporting “gas and sweating” waits behind two dozen routine refills and mild colds.
            </p>
          </div>

          {/* Two-Lane Wait Time Comparison */}
          <div
            data-clip-reveal
            className="col-span-12 grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2 border-t"
            style={{ borderColor: "var(--line)" }}
          >
            <div className="lg:col-span-8 pt-6 flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-3" aria-label="FCFS queue visualization">
                {GREY_DOTS.map((dot) => (
                  <span
                    key={dot}
                    data-problem-dot
                    className="block h-4 w-4 rounded-full border"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--muted)",
                    }}
                    title="Routine visit"
                  />
                ))}
                <span
                  data-problem-dot
                  className="inline-flex h-5 w-5 rounded-full"
                  style={{ backgroundColor: "var(--l1)", boxShadow: "0 0 12px rgba(244, 107, 104, 0.65)" }}
                  title="Chest pain emergency waiting last"
                />
              </div>

              <div
                data-problem-caption
                className="flex flex-wrap items-center justify-between gap-4 border-t pt-4 text-xs font-mono"
                style={{ borderColor: "var(--line)", color: "var(--muted)" }}
              >
                <span>Routine OPD tokens (#1 – #24 · Colds, refills, mild fever)</span>
                <span className="font-semibold" style={{ color: "#F46B68" }}>
                  Token #25 · Silent chest pain stuck at rear
                </span>
              </div>
            </div>

            <div className="lg:col-span-4 pt-6 lg:border-l lg:pl-8 flex flex-col justify-between gap-4" style={{ borderColor: "var(--line)" }}>
              <div className="space-y-1">
                <div className="text-xs uppercase tracking-wider" style={{ color: "var(--muted)" }}>
                  Simulated 2-Doctor OPD Delay
                </div>
                <div className="flex items-baseline gap-3">
                  <span className="type-32 font-heading" style={{ color: "#F46B68" }}>35.0 min</span>
                  <span className="text-xs" style={{ color: "var(--muted)" }}>FCFS average</span>
                </div>
                <div className="flex items-baseline gap-3">
                  <span className="type-32 font-heading" style={{ color: "#A5B881" }}>0.34 min</span>
                  <span className="text-xs" style={{ color: "var(--muted)" }}>TriageGuard priority</span>
                </div>
              </div>
              <p className="text-xs m-0" style={{ color: "var(--muted)" }}>
                Re-simulated across 7 days of real clinic consultation durations in <span className="font-mono">arrival_log.csv</span>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
