import { type ReactNode, useRef } from "react";
import { useGSAP } from "@gsap/react";
import { ANIM_CONFIG, gsap } from "../animations/config";

interface RouteTransitionProps {
  routeKey: string;
  instant?: boolean;
  children: ReactNode;
}

export function RouteTransition({ routeKey, instant = false, children }: RouteTransitionProps) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (!ref.current) return;
      const mm = gsap.matchMedia();
      mm.add(
        {
          reduce: ANIM_CONFIG.reducedMotionQuery,
          full: "(prefers-reduced-motion: no-preference)",
        },
        (ctx) => {
          if (instant || ctx.conditions?.reduce) {
            gsap.fromTo(
              ref.current,
              { opacity: 0 },
              { opacity: 1, duration: ANIM_CONFIG.durToolFade, clearProps: "opacity" }
            );
            return;
          }
          gsap.fromTo(
            ref.current,
            { opacity: 0, y: 12 },
            {
              opacity: 1,
              y: 0,
              duration: ANIM_CONFIG.durRoute,
              ease: ANIM_CONFIG.easePrimary,
              clearProps: "transform,opacity",
            }
          );
        }
      );
    },
    { scope: ref, dependencies: [routeKey, instant] }
  );

  return <div ref={ref}>{children}</div>;
}
