import { ANIM_CONFIG, SplitText, ScrollTrigger, gsap } from "./config";

/**
 * Reusable GSAP scene timelines.
 * All motion animates ONLY transform and opacity, honours prefers-reduced-motion
 * via gsap.matchMedia(), and aligns pins below the 64px sticky TopNav.
 */

const PIN_TOP_OFFSET = "top 64px";

/** Scene 1: Hero entrance on mount */
export function buildHeroTimeline(root: HTMLElement): gsap.MatchMedia {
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
          clearProps: "transform",
        });
      }
      if (sub) {
        tl.from(
          sub,
          { y: 20, opacity: 0, duration: ANIM_CONFIG.durCard, ease: ANIM_CONFIG.easePrimary, clearProps: "transform,opacity" },
          "-=0.45"
        );
      }
      if (cta) {
        tl.from(
          cta,
          { y: 16, opacity: 0, duration: ANIM_CONFIG.durCard, ease: ANIM_CONFIG.easePrimary, clearProps: "transform,opacity" },
          "-=0.4"
        );
      }
    }
  );
  return mm;
}

/** Scene 2: Problem (FCFS queue with red dot stuck at Token #25) — crisp enter reveal */
export function buildProblemTimeline(root: HTMLElement): gsap.MatchMedia {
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
          start: "top 72%",
          once: true,
        },
      });
      if (dots.length) {
        tl.from(dots, {
          y: 16,
          opacity: 0,
          stagger: { each: 0.02, from: "start" },
          ease: ANIM_CONFIG.easePrimary,
          duration: 0.45,
          clearProps: "transform,opacity",
        });
        const redDot = dots[dots.length - 1];
        if (redDot) {
          tl.to(redDot, { scale: 1.22, duration: 0.28, yoyo: true, repeat: 1, ease: "power2.inOut" });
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

/** Scene 3: Solution (Red dot arcs to the exact front slot) — pin below header + scrub */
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

/** Scene 4: How it works (4-step horizontal pinned sequence aligned to viewport width) */
export function buildHowItWorksTimeline(root: HTMLElement): gsap.MatchMedia {
  const mm = gsap.matchMedia();
  const viewport = root.querySelector<HTMLElement>("[data-how-viewport]");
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
      if (ctx.conditions?.desktop && viewport && track && cards.length) {
        const getScrollDistance = () => Math.max(0, track.scrollWidth - viewport.clientWidth);

        gsap.to(track, {
          x: () => -getScrollDistance(),
          ease: "none",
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

/** Scene 5: Safety rails (3 rule cards reveal cleanly, enter trigger once) */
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
          clearProps: "transform",
        });
      }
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
    }
  );
  return mm;
}

/** Scene 6: Results (count-up of real evaluation numbers) */
export function buildResultsTimeline(root: HTMLElement): gsap.MatchMedia {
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
          clearProps: "transform",
        });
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

/** Scene 7: Responsibility + CTA (enter trigger once) */
export function buildResponsibilityTimeline(root: HTMLElement): gsap.MatchMedia {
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
          clearProps: "transform",
        });
      }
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
    }
  );
  return mm;
}

export function refreshScrollAfterFonts(): void {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      ScrollTrigger.refresh();
    });
  }
}
