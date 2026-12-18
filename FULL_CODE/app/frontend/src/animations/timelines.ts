import { ANIM_CONFIG, SplitText, gsap } from "./config";

/**
 * Reusable GSAP timelines for Landing scenes and all OPD dashboards (/triage, /queue, /metrics).
 * Animates only transform, opacity, and SVG strokeDashoffset; honours prefers-reduced-motion.
 */

const PIN_TOP_OFFSET = "top 64px";

function animateSplitHeading(tl: gsap.core.Timeline, heading: HTMLElement | null, position?: gsap.Position): void {
  if (!heading) return;
  const split = new SplitText(heading, { type: "lines", mask: "lines" });
  tl.from(
    split.lines,
    {
      y: ANIM_CONFIG.yReveal,
      opacity: 0,
      duration: ANIM_CONFIG.durLine,
      stagger: ANIM_CONFIG.staggerLine,
      ease: ANIM_CONFIG.easeHero,
      clearProps: "transform",
    },
    position,
  );
}

function animateWavePaths(root: HTMLElement): void {
  const paths = root.querySelectorAll<SVGGeometryElement>("[data-wave-path]");
  paths.forEach((p, idx) => {
    if (typeof p.getTotalLength !== "function") return;
    const len = p.getTotalLength();
    gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
    gsap.to(p, {
      strokeDashoffset: 0,
      ease: "none",
      scrollTrigger: {
        trigger: root,
        start: "top 85%",
        end: "bottom 45%",
        scrub: 0.7 + idx * 0.1,
      },
    });
  });
}

function animateClipReveals(root: HTMLElement): void {
  const els = root.querySelectorAll<HTMLElement>("[data-clip-reveal]");
  els.forEach((el) => {
    gsap.fromTo(
      el,
      { clipPath: "inset(6% 0% 6% 0% round 16px)", opacity: 0, scale: 0.985 },
      {
        clipPath: "inset(0% 0% 0% 0% round 16px)",
        opacity: 1,
        scale: 1,
        duration: 0.65,
        ease: ANIM_CONFIG.easeHero,
        clearProps: "clipPath,transform,opacity",
        scrollTrigger: { trigger: el, start: "top 82%", once: true },
      },
    );
  });
}

function animateHairlines(tl: gsap.core.Timeline, root: HTMLElement, position: gsap.Position = "-=0.25"): void {
  const lines = root.querySelectorAll<HTMLElement>("[data-hairline]");
  if (!lines.length) return;
  tl.from(
    lines,
    {
      scaleX: 0,
      transformOrigin: "left center",
      duration: 0.45,
      stagger: 0.05,
      ease: ANIM_CONFIG.easePrimary,
      clearProps: "transform",
    },
    position,
  );
}

/** Scene 1: Spacious Hero entrance (eyebrow + title + brief description + scroll cue) */
export function buildHeroTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const eyebrow = root.querySelector<HTMLElement>("[data-hero-eyebrow]");
  const heading = root.querySelector<HTMLElement>("[data-hero-title]");
  const sub = root.querySelector<HTMLElement>("[data-hero-sub]");
  const scrollCue = root.querySelector<HTMLElement>("[data-hero-scroll]");
  const beam = root.querySelector<HTMLElement>("[data-hero-beam]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) {
        gsap.from([eyebrow, heading, sub, scrollCue].filter(Boolean), {
          opacity: 0,
          duration: ANIM_CONFIG.durToolFade,
        });
        return;
      }
      const tl = gsap.timeline();
      if (beam) {
        tl.from(beam, { opacity: 0, scaleY: 0.75, duration: 0.6, ease: ANIM_CONFIG.easeHero }, 0);
      }
      if (eyebrow) {
        tl.from(
          eyebrow,
          { y: 14, opacity: 0, duration: 0.4, ease: ANIM_CONFIG.easePrimary, clearProps: "transform,opacity" },
          0.02,
        );
      }
      animateSplitHeading(tl, heading, 0.08);
      if (sub) {
        tl.from(
          sub,
          { y: 22, opacity: 0, duration: 0.48, ease: ANIM_CONFIG.easePrimary, clearProps: "transform,opacity" },
          "-=0.25",
        );
      }
      if (scrollCue) {
        tl.from(
          scrollCue,
          { y: 10, opacity: 0, duration: 0.4, ease: ANIM_CONFIG.easePrimary, clearProps: "transform,opacity" },
          "-=0.15",
        );
        gsap.to(scrollCue, {
          y: 5,
          duration: 1.8,
          yoyo: true,
          repeat: -1,
          ease: "sine.inOut",
        });
      }
    },
  );
  return mm;
}

/** Scene 1B: Dedicated Showcase page (CTAs + trust strip + Live Decision Preview + 4-card glass dock) */
export function buildShowcaseTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const heading = root.querySelector<HTMLElement>("[data-scene-heading]");
  const cta = root.querySelector<HTMLElement>("[data-showcase-cta]");
  const trust = root.querySelector<HTMLElement>("[data-showcase-trust]");
  const frames = root.querySelectorAll<HTMLElement>("[data-showcase-frame]");
  const dockCards = root.querySelectorAll<HTMLElement>("[data-showcase-dock]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) {
        gsap.from([heading, cta, trust, ...Array.from(frames), ...Array.from(dockCards)].filter(Boolean), {
          opacity: 0,
          duration: ANIM_CONFIG.durToolFade,
          scrollTrigger: { trigger: root, start: "top 80%", once: true },
        });
        return;
      }
      animateClipReveals(root);
      const tl = gsap.timeline({
        scrollTrigger: { trigger: root, start: "top 72%", once: true },
      });
      animateSplitHeading(tl, heading);
      if (cta) {
        tl.from(
          cta,
          { y: 18, opacity: 0, duration: ANIM_CONFIG.durCard, ease: ANIM_CONFIG.easePrimary, clearProps: "transform,opacity" },
          "-=0.32",
        );
      }
      if (trust) {
        tl.from(
          trust,
          { y: 14, opacity: 0, duration: 0.35, ease: ANIM_CONFIG.easePrimary, clearProps: "transform,opacity" },
          "-=0.22",
        );
      }
      if (frames.length) {
        tl.from(
          frames,
          {
            x: 24,
            y: 16,
            opacity: 0,
            scale: 0.96,
            duration: 0.48,
            stagger: 0.06,
            ease: ANIM_CONFIG.easeHero,
            clearProps: "transform,opacity",
          },
          0.1,
        );
        gsap.to(frames, {
          y: -6,
          duration: 3.2,
          stagger: { each: 0.25, yoyo: true, repeat: -1 },
          ease: "sine.inOut",
        });
      }
      if (dockCards.length) {
        tl.from(
          dockCards,
          {
            y: 28,
            opacity: 0,
            duration: 0.44,
            stagger: 0.07,
            ease: ANIM_CONFIG.easeHero,
            clearProps: "transform,opacity",
          },
          "-=0.3",
        );
      }
    },
  );
  return mm;
}

/** Scene 2: Problem (FCFS queue with Crimson dot stuck at Token #25) */
export function buildProblemTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const heading = root.querySelector<HTMLElement>("[data-scene-heading]");
  const dots = root.querySelectorAll<HTMLElement>("[data-problem-dot]");
  const caption = root.querySelector<HTMLElement>("[data-problem-caption]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) {
        gsap.set(dots, { opacity: 1 });
        return;
      }
      animateWavePaths(root);
      animateClipReveals(root);
      const tl = gsap.timeline({
        scrollTrigger: { trigger: root, start: "top 72%", once: true },
      });
      animateSplitHeading(tl, heading);
      if (dots.length) {
        tl.from(
          dots,
          {
            y: 16,
            opacity: 0,
            stagger: { each: 0.02, from: "start" },
            ease: ANIM_CONFIG.easePrimary,
            duration: 0.45,
            clearProps: "transform,opacity",
          },
          "-=0.35"
        );
        const redDot = dots[dots.length - 1];
        if (redDot) {
          tl.to(redDot, { scale: 1.25, duration: 0.3, yoyo: true, repeat: 2, ease: "power2.inOut" });
        }
      }
      if (caption) {
        tl.from(
          caption,
          { y: 16, opacity: 0, duration: 0.5, ease: ANIM_CONFIG.easePrimary, clearProps: "transform,opacity" },
          "-=0.35"
        );
      }
    }
  );
  return mm;
}

/** Scene 3: Solution (Crimson dot arcs cleanly to the front slot) */
export function buildSolutionTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const heroDot = root.querySelector<HTMLElement>("[data-solution-red]");
  const slots = root.querySelectorAll<HTMLElement>("[data-solution-grey]");
  const captions = root.querySelectorAll<HTMLElement>("[data-solution-caption]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) {
        gsap.set([heroDot, ...Array.from(slots), ...Array.from(captions)], { opacity: 1 });
        return;
      }

      animateWavePaths(root);
      animateClipReveals(root);

      if (captions.length) {
        gsap.from(captions, {
          y: 24,
          opacity: 0,
          stagger: ANIM_CONFIG.staggerItem,
          duration: ANIM_CONFIG.durCard,
          ease: ANIM_CONFIG.easePrimary,
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: root, start: "top 75%", once: true },
        });
      }

      const getRedJumpX = () => {
        if (!heroDot || !slots.length) return -320;
        return slots[0].offsetLeft - heroDot.offsetLeft;
      };

      const getGreyShiftX = () => {
        if (!heroDot || slots.length < 2) return 40;
        const gap = slots[1].offsetLeft - (slots[0].offsetLeft + slots[0].offsetWidth);
        return heroDot.offsetWidth + gap;
      };

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: root,
          start: PIN_TOP_OFFSET,
          end: "+=70%",
          pin: true,
          scrub: 0.6,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      });

      if (heroDot) {
        tl.to(heroDot, { x: getRedJumpX, ease: "power2.inOut", duration: 0.85 }, 0)
          .to(heroDot, { y: -28, ease: "power2.out", duration: 0.42 }, 0)
          .to(heroDot, { y: 0, ease: "power2.in", duration: 0.43 }, 0.42);
      }
      if (slots.length) {
        tl.to(slots, { x: getGreyShiftX, duration: 0.75, ease: "power2.inOut" }, 0.08);
      }
    }
  );
  return mm;
}

/** Scene 4: How it works (4-step horizontal pinned sequence) */
export function buildHowItWorksTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const viewport = root.querySelector<HTMLElement>("[data-how-viewport]");
  const track = root.querySelector<HTMLElement>("[data-how-track]");
  const cards = root.querySelectorAll<HTMLElement>("[data-how-step]");
  const progress = root.querySelector<HTMLElement>("[data-how-progress]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      desktop: "(min-width: 768px) and (prefers-reduced-motion: no-preference)",
      mobile: "(max-width: 767px) and (prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) return;
      if (ctx.conditions?.desktop && viewport && track && cards.length) {
        const getScrollDistance = () => Math.max(0, track.scrollWidth - viewport.clientWidth);

        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: root,
            start: PIN_TOP_OFFSET,
            end: () => `+=${Math.max(420, getScrollDistance())}`,
            pin: true,
            scrub: 0.6,
            anticipatePin: 1,
            invalidateOnRefresh: true,
          },
        });
        tl.to(track, { x: () => -getScrollDistance(), ease: "none" }, 0);
        if (progress) {
          tl.to(progress, { scaleX: 1, ease: "none" }, 0);
        }
      } else if (cards.length) {
        gsap.from(cards, {
          y: 24,
          opacity: 0,
          stagger: ANIM_CONFIG.staggerItem,
          duration: ANIM_CONFIG.durCard,
          ease: ANIM_CONFIG.easePrimary,
          clearProps: "transform,opacity",
          scrollTrigger: { trigger: root, start: "top 75%", once: true },
        });
      }
    }
  );
  return mm;
}

/** Scene 5: Safety rails (3 rule cards + clip-revealed API panel + hairlines) */
export function buildSafetyRailsTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const heading = root.querySelector<HTMLElement>("[data-scene-heading]");
  const cards = root.querySelectorAll<HTMLElement>("[data-rail-card]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) {
        gsap.from([heading, ...Array.from(cards)].filter(Boolean), {
          opacity: 0,
          duration: ANIM_CONFIG.durToolFade,
          scrollTrigger: { trigger: root, start: "top 80%", once: true },
        });
        return;
      }
      animateClipReveals(root);
      const tl = gsap.timeline({
        scrollTrigger: { trigger: root, start: "top 72%", once: true },
      });
      animateSplitHeading(tl, heading);
      if (cards.length) {
        tl.from(
          cards,
          {
            y: 28,
            opacity: 0,
            duration: ANIM_CONFIG.durCard,
            stagger: 0.1,
            ease: ANIM_CONFIG.easePrimary,
            clearProps: "transform,opacity",
          },
          "-=0.4"
        );
      }
      animateHairlines(tl, root, "-=0.3");
    }
  );
  return mm;
}

/** Scene 6: Results (stagger cards + count-up of real evaluation numbers) */
export function buildResultsTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const heading = root.querySelector<HTMLElement>("[data-scene-heading]");
  const cards = root.querySelectorAll<HTMLElement>("[data-result-card]");
  const counters = root.querySelectorAll<HTMLElement>("[data-count-target]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) return;
      animateClipReveals(root);
      const tl = gsap.timeline({
        scrollTrigger: { trigger: root, start: "top 72%", once: true },
      });
      animateSplitHeading(tl, heading);
      if (cards.length) {
        tl.from(
          cards,
          {
            y: 24,
            opacity: 0,
            stagger: 0.06,
            duration: 0.55,
            ease: ANIM_CONFIG.easePrimary,
            clearProps: "transform,opacity",
          },
          "-=0.45"
        );
      }
      counters.forEach((el) => {
        const obj = { progress: 0 };
        tl.to(
          obj,
          {
            progress: 1,
            duration: 0.85,
            ease: ANIM_CONFIG.easePrimary,
            onUpdate: () => {
              const target = Number(el.dataset.countTarget || 0);
              const decimals = Number(el.dataset.countDecimals || 0);
              const suffix = el.dataset.countSuffix || "";
              el.textContent = `${(obj.progress * target).toFixed(decimals)}${suffix}`;
            },
          },
          "-=0.7"
        );
      });
    }
  );
  return mm;
}

/** Scene 7: Responsibility + CTA + Directory hairlines */
export function buildResponsibilityTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const heading = root.querySelector<HTMLElement>("[data-scene-heading]");
  const items = root.querySelectorAll<HTMLElement>("[data-resp-item]");
  const rows = root.querySelectorAll<HTMLElement>("[data-resp-row]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) return;
      const tl = gsap.timeline({
        scrollTrigger: { trigger: root, start: "top 75%", once: true },
      });
      animateSplitHeading(tl, heading);
      if (items.length) {
        tl.from(
          items,
          {
            y: 20,
            opacity: 0,
            duration: ANIM_CONFIG.durCard,
            stagger: ANIM_CONFIG.staggerItem,
            ease: ANIM_CONFIG.easePrimary,
            clearProps: "transform,opacity",
          },
          "-=0.4"
        );
      }
      if (rows.length) {
        tl.from(
          rows,
          {
            y: 14,
            opacity: 0,
            duration: 0.34,
            stagger: 0.05,
            ease: ANIM_CONFIG.easePrimary,
            clearProps: "transform,opacity",
          },
          "-=0.3",
        );
      }
      animateHairlines(tl, root, "-=0.35");
    }
  );
  return mm;
}

/** Dashboard entrance stagger for /triage, /queue, /metrics headers, cards, bars & charts */
export function buildDashboardTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const header = root.querySelector<HTMLElement>("[data-dash-header]");
  const cards = root.querySelectorAll<HTMLElement>("[data-dash-card]");
  const bars = root.querySelectorAll<HTMLElement>("[data-dash-bar]");
  const svgLine = root.querySelector<SVGPolylineElement>("[data-dash-svg-line]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) return;
      const tl = gsap.timeline();
      if (header) {
        tl.from(header, {
          y: 12,
          opacity: 0,
          duration: 0.22,
          ease: ANIM_CONFIG.easePrimary,
          clearProps: "transform,opacity",
        });
      }
      if (cards.length) {
        tl.from(
          cards,
          {
            y: 14,
            opacity: 0,
            scale: 0.99,
            duration: 0.26,
            stagger: 0.025,
            ease: ANIM_CONFIG.easePrimary,
            clearProps: "transform,opacity",
          },
          "-=0.16"
        );
      }
      if (bars.length) {
        tl.from(
          bars,
          {
            scaleX: 0,
            transformOrigin: "left center",
            duration: 0.36,
            stagger: 0.06,
            ease: ANIM_CONFIG.easeHero,
            clearProps: "transform",
          },
          "-=0.2"
        );
      }
      if (svgLine && typeof svgLine.getTotalLength === "function") {
        const len = svgLine.getTotalLength();
        gsap.set(svgLine, { strokeDasharray: len, strokeDashoffset: len });
        tl.to(
          svgLine,
          { strokeDashoffset: 0, duration: 0.42, ease: ANIM_CONFIG.easePrimary, clearProps: "strokeDasharray,strokeDashoffset" },
          "-=0.28"
        );
      }
    }
  );
  return mm;
}

/** Smooth result card reveal when triage assessment finishes */
export function animateRevealElement(el: HTMLElement | null): gsap.MatchMedia | null {
  if (!el) return null;
  const mm = gsap.matchMedia();
  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) {
        gsap.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.15, clearProps: "opacity" });
        return;
      }
      gsap.fromTo(
        el,
        { opacity: 0, y: 10, scale: 0.99 },
        { opacity: 1, y: 0, scale: 1, duration: 0.2, ease: ANIM_CONFIG.easePrimary, clearProps: "transform,opacity" }
      );
    }
  );
  return mm;
}
