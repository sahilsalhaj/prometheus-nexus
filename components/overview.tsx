"use client";

import { useState, type ReactNode } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, Boxes, CalendarDays, Clock3, Gauge, Layers3, Radio, Thermometer } from "lucide-react";
import { bytes, modelName, number, unit, uptime } from "@/lib/client";
import { MODELS, type Group, type Health, type List, type Metric, type Models, type Status, type Storage, type Usage } from "@/lib/contract";
import { healthEvents, requestEvents, useLive, useResource, useTelemetry } from "./live";
import { Empty, Feedback, Skeleton } from "./ui";
import { RecentActivity } from "./activity";
import { Chart } from "./chart";

const violet = "#a28aff";
const blue = "#65bdff";
const modelEvents = ["model_loading", "model_loaded", "model_unloaded", "health_changed", "poll"] as const;

function MetricCard({ icon, label, value, detail }: { icon: ReactNode; label: string; value: string; detail: string }) {
  return <div className="panel metric-card"><div className="metric-label"><span className="metric-icon">{icon}</span>{label}</div><strong>{value}</strong><small>{detail}</small></div>;
}

function storageUsage(storage?: Storage | null) {
  if (storage?.used_bytes == null) return "—";
  return storage.total_bytes == null ? bytes(storage.used_bytes) : `${bytes(storage.used_bytes)} / ${bytes(storage.total_bytes)}`;
}

function Hardware({ history }: { history?: Metric[] }) {
  const { data, pending, error, reload } = useTelemetry();
  const host = data?.host;
  const recent = (history ?? []).slice(-28);
  const cpu = host?.inference_cpu_saturation_percent;
  const rss = host?.inference_rss_bytes;
  const totalRam = host?.ram?.total_bytes;
  const memoryShare = rss != null && totalRam != null && totalRam > 0 ? 100 * rss / totalRam : null;
  const primary = [
    { label: "Inference CPU", value: unit(cpu, "%", 1), progress: cpu, context: "Share of physical CPU capacity" },
    { label: "Inference memory", value: bytes(rss), progress: memoryShare, context: memoryShare == null ? "RSS" : `RSS of ${bytes(totalRam)} system RAM` },
  ];
  const breakdown = [
    host?.inference_pss_bytes == null ? null : `${bytes(host.inference_pss_bytes)} PSS`,
    host?.inference_private_bytes == null ? null : `${bytes(host.inference_private_bytes)} private`,
    host?.inference_shared_bytes == null ? null : `${bytes(host.inference_shared_bytes)} shared`,
  ].filter(Boolean).join(" · ");
  const readings = [
    ["Host CPU", unit(host?.cpu_percent, "%", 1)],
    ["Temperature / frequency", `${unit(host?.cpu_temperature_c, " °C", 1)} / ${unit(host?.cpu_frequency_mhz, " MHz")}`],
    ["RAM available", bytes(host?.ram?.available_bytes)],
    ["Host RAM used", storageUsage(host?.ram)],
    ["Swap used", storageUsage(host?.swap)],
    ["Disk used", storageUsage(host?.disk)],
    ["Disk free", bytes(host?.disk?.free_bytes)],
    ["Uptime", uptime(host?.uptime_seconds)],
    ...(host?.inference_cpu_percent_raw == null ? [] : [["Raw process CPU", unit(host.inference_cpu_percent_raw, "%", 1)]]),
    ...(rss === undefined && host?.llama_rss_bytes != null ? [["llama.cpp RSS", bytes(host.llama_rss_bytes)]] : []),
    ...(breakdown ? [["Process memory breakdown", breakdown]] : []),
  ];

  return <section className="panel hardware" aria-labelledby="hardware-title">
    <div className="panel-heading"><h3 id="hardware-title">Hardware utilization</h3></div>
    <Feedback error={error} retry={reload} stale={!!data} />
    {pending && !data ? <Skeleton className="skeleton-hardware" /> : <>
      <div className="hardware-primary">
        {primary.map(({ label, value, context, progress }) => <div className="hardware-stat" key={label}>
          <h4>{label}</h4>
          <strong className="mono">{value}</strong>
          {progress == null ? <span className="hardware-track" aria-hidden="true" /> :
            <progress aria-label={label} max={100} value={Math.max(0, Math.min(100, progress))} />}
          <p>{value === "—" ? "Reading unavailable" : context}</p>
        </div>)}
      </div>
      <dl className="hardware-readings">{readings.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      )}</dl>
      <div className="hardware-history">
        {([
          ["Host CPU history", "cpu_percent"],
          ["Inference CPU history", "inference_cpu_saturation_percent"],
        ] as const).map(([label, field]) => recent.some(sample => sample[field] != null) && <div className="cpu-history" key={field}>
          <span>{label}</span><div className="mini-bars" role="img" aria-label={label}>{recent.map(sample => {
            const value = sample[field];
            return <i title={`${new Date(sample.timestamp * 1000).toLocaleTimeString()} · ${unit(value, "%", 1)}`} key={sample.timestamp} style={{ height: `${value == null ? 0 : Math.max(3, value)}%` }} />;
          })}</div>
        </div>)}
      </div>
    </>}
  </section>;
}

function SystemStatus({ models }: { models: ReturnType<typeof useResource<Models>> }) {
  const telemetry = useTelemetry();
  const fallback = useResource<Status>(telemetry.error ? "admin/status" : null, healthEvents);
  const gateway = useResource<Health>(telemetry.error ? "health" : null, ["poll"]);
  const health = telemetry.error ? undefined : telemetry.data?.health;
  const status = fallback.error || !telemetry.error ? undefined : fallback.data;
  const gatewayUp = health?.api_running ?? (gateway.data && !gateway.error ? gateway.data.status === "ok" : undefined);
  const routerReachable = health?.llama_reachable ?? status?.backend_reachable;
  const routerHealthy = health?.llama_healthy ?? status?.backend_available;
  const inferenceReady = health?.inference_ready ?? status?.inference_ready;
  const queueAvailable = health?.queue_available ?? (status ? !status.queue_full : undefined);
  const loading = telemetry.pending && !telemetry.data && !telemetry.error;
  const checks = [
    { label: "Gateway", state: gatewayUp ? "Online" : "Unavailable", value: gatewayUp },
    { label: "Router", state: routerReachable === false ? "Unavailable" : routerHealthy ? "Online" : "Degraded", value: routerReachable === false ? false : routerHealthy },
    { label: "Inference", state: inferenceReady ? "Ready" : "Not ready", value: inferenceReady },
    { label: "Queue", state: queueAvailable ? "Available" : "Full", value: queueAvailable },
  ];

  return <section className="panel system" aria-labelledby="system-title">
    <div className="panel-heading"><h3 id="system-title">System health</h3></div>
    <dl className="system-checks">{checks.map(({ label, state, value }) => <div key={label}>
      <dt>{label}</dt><dd className={value === false ? "system-issue" : undefined}>{loading ? "Checking…" : value === undefined ? "Unavailable" : state}</dd>
    </div>)}</dl>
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
      return <div className="rank-row" key={group.model ?? group.key_id ?? "unassigned"}><div><span title={label}>{label}</span><strong className="mono">{number(group.requests)} <small>req</small></strong></div><progress value={group.requests} max={max} aria-label={`${label} requests`} /></div>;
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

export function Overview() {
  const telemetry = useTelemetry();
  const models = useResource<Models>("admin/models", modelEvents, 1000);
  const history = useResource<List<Metric>>("admin/metrics/history?limit=120", ["poll", "sample"], 1000);
  const { state } = useLive();
  const healthy = !telemetry.error && telemetry.data?.health.inference_ready && telemetry.data?.health.queue_available;
  const connection = telemetry.error ? "Backend unavailable" : !telemetry.data ? "Connecting to Prometheus" : healthy ? "All systems operational" : "Inference needs attention";
  const liveLabel = state === "live" ? "Live stream" : state === "polling" ? "Polling fallback" : "Connecting";
  const queue = telemetry.data?.queue;
  return <div className="workspace">
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> MONITORING</div><h1>Overview</h1><p>Monitor your inference server in real time.</p></div><span className={`live-tag ${state === "live" ? "live" : ""}`} role="status"><Radio size={15} />{liveLabel}</span></div>
    <div className={`health-banner ${healthy ? "healthy" : ""}`}>
      <div className="banner-orbits" aria-hidden="true"><i /><i /><i /></div>
      <span className="banner-icon"><Activity size={26} strokeWidth={1.8} /></span>
      <div className="banner-copy"><span className="eyebrow">INFERENCE PLATFORM</span><h2>{connection}</h2><p>{telemetry.error ?? (healthy ? "The gateway and inference runtime are ready." : telemetry.data ? "Review gateway, router, and model status below." : "Waiting for the first telemetry update.")}</p></div>
      <div className="banner-link">{telemetry.error ? <button type="button" className="button secondary" onClick={telemetry.reload}>Retry connection <ArrowUpRight size={15} /></button> : <a className="button secondary" href="#system-title">System health <ArrowDownRight size={15} /></a>}</div>
    </div>
    <div className="metrics-grid" aria-label="Server at a glance">
      <MetricCard icon={<Boxes size={17} />} label="Active model" value={modelName(models.data?.active_model)} detail={models.error ? "Last known state or unavailable" : models.data?.inference_ready ? "Ready for inference" : models.data ? "Inference pending" : "Waiting for model inventory"} />
      <MetricCard icon={<Activity size={17} />} label="Active requests" value={number(queue?.active)} detail="Currently being processed" />
      <MetricCard icon={<Layers3 size={17} />} label="Queued requests" value={number(queue?.waiting)} detail={queue ? `${number(queue.capacity)} queue capacity` : "Queue capacity unavailable"} />
      <MetricCard icon={<Thermometer size={17} />} label="CPU utilization" value={unit(telemetry.data?.host.cpu_percent, "%", 1)} detail={telemetry.data?.host.cpu_temperature_c == null ? "Temperature unavailable" : `${unit(telemetry.data.host.cpu_temperature_c, " °C", 1)} CPU temperature`} />
    </div>
    <div className="section infra"><div className="section-head"><div><h2>Infrastructure</h2><p>Service readiness, model state, and host resources.</p></div></div>
      <div className="infra-grid"><Hardware history={history.data?.items} /><SystemStatus models={models} /></div>
      <Feedback error={history.error} retry={history.reload} stale={!!history.data} />
      {!!telemetry.data?.analytics_dropped && <Feedback error={`Prometheus dropped ${number(telemetry.data.analytics_dropped)} analytics records. Usage and activity can be incomplete.`} />}
    </div>
    <Analytics history={history.data?.items} />
    <RecentActivity />
  </div>;
}

