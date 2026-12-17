"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import { number } from "@/lib/client";
import { Empty } from "./ui";

export type Series = { label: string; color: string; values: (number | null | undefined)[] };
const WIDTH = 600;
const HEIGHT = 150;
const PAD = 4;

export function Chart({ times, series, label, formatTime, cap }: {
  times: number[]; series: Series[]; label: string; formatTime: (time: number) => string; cap?: number;
}) {
  const id = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const allValues = series.flatMap(item => item.values).filter((value): value is number => value != null && Number.isFinite(value));
  if (!times.length || !allValues.length) return <Empty>No readings for this period.</Empty>;
  const target = Math.max(1, ...allValues) / 3;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const step = Math.max(1, ([1, 2, 5, 10].find(factor => factor * magnitude >= target) ?? 10) * magnitude);
  const max = cap ?? step * 3;
  const first = times[0];
  const last = times[times.length - 1];
  const x = (index: number) => first === last ? WIDTH / 2 : PAD + (times[index] - first) / (last - first) * (WIDTH - 2 * PAD);
  const y = (value: number) => HEIGHT - Math.min(max, Math.max(0, value)) / max * (HEIGHT - PAD);
  const active = selected === null ? null : Math.min(times.length - 1, selected);
  const ticks = [...new Set([0, Math.round((times.length - 1) / 2), times.length - 1])];

  function point(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const position = (event.clientX - bounds.left) / bounds.width * WIDTH;
    let nearest = 0;
    times.forEach((_, index) => { if (Math.abs(x(index) - position) < Math.abs(x(nearest) - position)) nearest = index; });
    setSelected(nearest);
  }
  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") { setSelected(null); return; }
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    setSelected(previous => {
      if (event.key === "Home") return 0;
      if (event.key === "End") return times.length - 1;
      return Math.max(0, Math.min(times.length - 1, (previous ?? 0) + (event.key === "ArrowLeft" ? -1 : 1)));
    });
  }

  return <div className="chart">
    <div className="chart-y" aria-hidden="true">{[max, max * 2 / 3, max / 3, 0].map(value => <span key={value}>{new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: max <= 3 ? 1 : 0 }).format(value)}</span>)}</div>
    <div className="chart-main">
      <div className="plot" tabIndex={0} role="group" aria-label={`${label}. Use arrow keys to inspect values.`} onKeyDown={handleKey} onFocus={() => setSelected(0)} onBlur={() => setSelected(null)} onPointerMove={point} onPointerLeave={() => setSelected(null)}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>{series.map((item, index) => <linearGradient key={item.label} id={`${id}-fill-${index}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor={item.color} stopOpacity=".25" /><stop offset="100%" stopColor={item.color} stopOpacity=".015" /></linearGradient>)}</defs>
          {[0, 1, 2, 3].map(tick => <line key={tick} x1="0" x2={WIDTH} y1={PAD + tick * (HEIGHT - PAD) / 3} y2={PAD + tick * (HEIGHT - PAD) / 3} stroke="var(--line)" vectorEffect="non-scaling-stroke" />)}
          {series.map((item, index) => {
            const runs: { x: number; y: number }[][] = [];
            let run: { x: number; y: number }[] = [];
            item.values.forEach((value, pointIndex) => {
              if (value == null || !Number.isFinite(value)) { if (run.length) runs.push(run); run = []; }
              else run.push({ x: x(pointIndex), y: y(value) });
            });
            if (run.length) runs.push(run);
            return <g key={item.label}>{runs.map((points, i) => {
              const path = points.map((point, j) => `${j ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
              return points.length === 1
                ? <circle key={i} cx={points[0].x} cy={points[0].y} r="3.3" fill={item.color} />
                : <g key={i}><path d={`${path} L ${points.at(-1)?.x} ${HEIGHT} L ${points[0].x} ${HEIGHT} Z`} fill={`url(#${id}-fill-${index})`} /><path d={path} fill="none" stroke={item.color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></g>;
            })}</g>;
          })}
          {active !== null && <line x1={x(active)} x2={x(active)} y1="0" y2={HEIGHT} stroke="var(--subtle)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
        </svg>
        {active !== null && <div className={`chart-tooltip ${x(active) > WIDTH / 2 ? "tooltip-left" : ""}`} style={{ left: `${x(active) / WIDTH * 100}%` }} role="status">
          <strong>{formatTime(times[active])}</strong>{series.map(item => <span key={item.label}><i style={{ background: item.color }} />{item.label}<b>{number(item.values[active], 1)}</b></span>)}
        </div>}
      </div>
      <div className="chart-x" aria-hidden="true">{ticks.map(tick => <span key={tick}>{formatTime(times[tick])}</span>)}</div>
    </div>
    <div className="chart-legend">{series.map(item => <span key={item.label}><i style={{ background: item.color }} />{item.label}</span>)}</div>
  </div>;
}

