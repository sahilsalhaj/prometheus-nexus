"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, BarChart3, Check, ChevronLeft, ChevronRight, Clipboard, KeyRound, LockKeyhole, Plus, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { api, message, number, response, stamp, unit } from "@/lib/client";
import type { Activity, CreatedKey, Group, Key, List, Usage } from "@/lib/contract";
import { keyEvents, requestEvents, useResource } from "./live";
import { ActivityTable, RequestDrawer } from "./activity";
import { Badge, Dialog, Empty, Feedback, Skeleton } from "./ui";

const PAGE_SIZE = 12;
type Inventory = { items: Key[]; more: boolean };
async function loadKeys(query: string, signal: AbortSignal): Promise<Inventory> {
  const search = new URLSearchParams(query);
  const needle = search.get("q") ?? "";
  const status = search.get("status");
  const pageStart = Number(search.get("page")) * PAGE_SIZE;
  const matches: Key[] = [];
  let offset = 0;
  while (offset <= 100_000 && matches.length <= pageStart + PAGE_SIZE) {
    const { data, headers } = await response<List<Key>>(`/api/prometheus/admin/keys?limit=50&offset=${offset}`, { signal });
    matches.push(...data.items.filter(key => (!status || key.revoked === (status === "revoked")) &&
      (key.label.toLowerCase().includes(needle) || key.id.includes(needle))));
    const next = headers.get("X-Next-Offset");
    if (next === null) break;
    offset = Number(next);
  }
  return { items: matches.slice(pageStart, pageStart + PAGE_SIZE), more: matches.length > pageStart + PAGE_SIZE };
}

function KeyBadge({ revoked }: { revoked: boolean }) {
  return <Badge tone={revoked ? "muted" : "good"}>{revoked ? "Revoked" : "Active"}</Badge>;
}

function CreateDialog({ close, created }: { close: () => void; created: () => void }) {
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState("");
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const length = [...label.trim()].length;
  const valid = length > 0 && length <= 80 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(label.trim());

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<CreatedKey>("admin/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: label.trim() }),
      });
      setSecret(result.secret);
      created();
    } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }

  async function copy() {
    try { await navigator.clipboard.writeText(secret); setCopied(true); setError(""); }
    catch { setError("Clipboard unavailable. Select and copy the secret manually."); }
  }

  function finish() {
    setSecret("");
    close();
  }

  return <Dialog title={secret ? "Save your API key" : "Create API key"}
    description={secret ? "Store this secret securely. You cannot retrieve it again after closing this window." : "Create a credential for calling the Prometheus inference API."}
    locked={busy || !!secret} onClose={close}>
    {secret ? <div className="dialog-body reveal">
      <div className="reveal-label"><LockKeyhole size={16} /> One-time secret</div>
      <div className="secret-wrap"><input autoComplete="off" spellCheck={false} aria-label="New API key secret" className="mono" readOnly value={secret} onFocus={event => event.currentTarget.select()} /><button type="button" className="icon-button" aria-label="Copy secret" title="Copy secret" onClick={copy}>{copied ? <Check size={18} /> : <Clipboard size={18} />}</button></div>
      {copied && <p className="feedback success" role="status">Secret copied to clipboard.</p>}
      <Feedback error={error} />
      <label className="checkbox-label"><input type="checkbox" checked={saved} onChange={event => setSaved(event.target.checked)} /> I have saved the secret in a secure place.</label>
      <div className="dialog-actions"><button type="button" className="button primary" disabled={!saved} onClick={finish}>Done <Check size={16} /></button></div>
    </div> : <form className="dialog-body" onSubmit={submit}>
      <label className="field-label" htmlFor="key-label">Key label</label>
      <input id="key-label" autoComplete="off" autoFocus required value={label} onChange={event => setLabel(event.target.value)} placeholder="e.g. Project Alpha" aria-describedby="label-hint" />
      <span id="label-hint" className="field-hint">Use a printable label of 1 to 80 characters. <span>{length}/80</span></span>
      <Feedback error={error} />
      <div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={close}>Cancel</button><button className="button primary" disabled={busy || !valid}><Plus size={16} />{busy ? "Creating…" : "Create key"}</button></div>
    </form>}
  </Dialog>;
}

function RevokeDialog({ item, close, revoked }: { item: Key; close: () => void; revoked: () => void }) {
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function revoke() {
    if (!confirmed || pending) return;
    setPending(true);
    setError("");
    try {
      await api<Key>(`admin/keys/${item.id}/revoke`, { method: "POST" });
      revoked();
    } catch (cause) { setError(message(cause)); setPending(false); }
  }
  return <Dialog title="Revoke API key?" description={`Requests authenticated with “${item.label}” will lose access. Revocation is irreversible.`} onClose={close} locked={pending}>
    <div className="dialog-body"><label className="checkbox-label"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> I understand this key will be permanently revoked.</label>
      <Feedback error={error} /><div className="dialog-actions"><button type="button" className="button secondary" disabled={pending} onClick={close}>Cancel</button><button type="button" className="button destructive" disabled={!confirmed || pending} onClick={revoke}><ShieldAlert size={16} />{pending ? "Revoking…" : "Revoke key"}</button></div>
    </div>
  </Dialog>;
}

function KeyDrawer({ initial, close, changed }: { initial: Key; close: () => void; changed: () => void }) {
  const [tab, setTab] = useState<"usage" | "activity">("usage");
  const [request, setRequest] = useState("");
  const [revoke, setRevoke] = useState(false);
  const detail = useResource<Key>(`admin/keys/${initial.id}`, keyEvents);
  const path = `admin/keys/${initial.id}`;
  const usage = useResource<Usage>(tab === "usage" ? `${path}/usage?interval=day` : null, requestEvents, 2500);
  const activity = useResource<List<Activity>>(tab === "activity" ? `${path}/activity?limit=20` : null, requestEvents, 1500);
  const item = detail.data ?? initial;
  const totals = usage.data?.totals;
  return <Dialog title={item.label} description="Inference API key details" onClose={close} drawer>
    <div className="dialog-body key-details">
      <Feedback error={detail.error} retry={detail.reload} stale />
      <dl className="detail-list"><div><dt>Key ID</dt><dd className="mono">{item.id}</dd></div><div><dt>Status</dt><dd><KeyBadge revoked={item.revoked} /></dd></div><div><dt>Created</dt><dd>{stamp(item.created_at, true)}</dd></div><div><dt>Last used</dt><dd>{item.last_used_at == null ? "Never" : stamp(item.last_used_at, true)}</dd></div></dl>
      <div className="segments drawer-tabs" aria-label="Key detail view"><button type="button" aria-pressed={tab === "usage"} onClick={() => setTab("usage")}>Usage</button><button type="button" aria-pressed={tab === "activity"} onClick={() => setTab("activity")}>Activity</button></div>
      {tab === "usage" ? <>
        <Feedback error={usage.error} retry={usage.reload} stale={!!usage.data} />
        {usage.pending && !totals ? <Skeleton className="skeleton-block" /> : totals && <dl className="detail-list">
          {[["Requests", number(totals.requests)], ["Succeeded", number(totals.succeeded)], ["Failed", number(totals.failed)], ["Cancelled", number(totals.cancelled)], ["Input tokens", number(totals.input_tokens)], ["Output tokens", number(totals.output_tokens)], ["Total tokens", number(totals.total_tokens)], ["Average request duration", unit(totals.average_duration_seconds, " s", 2)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="mono">{value}</dd></div>)}
        </dl>}
      </> : <>
        <Feedback error={activity.error} retry={activity.reload} stale={!!activity.data} />
        {activity.pending && !activity.data ? <Skeleton className="skeleton-table" /> : activity.data?.items.length ? <ActivityTable rows={activity.data.items} open={setRequest} /> : !activity.error && <Empty>No requests recorded for this key.</Empty>}
      </>}
      {!item.revoked && <div className="dialog-actions"><button type="button" className="button secondary danger-text" onClick={() => setRevoke(true)}><ShieldAlert size={16} /> Revoke key</button></div>}
    </div>
    {request && <RequestDrawer id={request} close={() => setRequest("")} />}
    {revoke && <RevokeDialog item={item} close={() => setRevoke(false)} revoked={() => { setRevoke(false); detail.reload(); changed(); }} />}
  </Dialog>;
}

export function Keys() {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Key | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => { setDebounced(search.trim().toLowerCase()); setPage(0); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const query = new URLSearchParams({ page: String(page), q: debounced, status: filter }).toString();
  const inventory = useResource<Inventory>(query, ["key_created", "key_revoked", "poll"], 1200, loadKeys);
  const usage = useResource<List<Group>>("admin/usage/keys?limit=200", [...requestEvents, ...keyEvents], 3200);
  const usageMap = new Map(usage.data?.items.map(row => [row.key_id, row.requests]));
  const rows = inventory.data?.items ?? [];

  function updated(text: string) {
    setNotice(text);
    inventory.reload();
    usage.reload();
  }

  return <div className="workspace keys-page">
    <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> ACCESS MANAGEMENT</div><h1>API Keys</h1><p>Manage access to the Prometheus inference API.</p></div>
      <button type="button" className="button primary" onClick={() => { setNotice(""); setCreating(true); }}><Plus size={18} /> Create API key</button>
    </div>
    <div className="health-banner key-banner"><div className="banner-orbits" aria-hidden="true"><i /><i /><i /></div><span className="banner-icon"><ShieldCheck size={26} /></span><div className="banner-copy"><span className="eyebrow">INFERENCE ACCESS</span><h2>Inference credentials</h2><p>Give each application its own key so you can track usage and revoke access independently.</p></div></div>
    <section className="section" aria-labelledby="inventory-title">
      <div className="section-head"><div><h2 id="inventory-title">Key inventory</h2><p>Review active and revoked API keys.</p></div></div>
      {notice && <p className="feedback success" role="status"><Check size={16} />{notice}</p>}
      <div className="panel table-panel">
        <div className="table-toolbar"><label className="search"><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by label or key ID…" aria-label="Search API keys" /></label>
          <select aria-label="Filter key status" value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}><option value="">All statuses</option><option value="active">Active</option><option value="revoked">Revoked</option></select>
        </div>
        <Feedback error={inventory.error} retry={inventory.reload} stale={!!inventory.data} />
        <Feedback error={usage.error} retry={usage.reload} stale={!!usage.data} />
        {inventory.pending && !inventory.data ? <Skeleton className="skeleton-table" /> : rows.length ? <div className="table-scroll" tabIndex={0} aria-label="API key inventory table">
          <table><thead><tr><th>Label</th><th>Key ID</th><th>Status</th><th>Created</th><th>Last used</th><th>Requests</th><th><span className="sr-only">Details</span></th></tr></thead><tbody>{rows.map(item => <tr key={item.id}>
            <td><button type="button" className="table-link key-label" onClick={() => setSelected(item)}><span className="metric-icon"><KeyRound size={15} /></span><span title={item.label}>{item.label}</span></button></td>
            <td className="mono">{item.id}</td><td><KeyBadge revoked={item.revoked} /></td><td>{stamp(item.created_at)}</td><td>{item.last_used_at == null ? "Never" : stamp(item.last_used_at)}</td><td className="mono">{number(usageMap.get(item.id))}</td>
            <td><button type="button" className="icon-button row-action" aria-label={`View ${item.label}`} onClick={() => setSelected(item)}><ArrowRight size={15} /></button></td>
          </tr>)}</tbody></table>
        </div> : !inventory.error && <Empty>{search || filter ? "No keys match your filters." : page > 0 ? "There are no more API keys." : "No inference API keys yet."}</Empty>}
        <div className="table-foot"><span><BarChart3 size={14} /> Requests in retained history</span><div className="pager"><button type="button" className="icon-button" onClick={() => setPage(page - 1)} disabled={page === 0} aria-label="Previous page"><ChevronLeft size={17} /></button><span>Page {page + 1}</span><button type="button" className="icon-button" onClick={() => setPage(page + 1)} disabled={!inventory.data?.more} aria-label="Next page"><ChevronRight size={17} /></button></div></div>
      </div>
    </section>
    {selected && <KeyDrawer initial={selected} close={() => setSelected(null)} changed={() => updated("API key revoked.")} />}
    {creating && <CreateDialog close={() => setCreating(false)} created={() => { setPage(0); updated("API key created."); }} />}
  </div>;
}

