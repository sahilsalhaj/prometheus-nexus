import "server-only";
import { EVENTS, parseQueueCounts } from "@/lib/contract";
import { privateHeaders, problem } from "./http";

type Row = Record<string, unknown>;
type View = (value: unknown) => unknown;
const row = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const fields = (value: unknown, names: string) => Object.fromEntries(
  names.split(" ").flatMap(name => {
    const candidate = row(value)[name];
    return candidate === null || ["string", "number", "boolean"].includes(typeof candidate) ? [[name, candidate]] : [];
  }),
);
const items = <T>(value: unknown, view: (item: unknown) => T): T[] => Array.isArray(value) ? value.map(view) : [];
const list = (value: unknown, view: View) => ({
  ...fields(value, "limit offset sample_interval_seconds"), items: items(row(value).items, view),
});
const totals = "requests succeeded failed cancelled input_tokens output_tokens total_tokens average_duration_seconds";
const usage: View = value => ({
  ...fields(value, "interval limit offset"),
  totals: fields(row(value).totals, totals),
  series: items(row(value).series, item => fields(item, `bucket_start ${totals}`)),
});
const activity: View = value => fields(value,
  "request_id key_id key_label endpoint model started_at completed_at duration_seconds input_tokens output_tokens tokens_per_second status stage http_status error_code streaming");
const key: View = value => fields(value, "id role label revoked created_at last_used_at");
const hardwareReadings = "cpu_percent cpu_temperature_c cpu_frequency_mhz llama_rss_bytes inference_cpu_percent_raw inference_cpu_saturation_percent inference_rss_bytes inference_memory_percent inference_pss_bytes inference_private_bytes inference_shared_bytes";
const telemetry: View = value => {
  const { host, health, queue } = row(value);
  const hardware = fields(host, `${hardwareReadings} uptime_seconds`);
  for (const name of ["ram", "swap", "disk"]) {
    const storage = row(host)[name];
    if (storage !== undefined) hardware[name] = storage === null ? null : fields(storage, "total_bytes used_bytes available_bytes free_bytes percent");
  }
  return {
    ...fields(value, "timestamp analytics_dropped"),
    host: hardware,
    health: fields(health, "api_running llama_reachable llama_healthy model_loaded inference_ready queue_available"),
    queue: fields(queue, "active running waiting capacity slots full"),
  };
};

const dates = "since until";
const paging = "limit offset";
const filters = `key_id model status ${dates} ${paging}`;
type Route = { query: string; view: View; keyId?: string; create?: boolean; stream?: boolean; inventory?: boolean };

export function allowedRoute(method: string, path: string): Route | undefined {
  if (method === "POST" && path === "admin/keys") return { query: "", create: true, view: value => fields(value, "id role label secret") };
  const scoped = /^admin\/keys\/([0-9a-f]{16})(?:\/(usage|activity|revoke))?$/.exec(path);
  if (scoped) {
    const [, keyId, action] = scoped;
    if (method === "POST" && action === "revoke") return { query: "", view: key, keyId };
    if (method !== "GET") return;
    if (action === "activity") return { query: filters, view: value => list(value, activity), keyId };
    if (action === "usage") return { query: `interval ${filters}`, view: usage, keyId };
    if (!action) return { query: "", view: key, keyId };
    return;
  }
  if (method !== "GET") return;
  if (/^admin\/requests\/[0-9a-f]{32}$/.test(path)) return { query: "", view: activity };
  switch (path) {
    case "health": return { query: "", view: value => fields(value, "status") };
    case "admin/status": return { query: "", view: value => fields(value, "status backend_available backend_reachable active_model inference_ready active_requests running_requests queued_requests inference_slots queue_full") };
    case "admin/telemetry": return { query: "", view: telemetry };
    case "admin/metrics/history": return { query: `limit ${dates}`, view: value => list(value, item => fields(item, `timestamp tokens_per_second ${hardwareReadings}`)) };
    case "admin/models": return {
      query: "", view: value => ({
        ...fields(value, "active_model inference_ready"),
        items: items(row(value).items, item => fields(item, "id enabled state loading unloading failed")),
      }),
    };
    case "admin/usage": return { query: `interval ${filters}`, view: usage };
    case "admin/usage/models": return { query: filters, view: value => list(value, item => fields(item, `model ${totals}`)) };
    case "admin/usage/keys": return { query: filters, view: value => list(value, item => fields(item, `key_id key_label ${totals}`)) };
    case "admin/activity": return { query: filters, view: value => list(value, activity) };
    case "admin/requests/active": return { query: "", view: value => list(value, activity) };
    case "admin/keys": return { query: paging, inventory: true, view: value => list({ ...row(value), items: items(row(value).items, row).filter(item => item.role === "api") }, key) };
    case "admin/events": return { query: "", stream: true, view: value => value };
  }
}

export function backendOrigin() {
  const origin = new URL(process.env.PROMETHEUS_API_ORIGIN ?? "");
  const loopback = origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if ((origin.protocol !== "https:" && !loopback) || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Invalid backend configuration");
  return origin;
}

export function backend() {
  const credential = process.env.PROMETHEUS_ADMIN_KEY;
  if (!credential || /\s/.test(credential)) throw new Error("Invalid backend configuration");
  return { origin: backendOrigin(), credential };
}

export function upstreamError(response: Response) {
  const error = problem(response.status >= 400 && response.status <= 599 ? response.status : 502, "backend_error");
  const retry = response.headers.get("retry-after");
  if (retry && /^\d{1,6}$/.test(retry)) error.headers.set("Retry-After", retry);
  void response.body?.cancel().catch(() => {});
  return error;
}

const eventNames = new Set<string>(["connected", ...EVENTS]);

export function liveResponse(response: Response) {
  if (!response.body || !response.headers.get("content-type")?.startsWith("text/event-stream")) return upstreamError(response);
  const encoder = new TextEncoder();
  let pending = "";
  let event = "";
  let queuePayload = "";
  const stream = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream<string, Uint8Array>({
    transform(chunk, controller) {
      pending += chunk;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      if (pending.length > 65536) { controller.error(new Error("Invalid event stream")); return; }
      for (const raw of lines) {
        const line = raw.replace(/\r$/, "");
        if (line.startsWith("event:")) event = line.slice(6).trim();
        if (event === "queue_changed" && line.startsWith("data:") && line.length <= 256) queuePayload = line.slice(5);
        if (line.startsWith(":")) controller.enqueue(encoder.encode(": heartbeat\n\n"));
        if (line === "") {
          if (event === "queue_changed") {
            const counts = parseQueueCounts(queuePayload);
            if (counts) controller.enqueue(encoder.encode(`event: queue_changed\ndata: ${JSON.stringify(counts)}\n\n`));
          } else if (eventNames.has(event)) controller.enqueue(encoder.encode(`event: ${event}\ndata: {}\n\n`));
          event = "";
          queuePayload = "";
        }
      }
    },
  }));
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "private, no-store, no-transform",
    "X-Accel-Buffering": "no",
  } });
}

export function safeResponse(route: Route, value: unknown, credential: string, status: number) {
  const projected = route.view(value);
  const data = JSON.stringify(projected, (name, item: unknown) => {
    if (typeof item !== "string") return item;
    if (item.includes(credential)) return "[redacted]";
    return name === "secret" && route.create ? item : item.replace(/prom_[A-Za-z0-9_-]{43}/g, "[redacted]");
  });
  const headers = new Headers({ ...privateHeaders, "Content-Type": "application/json" });
  if (route.inventory) {
    const { items: records, offset, limit } = row(value);
    if (Array.isArray(records) && typeof limit === "number" && typeof offset === "number" && limit > 0 && records.length === limit) {
      headers.set("X-Next-Offset", String(offset + limit));
    }
  }
  return new Response(data, { status, headers });
}

