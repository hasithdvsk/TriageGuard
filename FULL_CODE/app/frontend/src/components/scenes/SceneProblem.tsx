const GREY_DOTS = Array.from({ length: 24 }, (_, i) => i);

export function SceneProblem() {
  return (
    <section
      id="scene-2"
      data-scene="1"
      className="min-h-[calc(100vh-4rem)] scroll-mt-16 flex items-center py-16 border-t"
      style={{ borderColor: "var(--line)" }}
    >
      <div className="tg-container">
        <div className="tg-grid">
          <div className="col-span-12 lg:col-span-9 flex flex-col gap-6">
            <span className="type-14 font-medium uppercase tracking-wider" style={{ color: "var(--muted)" }}>
              02 · The Bottleneck
            </span>
            <h2 data-scene-heading className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              800 walk-ins a day. Two doctors. First-come, first-served.
            </h2>
            <p className="type-18 max-w-xl" style={{ color: "var(--muted)" }}>
              In a crowded outpatient queue, a patient with silent chest pain waits behind dozens of routine colds and refills.
            </p>
          </div>

          <div className="col-span-12 pt-8">
            <div className="tg-card p-8">
              <div className="flex flex-wrap items-center gap-3" aria-label="FCFS queue visualization">
                {GREY_DOTS.map((dot) => (
                  <span
                    key={dot}
                    data-problem-dot
                    className="block h-5 w-5 rounded-full border"
                    style={{
                      backgroundColor: "var(--line)",
                      borderColor: "var(--muted)",
                    }}
                    title="Routine visit"
                  />
                ))}
                <span
                  data-problem-dot
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                  style={{ backgroundColor: "var(--l1)" }}
                  title="Chest pain emergency waiting last"
                />
              </div>
              <div
                data-problem-caption
                className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t pt-4 type-14"
                style={{ borderColor: "var(--line)", color: "var(--muted)" }}
              >
                <span>Routine OPD visits (Token #1 – #24)</span>
                <span className="font-semibold" style={{ color: "var(--l1)" }}>
                  Token #25 · Acute chest pain waiting at back
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
