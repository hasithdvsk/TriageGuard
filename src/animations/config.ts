import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

export const ANIM_CONFIG = {
  easePrimary: "power3.out",
  easeHero: "expo.out",
  durLine: 0.45,
  durCard: 0.34,
  durScrub: 0.65,
  durRoute: 0.15,
  durToolFade: 0.1,
  staggerLine: 0.045,
  staggerItem: 0.035,
  yReveal: 22,
  reducedMotionQuery: "(prefers-reduced-motion: reduce)",
} as const;

export { gsap, ScrollTrigger, SplitText };
