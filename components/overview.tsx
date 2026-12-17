"use client";

import { useEffect, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Activity, BarChart3, Boxes, CalendarDays, Clock3, Cpu, Gauge, HardDrive, Layers3, MemoryStick, Network, Radio, Server, Thermometer, Timer, type LucideIcon } from "lucide-react";
import { bytes, modelName, number, serviceReadiness, unit, uptime } from "@/lib/client";
import { MODELS, type Group, type Health, type List, type Metric, type Models, type QueueCounts, type Status, type Storage, type Telemetry, type Usage } from "@/lib/contract";
import { healthEvents, requestEvents, useLive, useLiveQueue, useResource, useTelemetry } from "./live";
import { Empty, Feedback, Skeleton } from "./ui";
import { RecentActivity } from "./activity";
import { Chart } from "./chart";
import { OverviewHero, useOverviewAnalysis } from "./overview-hero";

const violet = "#a28aff";
const blue = "#65bdff";
const modelEvents = ["model_loading", "model_loaded", "model_unloaded", "health_changed", "poll"] as const;

function fraction(value?: number | null, max = 100) {
  return value != null && Number.isFinite(value) && Number.isFinite(max) && max > 0 ? Math.max(0, Math.min(1, value / max)) : null;
}

function inferenceMemoryShare(host?: Telemetry["host"]) {
  if (host?.inference_memory_percent != null && Number.isFinite(host.inference_memory_percent)) return host.inference_memory_percent;
  const rss = host?.inference_rss_bytes;
  const total = host?.ram?.total_bytes;
  return rss != null && Number.isFinite(rss) && rss >= 0 && total != null && Number.isFinite(total) && total > 0 ? 100 * rss / total : null;
}

function tiltMetric(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== "mouse" || !matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
  const { currentTarget: tile, clientX, clientY } = event;
  const bounds = tile.getBoundingClientRect();
  const x = (clientX - bounds.left) / bounds.width;
  const y = (clientY - bounds.top) / bounds.height;
  tile.style.setProperty("--tilt-x", `${(0.5 - y) * 9}deg`);
  tile.style.setProperty("--tilt-y", `${(x - 0.5) * 9}deg`);
  tile.style.setProperty("--light-x", `${x * 100}%`);
  tile.style.setProperty("--light-y", `${y * 100}%`);
}

function MetricCard({ icon, label, value, detail, tone = "violet", level, levelMax, aside }: {
  icon: ReactNode; label: string; value: string; detail: string; tone?: "violet" | "blue" | "mint" | "pink";
  level?: number | null; levelMax?: number; aside?: ReactNode;
}) {
  const fill = fraction(level, levelMax);
  return <div className="metric-tile" onPointerMove={tiltMetric} onPointerLeave={event => {
    for (const property of ["--tilt-x", "--tilt-y", "--light-x", "--light-y"]) event.currentTarget.style.removeProperty(property);
  }}>
    <div className={`panel metric-card tone-${tone}`}>
      {level !== undefined && <div className="metric-reservoir" aria-hidden="true">
        <span className={`metric-water ${fill ? "has-water" : ""}`} style={{ "--level": `${(fill ?? 0) * 100}%` } as CSSProperties} />
      </div>}
      <div className="metric-top"><span className="metric-icon" aria-hidden="true">{icon}</span><span className="metric-label">{label}</span></div>
      <div className="metric-reading"><strong>{value}</strong>{aside}</div>
      <small>{detail}</small>
    </div>
  </div>;
}

function FluidBar({ label, value, max = 100 }: { label: string; value?: number | null; max?: number }) {
  const fill = fraction(value, max);
  if (fill == null) return <span className="fluid-bar" aria-hidden="true" />;
  return <div className="fluid-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.max(0, Math.min(max, value ?? 0))}>
    <span className="fluid-bar-fill" style={{ "--fill": `${fill * 100}%` } as CSSProperties} />
  </div>;
}

function storagePercent(storage?: Storage | null) {
  if (storage?.total_bytes === 0) return null;
  if (typeof storage?.percent === "number" && Number.isFinite(storage.percent)) return storage.percent;
  const total = storage?.total_bytes;
  const used = storage?.used_bytes;
  return total != null && total > 0 && used != null ? used / total * 100 : null;
}

function HardwareReading({ icon: Icon, label, value, detail, tone, progress }: {
  icon: LucideIcon; label: string; value: string; detail: string; tone: string; progress?: number | null;
}) {
  return <div className={`hardware-reading ${tone}`}>
    <div className="hardware-label"><span className="hardware-icon"><Icon size={17} aria-hidden="true" /></span><h4>{label}</h4>{progress != null && <span className="hardware-percent mono">{unit(progress, "%", 1)}</span>}</div>
    <strong>{value}</strong>
    {progress !== undefined && <FluidBar label={label} value={progress} />}
    <p>{detail}</p>
  </div>;
}

function Hardware() {
  const { data, pending, error, reload } = useTelemetry();
  const host = data?.host;
  const disk = host?.disk;
  const swap = host?.swap;
  const diskDetail = [disk?.free_bytes == null ? null : `${bytes(disk.free_bytes)} free`, disk?.total_bytes == null ? null : `${bytes(disk.total_bytes)} total`].filter(Boolean).join(" · ");

  return <section className="panel hardware" aria-labelledby="hardware-title">
    <div className="panel-heading"><span className="section-icon"><Server size={17} /></span><h3 id="hardware-title">Hardware utilization</h3></div>
    <Feedback error={error} retry={reload} stale={!!data} />
    {pending && !data ? <Skeleton className="skeleton-hardware" /> : <div className="hardware-grid">
      <HardwareReading icon={HardDrive} label="Disk usage" tone="storage" value={disk?.used_bytes == null ? "—" : `${bytes(disk.used_bytes)} used`} progress={storagePercent(disk)} detail={diskDetail || "Capacity unavailable"} />
      <HardwareReading icon={Layers3} label="Swap usage" tone="swap" value={swap?.total_bytes === 0 ? "Disabled" : swap?.used_bytes == null ? "—" : `${bytes(swap.used_bytes)} used`} progress={storagePercent(swap)} detail={swap?.total_bytes === 0 ? "No swap configured" : swap?.total_bytes == null ? "Capacity unavailable" : `${bytes(swap.total_bytes)} total`} />
      <HardwareReading icon={Thermometer} label="Thermals" tone="thermal" value={unit(host?.cpu_temperature_c, " °C", 1)} detail={host?.cpu_frequency_mhz == null ? "Clock speed unavailable" : `${unit(host.cpu_frequency_mhz, " MHz")} clock speed`} />
      <HardwareReading icon={Timer} label="Host uptime" tone="uptime" value={uptime(host?.uptime_seconds)} detail="Time since last boot" />
    </div>}
  </section>;
}

function useSystemChecks(telemetry: ReturnType<typeof useTelemetry>) {
  const fallback = useResource<Status>(telemetry.error ? "admin/status" : null, healthEvents);
  const gateway = useResource<Health>(telemetry.error ? "health" : null, ["poll"]);
  const health = telemetry.error ? undefined : telemetry.data?.health;
  const readiness = serviceReadiness(health);
  const status = fallback.error || !telemetry.error ? undefined : fallback.data;
  const gatewayUp = readiness.gateway ?? (gateway.data && !gateway.error ? gateway.data.status === "ok" : undefined);
  const routerReachable = health?.llama_reachable ?? status?.backend_reachable;
  const routerUp = readiness.router ?? (routerReachable === false ? false : status?.backend_available);
  const inferenceReady = readiness.inference ?? status?.inference_ready;
  const queueAvailable = readiness.queue ?? (typeof status?.queue_full === "boolean" ? !status.queue_full : undefined);
  const loading = telemetry.pending && !telemetry.data && !telemetry.error;
  return [
    { icon: Network, label: "Gateway", state: gatewayUp ? "Online" : "Offline", value: gatewayUp, pending: loading || gateway.pending },
    { icon: Layers3, label: "Router", state: routerReachable === false ? "Unreachable" : routerUp ? "Online" : "Degraded", value: routerUp, pending: loading || fallback.pending },
    { icon: Cpu, label: "Inference", state: inferenceReady ? "Ready" : "Not ready", value: inferenceReady, pending: loading || fallback.pending },
    { icon: Boxes, label: "Queue", state: queueAvailable ? "Available" : "Full", value: queueAvailable, pending: loading || fallback.pending },
  ];
}

function SystemStatus({ models, checks, analysis }: {
  models: ReturnType<typeof useResource<Models>>;
  checks: ReturnType<typeof useSystemChecks>;
  analysis: ReturnType<typeof useOverviewAnalysis>;
}) {
  const { analyzing, firstVisit, reducedMotion } = analysis;
  const stagger = firstVisit && !reducedMotion;
  const [revealed, setRevealed] = useState(1);
  const checkCount = checks.length;

  useEffect(() => {
    if (analyzing) return;
    if (!stagger) {
      setRevealed(checkCount);
      return;
    }
    const timers = Array.from({ length: checkCount - 1 }, (_, index) => window.setTimeout(() => {
      setRevealed(current => Math.max(current, index + 2));
    }, (index + 1) * 225));
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [analyzing, checkCount, stagger]);

  return <section className="panel system" aria-labelledby="system-title">
    <div className="panel-heading"><span className="section-icon"><Activity size={17} /></span><h3 id="system-title">System health</h3></div>
    <dl className="system-checks">{checks.map(({ icon: Icon, label, state, value, pending }, index) => {
      const verified = typeof value === "boolean";
      const checking = analyzing || (stagger && index >= revealed) || (!verified && pending);
      const tone = checking ? "system-pending" : value === true ? "system-ready" : value === false ? "system-issue" : "system-unverified";
      return <div key={label} className={tone}>
        <Icon className="system-check-icon" size={16} aria-hidden="true" /><dt>{label}</dt>
        <dd><span className="status-dot" />{checking ? "Checking…" : verified ? state : "Unverified"}</dd>
      </div>;
    })}</dl>
    <div className="panel-heading model-heading"><h3>Model inventory</h3></div>
    <Feedback error={models.error} retry={models.reload} stale={!!models.data} />
    <ul className="model-list">{Object.entries(MODELS).map(([id, label]) => {
      const item = models.data?.items.find(model => model.id === id);
      const active = models.data?.active_model === id;
      const ready = models.data?.inference_ready;
      const state = item?.failed ? "Failed" : item?.loading ? "Loading" : item?.unloading ? "Unloading" : item ? item.state.replaceAll("_", " ") : models.pending ? "Loading" : "Unavailable";
      return <li className={`model-row ${active ? "model-active" : ""}`} key={id}>
        <div><strong>{label}</strong><small className="capitalize">{item && !item.enabled ? "Disabled · " : ""}{state}</small></div>
        {active && <span className="model-active-label"><span className="status-dot violet" />{ready ? "Active · Ready" : "Active · Not ready"}</span>}
      </li>;
    })}</ul>
  </section>;
}

const ranges = [
  { label: "24 hours", size: 24, seconds: 3600, interval: "hour" },
  { label: "7 days", size: 7, seconds: 86400, interval: "day" },
  { label: "30 days", size: 30, seconds: 86400, interval: "day" },
] as const;
const overviewRequests = ["request_completed", "request_failed", "request_cancelled", "poll"] as const;

function Breakdown({ title, groups, kind }: { title: string; groups: ReturnType<typeof useResource<List<Group>>>; kind: "model" | "key" }) {
  const top = groups.data?.items ?? [];
  const max = Math.max(1, ...top.map(group => group.requests));
  return <div className="breakdown">
    <h3>{title}</h3>
    <Feedback error={groups.error} retry={groups.reload} stale={!!groups.data} />
    {groups.pending && !groups.data ? <Skeleton className="skeleton-row" /> : top.length ? top.map(group => {
      const label = kind === "model" ? group.model ? modelName(group.model) : "Unassigned" : group.key_label || group.key_id || "Unassigned";
      return <div className="rank-row" key={group.model ?? group.key_id ?? "unassigned"}><div className="rank-label"><span title={label}>{label}</span><strong className="mono">{number(group.requests)} <small>req</small></strong></div><FluidBar value={group.requests} max={max} label={`${label} requests`} /></div>;
    }) : !groups.error && <Empty>No recorded usage.</Empty>}
  </div>;
}

function Analytics({ history }: { history?: Metric[] }) {
  const [rangeIndex, setRange] = useState(0);
  const [tab, setTab] = useState<"requests" | "tokens">("requests");
  const range = ranges[rangeIndex];
  const bucketNow = Math.floor(Date.now() / (1000 * range.seconds)) * range.seconds;
  const since = bucketNow - (range.size - 1) * range.seconds;
  const usage = useResource<Usage>(`admin/usage?interval=${range.interval}&limit=50&since=${since}`, overviewRequests, 2500);
  const models = useResource<List<Group>>(`admin/usage/models?limit=5&since=${since}`, overviewRequests, 3500);
  const keys = useResource<List<Group>>(`admin/usage/keys?limit=5&since=${since}`, [...requestEvents, "key_created", "key_revoked"], 3500);
  const totals = usage.data?.totals;
  const durations = (models.data?.items ?? []).filter(group => group.model && group.average_duration_seconds != null);
  const inferenceRequests = durations.reduce((total, group) => total + group.requests, 0);
  const averageInference = inferenceRequests
    ? durations.reduce((total, group) => total + (group.average_duration_seconds ?? 0) * group.requests, 0) / inferenceRequests
    : null;
  const byTime = new Map(usage.data?.series.map(bucket => [bucket.bucket_start, bucket]));
  const times = usage.data?.series.length ? Array.from({ length: range.size }, (_, index) => since + index * range.seconds) : [];
  const series = tab === "requests"
    ? [{ label: "Requests", color: violet, values: times.map(time => byTime.get(time)?.requests ?? 0) }]
    : [
      { label: "Input tokens", color: violet, values: times.map(time => byTime.has(time) ? byTime.get(time)?.input_tokens : 0) },
      { label: "Output tokens", color: blue, values: times.map(time => byTime.has(time) ? byTime.get(time)?.output_tokens : 0) },
    ];
  const latest = (history ?? []).findLast(sample => sample.tokens_per_second != null);
  const formatter = new Intl.DateTimeFormat("en", range.interval === "hour" ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });

  return <section className="section analytics" id="usage" aria-labelledby="usage-title">
    <div className="section-head"><div><h2 id="usage-title">Usage analytics</h2><p>Request outcomes, token volume, and inference performance.</p></div>
      <label className="select-icon"><CalendarDays size={16} /><select aria-label="Analytics time range" value={rangeIndex} onChange={event => setRange(Number(event.target.value))}>{ranges.map((value, index) => <option key={value.label} value={index}>Last {value.label}</option>)}</select></label>
    </div>
    <div className="analytics-grid">
      <div className="panel analytics-main">
        <div className="panel-heading chart-heading"><span className="section-icon"><BarChart3 size={18} /></span><div><h3>Inference traffic</h3><p>{range.interval === "hour" ? "Hourly" : "Daily"} buckets · UTC</p></div><div className="segments"><button type="button" aria-pressed={tab === "requests"} onClick={() => setTab("requests")}>Requests</button><button type="button" aria-pressed={tab === "tokens"} onClick={() => setTab("tokens")}>Tokens</button></div></div>
        <Feedback error={usage.error} retry={usage.reload} stale={!!usage.data} />
        <div className="analytics-numbers">
          {(tab === "requests" ? [["Total requests", totals?.requests], ["Succeeded", totals?.succeeded], ["Failed", totals?.failed], ["Cancelled", totals?.cancelled]] : [["Total tokens", totals?.total_tokens], ["Input tokens", totals?.input_tokens], ["Output tokens", totals?.output_tokens]]).map(([label, value]) => <div key={label}><small>{label}</small><strong>{number(typeof value === "number" ? value : undefined)}</strong></div>)}
        </div>
        {usage.pending && !usage.data ? <Skeleton className="skeleton-chart" /> : usage.data && <Chart key={`${rangeIndex}-${tab}`} times={times} series={series} label={`${tab} over time in UTC`} formatTime={time => formatter.format(time * 1000)} />}
        <div className="analytics-footer"><span title="End-to-end duration for requests associated with a model"><Clock3 size={15} /> Avg. inference request <b>{unit(averageInference, " s", 2)}</b></span><span><Gauge size={15} /> Latest sampled throughput <b>{unit(latest?.tokens_per_second, " tok/s", 1)}</b></span></div>
      </div>
      <aside className="panel rankings"><Breakdown title="Usage by model" groups={models} kind="model" /><Breakdown title="Usage by API key" groups={keys} kind="key" /></aside>
    </div>
  </section>;
}

function RequestsCard({ sampledQueue }: { sampledQueue?: QueueCounts }) {
  const liveQueue = useLiveQueue();
  const queue = liveQueue ?? sampledQueue;
  const running = liveQueue?.running ?? sampledQueue?.running;
  const slots = liveQueue?.running != null ? liveQueue.slots : sampledQueue?.slots;
  const capacity = queue?.capacity == null ? "Queue capacity unavailable" : `Queue capacity · ${number(queue.capacity)}`;
  const value = running != null ? `${number(running)} running` : queue?.active != null ? `${number(queue.active)} active` : "Awaiting counts";
  const detail = queue && running == null ? "Running count requires a gateway update" : slots == null ? capacity : `${number(slots)} inference ${slots === 1 ? "slot" : "slots"} · ${capacity}`;
  return <MetricCard icon={<Activity size={19} />} label="Requests" tone="blue" value={value} aside={<span className="metric-aside">{number(queue?.waiting)} queued</span>} level={queue?.waiting ?? null} levelMax={queue?.capacity ?? 0} detail={detail} />;
}

export function Overview() {
  const telemetry = useTelemetry();
  const analysis = useOverviewAnalysis(telemetry);
  const checks = useSystemChecks(telemetry);
  const models = useResource<Models>("admin/models", modelEvents, 1000);
  const history = useResource<List<Metric>>("admin/metrics/history?limit=120", ["poll", "sample"], 1000);
  const { state } = useLive();
  const liveLabel = state === "live" ? "Live stream" : state === "polling" ? "Polling fallback" : "Connecting";
  const host = telemetry.data?.host;
  const cpuReading = host?.inference_cpu_saturation_percent;
  const cpu = cpuReading != null && Number.isFinite(cpuReading) ? Math.max(2, cpuReading) : null;
  const memoryShare = inferenceMemoryShare(host);
  const memory = host?.inference_rss_bytes;
  return <div className="workspace overview-workspace">
    <div className="page-heading"><div><h1>Overview</h1><p>Monitor your inference server in real time.</p></div><span className={`live-tag ${state === "live" ? "live" : ""}`} role="status"><span className="live-signal" aria-hidden="true"><Radio size={15} /></span>{liveLabel}</span></div>
    <OverviewHero telemetry={telemetry} analysis={analysis} operational={checks.every(check => check.value === true)} />
    <div className="metrics-grid" aria-label="Server at a glance">
      <MetricCard icon={<Boxes size={19} />} label="Active model" value={modelName(models.data?.active_model)} detail={models.error ? "Last known state or unavailable" : models.data?.inference_ready ? "Ready for inference" : models.data ? "Inference pending" : "Waiting for model inventory"} />
      <RequestsCard sampledQueue={telemetry.data?.queue} />
      <MetricCard icon={<MemoryStick size={19} />} label="Inference memory" tone="mint" value={memory == null ? unit(memoryShare, "%", 1) : bytes(memory)} level={memoryShare} detail={memoryShare == null ? "Resident memory" : memory == null ? "Share of system RAM" : `${unit(memoryShare, "%", 1)} of system RAM`} />
      <MetricCard icon={<Cpu size={19} />} label="CPU utilization" tone="pink" value={unit(cpu, "%", 1)} level={cpu ?? null} detail="Inference share of CPU capacity" />
    </div>
    <div className="section infra"><div className="section-head"><div><h2>Infrastructure</h2><p>Service readiness, model state, and host resources.</p></div></div>
      <div className="infra-grid"><Hardware /><SystemStatus models={models} checks={checks} analysis={analysis} /></div>
      <Feedback error={history.error} retry={history.reload} stale={!!history.data} />
      {!!telemetry.data?.analytics_dropped && <Feedback error={`Prometheus dropped ${number(telemetry.data.analytics_dropped)} analytics records. Usage and activity can be incomplete.`} />}
    </div>
    <Analytics history={history.data?.items} />
    <RecentActivity />
  </div>;
}

