"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useInView } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, Bot, Database, Workflow } from "lucide-react";
import type { useTelemetry } from "./live";
import { useOverviewIntro } from "./shell";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeToMotionPreference(update: () => void) {
  const media = matchMedia(reducedMotionQuery);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

const readMotionPreference = () => matchMedia(reducedMotionQuery).matches;
const readServerMotionPreference = () => false;
const keystrokeDelays = [68, 46, 82, 59, 93, 51, 73, 41, 65, 53, 77];
const ellipsisDelays = [205, 255, 315];

function Headline({ text, animate, checking, onTyped }: { text: string; animate: boolean; checking: boolean; onTyped?: () => void }) {
  const [characters, setCharacters] = useState(0);

  useEffect(() => {
    if (!animate) return;
    let count = 0;
    let timer: number;

    function typeNext() {
      const characterDelay = text[count - 1] === " " ? 135 : keystrokeDelays[count % keystrokeDelays.length];
      const dotDelay = checking ? ellipsisDelays[count - (text.length - ellipsisDelays.length)] : undefined;
      timer = window.setTimeout(() => {
        count += 1;
        setCharacters(count);
        if (count < text.length) typeNext();
        else onTyped?.();
      }, dotDelay ?? characterDelay);
    }

    typeNext();
    return () => window.clearTimeout(timer);
  }, [animate, onTyped, text]);

  const showCaret = animate && (checking || characters < text.length);
  const waiting = animate && checking && characters === text.length;
  return <h2 className="hero-headline" aria-label={text}>
    <span className="hero-headline-space" aria-hidden="true">{text}</span>
    <span aria-hidden="true" className={showCaret ? "hero-typing" : undefined}>{waiting
      ? <>{text.slice(0, -3)}<span className="hero-dots"><span>.</span><span>.</span><span>.</span></span></>
      : animate ? text.slice(0, characters) : text}</span>
  </h2>;
}

export function useOverviewAnalysis(telemetry: ReturnType<typeof useTelemetry>) {
  const { introComplete, completeIntro } = useOverviewIntro();
  const [firstVisit] = useState(() => !introComplete);
  const [analysisTyped, setAnalysisTyped] = useState(false);
  const [introElapsed, setIntroElapsed] = useState(false);
  const reducedMotion = useSyncExternalStore(subscribeToMotionPreference, readMotionPreference, readServerMotionPreference);
  const finishAnalysisTyping = useCallback(() => setAnalysisTyped(true), []);
  const analyzing = !introComplete && (!telemetry.data && !telemetry.error || (!introElapsed && !reducedMotion));

  useEffect(() => {
    if (!analysisTyped || introComplete || reducedMotion) return;
    const timer = window.setTimeout(() => setIntroElapsed(true), 800);
    return () => window.clearTimeout(timer);
  }, [analysisTyped, introComplete, reducedMotion]);

  useEffect(() => {
    if (!analyzing && !introComplete) completeIntro();
  }, [analyzing, completeIntro, introComplete]);

  return { analyzing, firstVisit, reducedMotion, finishAnalysisTyping };
}

export function OverviewHero({ telemetry, analysis, operational }: {
  telemetry: ReturnType<typeof useTelemetry>;
  analysis: ReturnType<typeof useOverviewAnalysis>;
  operational: boolean;
}) {
  const { analyzing, firstVisit, reducedMotion, finishAnalysisTyping } = analysis;
  const networkRef = useRef<HTMLDivElement>(null);
  const networkInView = useInView(networkRef, { once: true, amount: .35 });
  const healthy = !analyzing && !telemetry.error && operational;
  const title = analyzing ? "Analyzing server..." : telemetry.error ? "Backend unavailable" : healthy ? "All systems operational" : "System needs attention";
  const detail = analyzing ? "Checking the gateway, router, inference, and queue." : telemetry.error ?? (healthy ? "All four readiness checks passed." : "Review the component checks below.");
  const tone = analyzing ? "analyzing" : healthy ? "healthy" : "needs-attention";

  return <section className={`health-banner overview-hero ${tone} ${firstVisit && !analyzing ? "analysis-revealed" : ""}`} aria-label="Inference platform status">
    <div className="hero-art" aria-hidden="true">
      <div className="hero-ecosystem">
        <div className="hero-network" ref={networkRef} data-entered={networkInView}>
          <div className="hero-network-diagram">
            <span className="hero-link agent-link" />
            <span className="hero-link memory-link" />
            <span className="hero-link tools-link" />
            <span className="hero-node agent-node"><Bot size={18} strokeWidth={1.65} /></span>
            <span className="hero-node memory-node"><Database size={16} strokeWidth={1.65} /></span>
            <span className="hero-node tools-node"><Workflow size={16} strokeWidth={1.65} /></span>
            <span className="hero-server"><i /><i /><i /></span>
          </div>
        </div>
        <span className="hero-signature">Prometheus <b>AI</b></span>
      </div>
    </div>
    <span className="sr-only" role="status">{title}</span>
    <div className="banner-copy">
      <span className="eyebrow"><span className={`status-dot ${analyzing ? "violet" : healthy ? "green" : "amber"}`} />Inference platform</span>
      <Headline key={title} text={title} checking={analyzing} animate={firstVisit && !reducedMotion && (analyzing || !!healthy)} onTyped={analyzing ? finishAnalysisTyping : undefined} />
      <p>{detail}</p>
      <div className="banner-link">{!analyzing && telemetry.error ? <button type="button" className="button secondary" onClick={telemetry.reload}>Retry connection <ArrowUpRight size={15} /></button> : <a className="button secondary" href="#system-title">System health <ArrowDownRight size={15} /></a>}</div>
    </div>
  </section>;
}
