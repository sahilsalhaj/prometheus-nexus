import { MODELS, type ModelId, type Telemetry } from "@/lib/contract";

export function serviceReadiness(health?: Telemetry["health"]) {
  return {
    gateway: health?.api_running,
    router: health?.llama_reachable === false ? false : health?.llama_healthy,
    inference: health?.inference_ready,
    queue: health?.queue_available,
  };
}

export class ApiError extends Error {
  constructor(message: string, public code: string, public status: number, public retryAfter: number) { super(message); }
}
export async function response<T>(url: string, options?: RequestInit): Promise<{ data: T; headers: Headers }> {
  const result = await fetch(url, { cache: "no-store", ...options });
  const data = await result.json().catch(() => null);
  if (!result.ok || data === null) {
    const code = data?.error?.code ?? "request_failed";
    if (code === "session_expired") window.location.replace("/login?expired=1");
    throw new ApiError(data?.error?.message ?? "Could not reach the dashboard. Try again.", code, result.status, Number(result.headers.get("Retry-After")) || 0);
  }
  return { data: data as T, headers: result.headers };
}

export function api<T>(path: string, options?: RequestInit) {
  return response<T>(`/api/prometheus/${path}`, options).then(result => result.data);
}
export function message(error: unknown) {
  return error instanceof ApiError ? error.message : "Could not connect. Try again.";
}
export const number = (value?: number | null, digits = 0) => typeof value === "number" && Number.isFinite(value)
  ? new Intl.NumberFormat("en", { maximumFractionDigits: digits }).format(value) : "—";
export function unit(value: number | null | undefined, suffix: string, digits = 0) {
  return value == null ? "—" : `${number(value, digits)}${suffix}`;
}
export function bytes(value?: number | null) {
  if (value == null || !Number.isFinite(value) || value < 0) return "—";
  const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  const index = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log(Math.max(1, value)) / Math.log(1024))));
  return `${number(value / 1024 ** index, index ? 1 : 0)} ${units[index]}`;
}
export function uptime(seconds?: number | null) {
  if (seconds == null) return "—";
  const minutes = Math.floor(seconds / 60);
  const days = Math.floor(minutes / 1440);
  return [days ? `${days}d` : "", minutes >= 60 ? `${Math.floor(minutes / 60) % 24}h` : "", `${minutes % 60}m`].filter(Boolean).join(" ");
}
export function stamp(value?: number | string | null, full = false) {
  if (value == null) return "—";
  const date = new Date(typeof value === "number" ? value * 1000 : value.replace(" ", "T") + (value.includes("T") ? "" : "Z"));
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", ...(full ? { year: "numeric", timeZoneName: "short" } : {}),
  }).format(date);
}
export const modelName = (model?: ModelId | null) => model && MODELS[model] ? MODELS[model] : "—";

