import { useEffect, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";
import { api, type MetricsPayload } from "../api/client";
import { ANIM_CONFIG, ScrollTrigger } from "../animations/config";
import {
  buildHeroTimeline,
  buildHowItWorksTimeline,
  buildProblemTimeline,
  buildResponsibilityTimeline,
  buildResultsTimeline,
  buildSafetyRailsTimeline,
  buildSolutionTimeline,
  refreshScrollAfterFonts,
} from "../animations/timelines";
import { SideProgress } from "../components/SideProgress";
import { SceneHero } from "../components/scenes/SceneHero";
import { SceneProblem } from "../components/scenes/SceneProblem";
import { SceneSolution } from "../components/scenes/SceneSolution";
import { SceneHowItWorks } from "../components/scenes/SceneHowItWorks";
import { SceneSafetyRails } from "../components/scenes/SceneSafetyRails";
import { SceneResults } from "../components/scenes/SceneResults";
import { SceneResponsibility } from "../components/scenes/SceneResponsibility";

const SCENES = [
  { id: "scene-1", label: "Hero", dark: false },
  { id: "scene-2", label: "Problem", dark: false },
  { id: "scene-3", label: "Solution", dark: false },
  { id: "scene-4", label: "How it works", dark: false },
  { id: "scene-5", label: "Safety rails", dark: true },
  { id: "scene-6", label: "Results", dark: false },
  { id: "scene-7", label: "Responsibility", dark: true },
];

export function LandingPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [metrics, setMetrics] = useState<MetricsPayload | null>(null);

  useEffect(() => {
    api.metrics().then(setMetrics).catch(() => {});
  }, []);

  // Optional Lenis smooth scroll on "/" only, disabled when reduced motion is requested
  useEffect(() => {
    const reduced = window.matchMedia(ANIM_CONFIG.reducedMotionQuery).matches;
    if (reduced) return;

    const lenis = new Lenis({ duration: 1.05, smoothWheel: true });
    lenis.on("scroll", ScrollTrigger.update);
    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  // Track active scene for SideProgress + keyboard navigation
  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]"));
    if (!sections.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number((entry.target as HTMLElement).dataset.scene ?? 0);
            setActiveIndex(idx);
          }
        });
      },
      { threshold: 0.45 }
    );
    sections.forEach((s) => observer.observe(s));

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        const next = Math.min(SCENES.length - 1, activeIndex + 1);
        document.getElementById(SCENES[next].id)?.scrollIntoView({ behavior: "smooth" });
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        const prev = Math.max(0, activeIndex - 1);
        document.getElementById(SCENES[prev].id)?.scrollIntoView({ behavior: "smooth" });
      } else if (/^[1-7]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        document.getElementById(SCENES[idx].id)?.scrollIntoView({ behavior: "smooth" });
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeIndex]);

  useGSAP(
    () => {
      const root = containerRef.current;
      if (!root) return;
      const s1 = root.querySelector<HTMLElement>("#scene-1");
      const s2 = root.querySelector<HTMLElement>("#scene-2");
      const s3 = root.querySelector<HTMLElement>("#scene-3");
      const s4 = root.querySelector<HTMLElement>("#scene-4");
      const s5 = root.querySelector<HTMLElement>("#scene-5");
      const s6 = root.querySelector<HTMLElement>("#scene-6");
      const s7 = root.querySelector<HTMLElement>("#scene-7");

      if (s1) buildHeroTimeline(s1);
      if (s2) buildProblemTimeline(s2);
      if (s3) buildSolutionTimeline(s3);
      if (s4) buildHowItWorksTimeline(s4);
      if (s5) buildSafetyRailsTimeline(s5);
      if (s6) buildResultsTimeline(s6);
      if (s7) buildResponsibilityTimeline(s7);

      refreshScrollAfterFonts();
    },
    { scope: containerRef, dependencies: [metrics !== null] }
  );

  const jumpToScene = (idx: number) => {
    document.getElementById(SCENES[idx].id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div ref={containerRef}>
      <SideProgress
        scenes={SCENES}
        activeIndex={activeIndex}
        isDarkScene={SCENES[activeIndex]?.dark ?? false}
        onSelect={jumpToScene}
      />
      <SceneHero />
      <SceneProblem />
      <SceneSolution />
      <SceneHowItWorks />
      <SceneSafetyRails />
      <SceneResults metrics={metrics} />
      <SceneResponsibility />
    </div>
  );
}
