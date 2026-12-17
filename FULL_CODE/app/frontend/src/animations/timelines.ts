import { ANIM_CONFIG, SplitText, ScrollTrigger, gsap } from "./config";

/**
 * Reusable GSAP scene timelines.
 * All motion animates ONLY transform and opacity, honours prefers-reduced-motion
 * via gsap.matchMedia(), and exposes clean named timelines per landing scene.
 */

export function revealLines(target: HTMLElement | null, delay = 0): gsap.core.Tween | gsap.core.Timeline | null {
  if (!target) return null;
  const split = new SplitText(target, { type: "lines", mask: "lines" });
  return gsap.from(split.lines, {
    y: ANIM_CONFIG.yReveal,
    opacity: 0,
    duration: ANIM_CONFIG.durLine,
    stagger: ANIM_CONFIG.staggerLine,
    ease: ANIM_CONFIG.easeHero,
    delay,
    clearProps: "transform",
  });
}

/** Scene 1: Hero entrance on mount */
export function buildHeroTimeline(root: HTMLElement): void {
  const mm = gsap.matchMedia();
  const heading = root.querySelector<HTMLElement>("[data-hero-title]");
  const sub = root.querySelector<HTMLElement>("[data-hero-sub]");
  const cta = root.querySelector<HTMLElement>("[data-hero-cta]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) {
        gsap.from([heading, sub, cta].filter(Boolean), { opacity: 0, duration: ANIM_CONFIG.durToolFade });
        return;
      }
      const tl = gsap.timeline();
      if (heading) {
        const split = new SplitText(heading, { type: "lines", mask: "lines" });
        tl.from(split.lines, {
          y: ANIM_CONFIG.yReveal,
          opacity: 0,
          duration: ANIM_CONFIG.durLine,
          stagger: ANIM_CONFIG.staggerLine,
          ease: ANIM_CONFIG.easeHero,
        });
      }
      if (sub) {
        tl.from(sub, { y: 24, opacity: 0, duration: ANIM_CONFIG.durCard, ease: ANIM_CONFIG.easePrimary }, "-=0.45");
      }
      if (cta) {
        tl.from(cta, { y: 20, opacity: 0, duration: ANIM_CONFIG.durCard, ease: ANIM_CONFIG.easePrimary }, "-=0.4");
      }
    }
  );
}

/** Scene 2: Problem (FCFS queue with red dot stuck at the back) — pin + scrub */
export function buildProblemTimeline(root: HTMLElement): void {
  const mm = gsap.matchMedia();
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
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: root,
          start: "top top",
          end: "+=110%",
          pin: true,
          scrub: ANIM_CONFIG.durScrub,
          anticipatePin: 1,
        },
      });
      tl.from(dots, {
        y: 20,
        opacity: 0,
        stagger: { each: 0.025, from: "start" },
        ease: ANIM_CONFIG.easePrimary,
        duration: 0.6,
      });
      if (caption) {
        tl.from(caption, { y: 24, opacity: 0, duration: 0.6, ease: ANIM_CONFIG.easePrimary }, "-=0.2");
      }
    }
  );
}

/** Scene 3: Solution (Red dot jumps to the front of the queue) — pin + scrub */
export function buildSolutionTimeline(root: HTMLElement): void {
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
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: root,
          start: "top top",
          end: "+=120%",
          pin: true,
          scrub: ANIM_CONFIG.durScrub,
          anticipatePin: 1,
        },
      });
      // Red dot jumps left across the queue while grey dots shift right
      if (heroDot) {
        tl.to(heroDot, { xPercent: -900, y: -28, duration: 0.45, ease: ANIM_CONFIG.easePrimary })
          .to(heroDot, { y: 0, duration: 0.35, ease: ANIM_CONFIG.easePrimary });
      }
      if (slots.length) {
        tl.to(slots, { xPercent: 120, duration: 0.6, ease: ANIM_CONFIG.easePrimary }, 0.15);
      }
      if (captions.length) {
        tl.from(
          captions,
          { y: 28, opacity: 0, stagger: ANIM_CONFIG.staggerItem, duration: 0.55, ease: ANIM_CONFIG.easePrimary },
          0.35
        );
      }
    }
  );
}

/** Scene 4: How it works (4-step horizontal pinned sequence) */
export function buildHowItWorksTimeline(root: HTMLElement): void {
  const mm = gsap.matchMedia();
  const track = root.querySelector<HTMLElement>("[data-how-track]");
  const cards = root.querySelectorAll<HTMLElement>("[data-how-step]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      desktop: "(min-width: 768px) and (prefers-reduced-motion: no-preference)",
      mobile: "(max-width: 767px) and (prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) return;
      if (ctx.conditions?.desktop && track && cards.length) {
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: root,
            start: "top top",
            end: "+=220%",
            pin: true,
            scrub: ANIM_CONFIG.durScrub,
            anticipatePin: 1,
          },
        });
        // Slide track smoothly across 4 steps
        tl.to(track, { xPercent: -52, ease: "none", duration: 1 });
        cards.forEach((card, idx) => {
          tl.fromTo(
            card,
            { opacity: idx === 0 ? 1 : 0.45, scale: idx === 0 ? 1 : 0.96 },
            { opacity: 1, scale: 1, duration: 0.25, ease: ANIM_CONFIG.easePrimary },
            idx * 0.22
          );
        });
      } else if (cards.length) {
        gsap.from(cards, {
          y: 28,
          opacity: 0,
          stagger: ANIM_CONFIG.staggerItem,
          duration: ANIM_CONFIG.durCard,
          ease: ANIM_CONFIG.easePrimary,
          scrollTrigger: { trigger: root, start: "top 75%", once: true },
        });
      }
    }
  );
}

/** Scene 5: Safety rails (3 rule cards flip in, enter trigger once) */
export function buildSafetyRailsTimeline(root: HTMLElement): void {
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
      const tl = gsap.timeline({
        scrollTrigger: { trigger: root, start: "top 72%", once: true },
      });
      if (heading) {
        const split = new SplitText(heading, { type: "lines", mask: "lines" });
        tl.from(split.lines, {
          y: ANIM_CONFIG.yReveal,
          opacity: 0,
          duration: ANIM_CONFIG.durLine,
          stagger: ANIM_CONFIG.staggerLine,
          ease: ANIM_CONFIG.easeHero,
        });
      }
      if (cards.length) {
        tl.from(
          cards,
          {
            y: 36,
            opacity: 0,
            duration: ANIM_CONFIG.durCard,
            stagger: 0.1,
            ease: ANIM_CONFIG.easePrimary,
          },
          "-=0.4"
        );
      }
    }
  );
}

/** Scene 6: Results (count-up of real evaluation numbers) */
export function buildResultsTimeline(root: HTMLElement): void {
  const mm = gsap.matchMedia();
  const heading = root.querySelector<HTMLElement>("[data-scene-heading]");
  const counters = root.querySelectorAll<HTMLElement>("[data-count-target]");

  mm.add(
    {
      reduce: ANIM_CONFIG.reducedMotionQuery,
      full: "(prefers-reduced-motion: no-preference)",
    },
    (ctx) => {
      if (ctx.conditions?.reduce) return;
      const tl = gsap.timeline({
        scrollTrigger: { trigger: root, start: "top 72%", once: true },
      });
      if (heading) {
        const split = new SplitText(heading, { type: "lines", mask: "lines" });
        tl.from(split.lines, {
          y: ANIM_CONFIG.yReveal,
          opacity: 0,
          duration: ANIM_CONFIG.durLine,
          stagger: ANIM_CONFIG.staggerLine,
          ease: ANIM_CONFIG.easeHero,
        });
      }
      counters.forEach((el) => {
        const target = Number(el.dataset.countTarget || 0);
        const decimals = Number(el.dataset.countDecimals || 0);
        const suffix = el.dataset.countSuffix || "";
        const obj = { val: 0 };
        tl.to(
          obj,
          {
            val: target,
            duration: 0.9,
            ease: ANIM_CONFIG.easePrimary,
            onUpdate: () => {
              el.textContent = `${obj.val.toFixed(decimals)}${suffix}`;
            },
          },
          "-=0.65"
        );
      });
    }
  );
}

/** Scene 7: Responsibility + CTA (enter trigger once) */
export function buildResponsibilityTimeline(root: HTMLElement): void {
  const mm = gsap.matchMedia();
  const heading = root.querySelector<HTMLElement>("[data-scene-heading]");
  const items = root.querySelectorAll<HTMLElement>("[data-resp-item]");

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
      if (heading) {
        const split = new SplitText(heading, { type: "lines", mask: "lines" });
        tl.from(split.lines, {
          y: ANIM_CONFIG.yReveal,
          opacity: 0,
          duration: ANIM_CONFIG.durLine,
          stagger: ANIM_CONFIG.staggerLine,
          ease: ANIM_CONFIG.easeHero,
        });
      }
      if (items.length) {
        tl.from(
          items,
          { y: 24, opacity: 0, duration: ANIM_CONFIG.durCard, stagger: ANIM_CONFIG.staggerItem, ease: ANIM_CONFIG.easePrimary },
          "-=0.4"
        );
      }
    }
  );
}

export function refreshScrollAfterFonts(): void {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      ScrollTrigger.refresh();
    });
  }
}
