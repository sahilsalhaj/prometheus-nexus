"use client";

import { useEffect, useId, useRef } from "react";
import { animate, motion, useMotionValue, useSpring, useTransform } from "framer-motion";

type EyeExpression = "open" | "closed" | "checking" | "verified" | "failed";
const gazeSpring = { stiffness: 280, damping: 20, mass: 0.65 };
const lidSpring = { type: "spring", stiffness: 365, damping: 27, mass: 0.65 } as const;

function eyeOutline(value: number) {
  const opening = Math.max(0, value);
  const corner = 13.5 - 1.3 * opening;
  const farCorner = corner - 0.45 * opening;
  const upperLid = 12.8 - 9.6 * opening;
  const lowerLid = 12.8 + 6.2 * opening;
  return `M 2.7 ${corner}
    C 6.5 ${upperLid + 0.55 * opening} 16.8 ${upperLid - 0.65 * opening} 21.3 ${farCorner}
    C 16.8 ${lowerLid - 0.55 * opening} 6.5 ${lowerLid + 0.5 * opening} 2.7 ${corner} Z`;
}

export function PlaygroundEye({ expression }: { expression: EyeExpression }) {
  const clipId = useId();
  const eye = useRef<SVGSVGElement>(null);
  const opening = useMotionValue(1);
  const outline = useTransform(opening, eyeOutline);
  const x = useSpring(0, gazeSpring);
  const y = useSpring(0, gazeSpring);
  const peekX = useMotionValue(0);

  useEffect(() => {
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let gestureTimer: number | undefined;

    function updateLids() {
      window.clearInterval(gestureTimer);
      const restingOpening = expression === "closed" ? 0 : expression === "checking" ? 0.46 : 1;
      if (reducedMotion.matches) {
        opening.jump(restingOpening);
        peekX.jump(0);
        return;
      }

      if (expression === "verified") {
        animate(opening, [opening.get(), .66, 1.25, .82, 1.12, 1], {
          duration: .8, times: [0, .12, .31, .55, .7, 1], ease: "easeOut",
        });
      } else if (expression === "failed") {
        animate(opening, [opening.get(), .85, .42, .48, 1], {
          duration: 1.1, times: [0, .16, .39, .69, 1], ease: "easeInOut",
        });
      } else {
        animate(opening, restingOpening, lidSpring);
      }

      if (expression === "closed") {
        gestureTimer = window.setInterval(() => {
          animate(opening, [0, .43, .61, .49, .59, 0], {
            duration: 1.08, times: [0, .15, .32, .48, .75, 1], ease: "easeInOut",
          });
          animate(peekX, [0, -3.3, -3.3, 3.3, 3.3, 0], {
            duration: 1.08, times: [0, .22, .37, .57, .78, 1], ease: "easeInOut",
          });
        }, 5000);
      } else if (expression !== "checking") {
        gestureTimer = window.setInterval(() => {
          animate(opening, [opening.get(), 0, 0, 1], {
            duration: 0.28,
            times: [0, 0.29, 0.45, 1],
            ease: ["easeIn", "linear", "easeOut"],
          });
        }, 7000);
      }
    }

    updateLids();
    reducedMotion.addEventListener("change", updateLids);
    return () => {
      window.clearInterval(gestureTimer);
      opening.stop();
      peekX.jump(0);
      reducedMotion.removeEventListener("change", updateLids);
    };
  }, [expression, opening, peekX]);

  useEffect(() => {
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

    function center() {
      x.set(0);
      y.set(0);
    }

    function resetForReducedMotion() {
      if (reducedMotion.matches) {
        x.jump(0);
        y.jump(0);
      }
    }

    function follow(event: PointerEvent) {
      if (event.pointerType !== "mouse" || reducedMotion.matches || !eye.current) return;
      const bounds = eye.current.getBoundingClientRect();
      const dx = event.clientX - (bounds.left + bounds.width / 2);
      const dy = event.clientY - (bounds.top + bounds.height / 2);
      const distance = Math.hypot(dx, dy) + 32;
      x.set((dx / distance) * 3.8);
      y.set((dy / distance) * 2.5);
    }

    reducedMotion.addEventListener("change", resetForReducedMotion);
    window.addEventListener("pointermove", follow, { passive: true });
    window.addEventListener("blur", center);
    document.documentElement.addEventListener("pointerleave", center);
    return () => {
      reducedMotion.removeEventListener("change", resetForReducedMotion);
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("blur", center);
      document.documentElement.removeEventListener("pointerleave", center);
    };
  }, [x, y]);

  return (
    <svg ref={eye} className="playground-eye" data-expression={expression} aria-hidden="true"
      width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <defs><clipPath id={clipId}><motion.path d={outline} /></clipPath></defs>
      <g className="playground-eye-reaction">
        <g clipPath={`url(#${clipId})`}>
          <g className="playground-eye-glance">
            <motion.g className="playground-eye-pupil" style={{ x: expression === "closed" ? peekX : x, y: expression === "closed" ? 0 : y }} stroke="none">
              <ellipse cx="12" cy="11.6" rx="2.85" ry="3.45" fill="currentColor" />
              <circle cx="11.15" cy="10.35" r=".85" fill="var(--base)" />
            </motion.g>
          </g>
        </g>
        <motion.path className="playground-eye-outline" d={outline} />
        <path className="playground-eye-tear" d="M19 16.8c.8 1.2 1.35 1.85 1.35 2.55a1.35 1.35 0 1 1-2.7 0c0-.7.55-1.35 1.35-2.55Z" fill="currentColor" stroke="none" />
      </g>
      <path className="playground-eye-sparks" d="M4 6 2 4.5M12 3.4V.9M20 6l2-1.5" strokeWidth="1.45" />
    </svg>
  );
}
