import { ArrowDown } from "lucide-react";

export function SceneHero() {
  return (
    <section
      id="scene-1"
      data-scene="0"
      className="relative min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center py-24 px-6 overflow-hidden"
    >
      {/* Dramatic Crimson + Brass ambient beam */}
      <div
        data-hero-beam
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 h-[135%] w-72 -rotate-12 opacity-35 blur-3xl"
        style={{
          background:
            "linear-gradient(180deg, rgba(163, 28, 27, 0.72) 0%, rgba(217, 165, 58, 0.22) 55%, transparent 100%)",
        }}
      />

      <div className="tg-container relative z-10 flex flex-col items-center text-center gap-7 max-w-3xl mx-auto">
        <span
          data-hero-eyebrow
          className="text-xs font-mono uppercase tracking-[0.22em]"
          style={{ color: "var(--accent)" }}
        >
          Safety-First Clinical Triage Engine
        </span>

        <h1
          data-hero-title
          className="font-heading font-bold tracking-tight"
          style={{
            fontSize: "clamp(3.25rem, 7.5vw, 5.75rem)",
            lineHeight: 1.04,
            color: "var(--ink)",
          }}
        >
          Triage<span style={{ color: "var(--crimson)" }}>Guard</span>
        </h1>

        <p
          data-hero-sub
          className="type-24 max-w-2xl font-normal m-0 leading-relaxed"
          style={{ color: "var(--muted)" }}
        >
          Multilingual OPD decision support that promotes silent emergencies ahead of routine queues in under 200 ms.
        </p>
      </div>

      <a
        href="#scene-overview"
        data-hero-scroll
        className="absolute bottom-10 left-1/2 -translate-x-1/2 inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest no-underline opacity-75 hover:opacity-100 transition-opacity"
        style={{ color: "var(--muted)" }}
      >
        <span>Scroll to explore</span>
        <ArrowDown size={14} aria-hidden="true" />
      </a>
    </section>
  );
}
