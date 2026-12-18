import { useCallback, useEffect, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";
import { api, type MetricsPayload } from "../api/client";
import { ANIM_CONFIG, ScrollTrigger, gsap } from "../animations/config";
import {
  buildHeroTimeline,
  buildHowItWorksTimeline,
  buildProblemTimeline,
  buildResponsibilityTimeline,
  buildResultsTimeline,
  buildSafetyRailsTimeline,
  buildShowcaseTimeline,
  buildSolutionTimeline,
} from "../animations/timelines";
import { LandingPreloader } from "../components/LandingPreloader";
import { SideProgress } from "../components/SideProgress";
import { SceneHero } from "../components/scenes/SceneHero";
import { SceneShowcase } from "../components/scenes/SceneShowcase";
import { SceneProblem } from "../components/scenes/SceneProblem";
import { SceneSolution } from "../components/scenes/SceneSolution";
import { SceneHowItWorks } from "../components/scenes/SceneHowItWorks";
import { SceneSafetyRails } from "../components/scenes/SceneSafetyRails";
import { SceneResults } from "../components/scenes/SceneResults";
import { SceneResponsibility } from "../components/scenes/SceneResponsibility";

const SCENES = [
  { id: "scene-1", label: "Hero", dark: false },
  { id: "scene-overview", label: "Preview", dark: false },
  { id: "scene-2", label: "Problem", dark: false },
  { id: "scene-3", label: "Solution", dark: false },
  { id: "scene-4", label: "How it works", dark: false },
  { id: "scene-5", label: "Safety rails", dark: true },
  { id: "scene-6", label: "Results", dark: false },
  { id: "scene-7", label: "Responsibility", dark: true },
];

export function LandingPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const activeIndexRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [metrics, setMetrics] = useState<MetricsPayload | null>(null);
  const [preloaderDone, setPreloaderDone] = useState(false);

  const handlePreloaderComplete = useCallback(() => {
    setPreloaderDone(true);
  }, []);

  useEffect(() => {
    api.metrics().then(setMetrics).catch(() => {});
  }, []);

  // Sync Lenis smooth scroll with GSAP ticker on "/" only
  useEffect(() => {
    const reduced = window.matchMedia(ANIM_CONFIG.reducedMotionQuery).matches;
    if (reduced) return;

    const lenis = new Lenis({ duration: 0.6, smoothWheel: true });
    lenisRef.current = lenis;
    lenis.on("scroll", ScrollTrigger.update);

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const jumpToScene = (idx: number) => {
    const target = document.getElementById(SCENES[idx].id);
    if (!target) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -64 });
    } else {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Track active scene for SideProgress + keyboard navigation without recreating observer on scroll
  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]"));
    if (!sections.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = sections.indexOf(entry.target as HTMLElement);
            if (idx >= 0) {
              activeIndexRef.current = idx;
              setActiveIndex(idx);
            }
          }
        });
      },
      { rootMargin: "-64px 0px -35% 0px", threshold: 0.2 }
    );
    sections.forEach((s) => observer.observe(s));

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        jumpToScene(Math.min(SCENES.length - 1, activeIndexRef.current + 1));
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        jumpToScene(Math.max(0, activeIndexRef.current - 1));
      } else if (/^[1-8]$/.test(e.key)) {
        jumpToScene(Number(e.key) - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // Build scroll timelines once after fonts are ready; trigger hero reveal after preloader clears
  useGSAP(
    () => {
      const root = containerRef.current;
      if (!root) return;

      let cancelled = false;
      const mms: gsap.MatchMedia[] = [];

      const init = () => {
        if (cancelled) return;
        const sOverview = root.querySelector<HTMLElement>("#scene-overview");
        const s2 = root.querySelector<HTMLElement>("#scene-2");
        const s3 = root.querySelector<HTMLElement>("#scene-3");
        const s4 = root.querySelector<HTMLElement>("#scene-4");
        const s5 = root.querySelector<HTMLElement>("#scene-5");
        const s6 = root.querySelector<HTMLElement>("#scene-6");
        const s7 = root.querySelector<HTMLElement>("#scene-7");

        if (sOverview) mms.push(buildShowcaseTimeline(sOverview));
        if (s2) mms.push(buildProblemTimeline(s2));
        if (s3) mms.push(buildSolutionTimeline(s3));
        if (s4) mms.push(buildHowItWorksTimeline(s4));
        if (s5) mms.push(buildSafetyRailsTimeline(s5));
        if (s6) mms.push(buildResultsTimeline(s6));
        if (s7) mms.push(buildResponsibilityTimeline(s7));

        ScrollTrigger.refresh();
      };

      init();

      if (document.fonts?.ready) {
        document.fonts.ready.then(() => {
          if (!cancelled) ScrollTrigger.refresh();
        });
      }

      return () => {
        cancelled = true;
        mms.forEach((mm) => mm.revert());
      };
    },
    { scope: containerRef, dependencies: [] }
  );

  useGSAP(
    () => {
      if (!preloaderDone) return;
      const s1 = containerRef.current?.querySelector<HTMLElement>("#scene-1");
      if (!s1) return;
      const mm = buildHeroTimeline(s1);
      return () => mm.revert();
    },
    { scope: containerRef, dependencies: [preloaderDone] }
  );

  // Refresh ScrollTrigger measurements cleanly once live metrics populate Scene 6
  useEffect(() => {
    if (metrics) {
      ScrollTrigger.refresh();
    }
  }, [metrics]);

  return (
    <div ref={containerRef}>
      <LandingPreloader onComplete={handlePreloaderComplete} />
      <SideProgress
        scenes={SCENES}
        activeIndex={activeIndex}
        isDarkScene={SCENES[activeIndex]?.dark ?? false}
        onSelect={jumpToScene}
      />
      <SceneHero />
      <SceneShowcase />
      <SceneProblem />
      <SceneSolution />
      <SceneHowItWorks />
      <SceneSafetyRails />
      <SceneResults metrics={metrics} />
      <SceneResponsibility />
    </div>
  );
}
