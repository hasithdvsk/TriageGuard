import { useEffect, useRef, useState } from "react";
import { ANIM_CONFIG, gsap } from "../animations/config";

interface LandingPreloaderProps {
  onComplete: () => void;
}

/**
 * Opening brand-emblem SVG stroke draw-in and smooth curtain reveal
 * before the Landing Hero enters.
 */
export function LandingPreloader({ onComplete }: LandingPreloaderProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const emblemRef = useRef<SVGSVGElement>(null);
  const outerPathRef = useRef<SVGPathElement>(null);
  const innerPathRef = useRef<SVGPathElement>(null);
  const pulsePathRef = useRef<SVGPathElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLSpanElement>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;

    const reduced = window.matchMedia(ANIM_CONFIG.reducedMotionQuery).matches;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const finish = () => {
      document.body.style.overflow = prevOverflow;
      setDone(true);
      onComplete();
    };

    if (reduced) {
      const tween = gsap.to(overlay, {
        opacity: 0,
        duration: 0.25,
        ease: "power2.out",
        onComplete: finish,
      });
      return () => {
        tween.kill();
        document.body.style.overflow = prevOverflow;
      };
    }

    const paths = [outerPathRef.current, innerPathRef.current, pulsePathRef.current].filter(
      (p): p is SVGPathElement => Boolean(p),
    );
    paths.forEach((p) => {
      const len = p.getTotalLength();
      gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
    });

    const prog = { val: 0 };
    const tl = gsap.timeline({ onComplete: finish });

    // 1. Twin-loop emblem + ECG pulse stroke draw-in
    if (outerPathRef.current) {
      tl.to(outerPathRef.current, { strokeDashoffset: 0, duration: 0.95, ease: "power2.inOut" }, 0);
    }
    if (innerPathRef.current) {
      tl.to(innerPathRef.current, { strokeDashoffset: 0, duration: 0.95, ease: "power2.inOut" }, 0.14);
    }
    if (pulsePathRef.current) {
      tl.to(pulsePathRef.current, { strokeDashoffset: 0, duration: 0.72, ease: "power3.out" }, 0.35);
    }

    // 2. Wordmark & progress counter
    if (labelRef.current) {
      tl.fromTo(
        labelRef.current,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.45, ease: ANIM_CONFIG.easePrimary },
        0.2,
      );
    }
    tl.to(
      prog,
      {
        val: 100,
        duration: 1.05,
        ease: "power2.inOut",
        onUpdate: () => {
          if (counterRef.current) {
            counterRef.current.textContent = `${Math.round(prog.val).toString().padStart(2, "0")}%`;
          }
        },
      },
      0.05,
    );

    // 3. Emblem settle & smooth vertical curtain lift
    if (emblemRef.current) {
      tl.to(emblemRef.current, { scale: 1.08, opacity: 0, duration: 0.34, ease: "power2.in" }, 1.18);
    }
    if (labelRef.current) {
      tl.to(labelRef.current, { opacity: 0, y: -8, duration: 0.28, ease: "power2.in" }, 1.18);
    }
    tl.to(
      overlay,
      {
        yPercent: -100,
        duration: 0.62,
        ease: "expo.inOut",
      },
      1.3,
    );

    return () => {
      tl.kill();
      document.body.style.overflow = prevOverflow;
    };
  }, [onComplete]);

  if (done) return null;

  return (
    <div
      ref={overlayRef}
      aria-label="Loading TriageGuard"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 select-none"
      style={{
        background:
          "radial-gradient(circle at 50% 45%, rgba(217, 165, 58, 0.08) 0%, rgba(6, 17, 12, 0.96) 45%, #050506 100%)",
      }}
    >
      <div className="flex flex-col items-center gap-6">
        <svg
          ref={emblemRef}
          viewBox="0 0 120 140"
          className="w-24 h-28 overflow-visible"
          fill="none"
          aria-hidden="true"
        >
          {/* Outer twin-loop shield emblem */}
          <path
            ref={outerPathRef}
            d="M60 12 C84 22 100 32 100 58 C100 92 78 114 60 128 C42 114 20 92 20 58 C20 32 36 22 60 12 Z"
            stroke="#D9A53A"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Inner interlocking infinity/clinical loop */}
          <path
            ref={innerPathRef}
            d="M60 32 C74 32 82 42 82 54 C82 70 42 74 42 90 C42 101 50 108 60 108 C70 108 78 101 78 90 C78 74 38 70 38 54 C38 42 46 32 60 32 Z"
            stroke="rgba(217, 165, 58, 0.55)"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          {/* Crisp clinical triage ECG pulse */}
          <path
            ref={pulsePathRef}
            d="M32 70 L46 70 L53 53 L61 86 L68 63 L74 70 L88 70"
            stroke="#F46B68"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <div ref={labelRef} className="flex flex-col items-center gap-1.5 text-center">
          <div className="font-heading text-lg font-bold tracking-tight" style={{ color: "var(--ink)" }}>
            Triage<span style={{ color: "var(--crimson)" }}>Guard</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            <span>Chandrapuri OPD Decision Support</span>
            <span ref={counterRef} style={{ color: "var(--accent)" }}>
              00%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
