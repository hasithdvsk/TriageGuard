import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

export const ANIM_CONFIG = {
  easePrimary: "power3.out",
  easeHero: "expo.out",
  durLine: 0.78,
  durCard: 0.65,
  durScrub: 1,
  durRoute: 0.4,
  durToolFade: 0.15,
  staggerLine: 0.08,
  staggerItem: 0.07,
  yReveal: 40,
  reducedMotionQuery: "(prefers-reduced-motion: reduce)",
} as const;

export { gsap, ScrollTrigger, SplitText };
