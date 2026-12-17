"use client";

import { ArrowUpRight, ChevronRight, Radio, Search } from "lucide-react";
import { useState } from "react";
import { modelName, number, stamp, unit } from "@/lib/client";
import { MODELS, type Activity, type List } from "@/lib/contract";
import { requestEvents, useResource } from "./live";
import { Badge, Dialog, Empty, Feedback, Skeleton } from "./ui";

const activeEvents = [...requestEvents, "request_started", "queue_changed"] as const;

function ActivityStatus({ item }: { item: Activity }) {
  if (item.status === "success") return <Badge tone="good">Completed</Badge>;
  if (item.status === "failed") return <Badge tone="danger">Failed</Badge>;
  if (item.status === "cancelled") return <Badge tone="warning">Cancelled</Badge>;
  if (item.stage === "inferencing") return <Badge tone="good">Running</Badge>;
  if (item.stage === "queued") return <Badge tone="warning">Queued</Badge>;
  return <Badge tone="accent">{item.stage?.replaceAll("_", " ") ?? "Received"}</Badge>;
}

export function ActivityTable({ rows, open }: { rows: Activity[]; open: (id: string) => void }) {
  return <div className="table-scroll" tabIndex={0} aria-label="Request activity table">
    <table><thead><tr><th>Request</th><th>Model</th><th>API key</th><th>Status</th><th>Duration</th><th>Tokens in / out</th><th>Started</th><th><span className="sr-only">Details</span></th></tr></thead>
      <tbody>{rows.map(item => <tr key={item.request_id}>
        <td><button type="button" className="table-link mono" title={item.request_id} onClick={() => open(item.request_id)}>#{item.request_id.slice(0, 8)}</button>{item.streaming && <span className="stream-icon" title="Streaming" aria-label="Streaming"><Radio size={14} /></span>}</td>
        <td>{modelName(item.model)}</td><td className="cell-truncate" title={item.key_label ?? item.key_id}>{item.key_label || item.key_id || "—"}</td><td><ActivityStatus item={item} /></td>
        <td className="mono">{unit(item.duration_seconds, " s", 2)}</td><td className="mono">{number(item.input_tokens)} / {number(item.output_tokens)}</td><td>{stamp(item.started_at)}</td>
        <td><button type="button" className="icon-button row-action" aria-label={`View request ${item.request_id}`} onClick={() => open(item.request_id)}><ChevronRight size={16} /></button></td>
      </tr>)}</tbody></table>
  </div>;
}

export function RequestContent({ id }: { id: string }) {
  const detail = useResource<Activity>(`admin/requests/${id}`, activeEvents);
  const item = detail.data;
  const fields = item ? [
    ["Request ID", item.request_id], ["Status", <ActivityStatus key="status" item={item} />],
    ["Model", modelName(item.model)], ["API key", item.key_label], ["API key ID", item.key_id],
    ["Endpoint", item.endpoint], ["Started", stamp(item.started_at, true)],
    ["Completed", item.completed_at == null ? null : stamp(item.completed_at, true)],
    ["Duration", item.duration_seconds == null ? null : unit(item.duration_seconds, " s", 2)],
    ["Input tokens", item.input_tokens], ["Output tokens", item.output_tokens],
    ["Throughput", item.tokens_per_second == null ? null : unit(item.tokens_per_second, " tok/s", 1)],
    ["HTTP status", item.http_status], ["Error code", item.error_code],
    ["Streaming", item.streaming == null ? null : item.streaming ? "Yes" : "No"],
  ] as const : [];
  return <>
    <Feedback error={detail.error} stale={!!item} retry={detail.reload} />
    {detail.pending && !item && <Skeleton className="skeleton-block" />}
    {!!fields.length && <dl className="detail-list">{fields.filter(([, value]) => value != null).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
  </>;
}
export function RequestDrawer({ id, close }: { id: string; close: () => void }) {
  return <Dialog title="Request details" description={`Request #${id.slice(0, 8)}`} onClose={close} drawer><RequestContent id={id} /></Dialog>;
}

export function RecentActivity() {
  const [status, setStatus] = useState("");
  const [model, setModel] = useState("");
  const [search, setSearch] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const [detail, setDetail] = useState("");
  const query = new URLSearchParams({ limit: "50", ...(status ? { status } : {}), ...(model ? { model } : {}) });
  const list = useResource<List<Activity>>(activeOnly ? "admin/requests/active" : `admin/activity?${query}`, activeOnly ? activeEvents : requestEvents, activeOnly ? 0 : 1400);
  const rows = (list.data?.items ?? []).filter(item => (!activeOnly || !model || item.model === model) &&
    [item.request_id, item.key_id, item.key_label, item.model, modelName(item.model)].some(value => value?.toLowerCase().includes(search.trim().toLowerCase())));
  return <section className="section activity" id="activity" aria-labelledby="activity-title">
    <div className="section-head"><div><h2 id="activity-title">Request activity</h2><p>Inspect recent inference and API requests.</p></div><div className="segments" aria-label="Activity view">
      <button type="button" aria-pressed={!activeOnly} onClick={() => setActiveOnly(false)}>Recent</button>
      <button type="button" aria-pressed={activeOnly} onClick={() => setActiveOnly(true)}>Active</button>
    </div></div>
    <div className="panel table-panel">
      <div className="table-toolbar"><label className="search"><Search size={16} /><input aria-label="Search loaded requests" placeholder="Search request or key…" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <select aria-label="Filter request status" disabled={activeOnly} value={activeOnly ? "" : status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option><option value="success">Completed</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option></select>
        <select aria-label="Filter request model" value={model} onChange={event => setModel(event.target.value)}><option value="">All models</option>{Object.entries(MODELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      </div>
      <Feedback error={list.error} stale={!!list.data} retry={list.reload} />
      {list.pending && !list.data ? <Skeleton className="skeleton-table" /> : rows.length ? <ActivityTable rows={rows} open={setDetail} /> : !list.error && <Empty>{activeOnly && !search && !model ? "No requests are in progress." : "No matching requests."}</Empty>}
      <div className="table-foot"><span>{rows.length} {rows.length === 1 ? "request" : "requests"} shown</span><span><ArrowUpRight size={13} /> Select a request for details</span></div>
    </div>
    {detail && <RequestDrawer id={detail} close={() => setDetail("")} />}
  </section>;
}

