import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import { buildDashboardTimeline } from "../animations/timelines";
import { ConcurrentIntakeSector } from "../components/ConcurrentIntakeSector";

export function SimultaneousPage() {
  const pageRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (!pageRef.current) return;
      buildDashboardTimeline(pageRef.current);
    },
    { scope: pageRef }
  );

  return (
    <main ref={pageRef} className="pb-12">
      <div className="flex flex-col gap-6">
        <header
          data-dash-header
          className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b"
          style={{ borderColor: "var(--line)" }}
        >
          <div>
            <h1 className="type-40 font-heading" style={{ color: "var(--ink)" }}>
              Simultaneous Arrivals Desk
            </h1>
            <p className="type-14 m-0 mt-1" style={{ color: "var(--muted)" }}>
              Parallel intake and clinical tie-breaking when 2–5 patients arrive at the exact same time.
            </p>
          </div>
        </header>

        <div className="grid grid-cols-12 gap-6">
          <ConcurrentIntakeSector />
        </div>
      </div>
    </main>
  );
}
