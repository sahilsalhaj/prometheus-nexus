export type Reading = number | null;
export type ModelId = "gemma-4-e2b" | "gemma-4-e4b";
export const MODELS: Record<ModelId, string> = {
  "gemma-4-e2b": "Gemma 4 E2B",
  "gemma-4-e4b": "Gemma 4 E4B",
};
export const EVENTS = [
  "request_started", "request_completed", "request_failed", "request_cancelled", "queue_changed",
  "model_loading", "model_loaded", "model_unloaded", "health_changed",
  "key_created", "key_revoked", "operation_updated", "resync",
] as const;
export type LiveEvent = typeof EVENTS[number] | "refresh" | "poll" | "sample" | "reconnected";

export interface Health { status: string }
export interface Status {
  status: string; backend_available: boolean; backend_reachable: boolean; active_model: ModelId | null;
  inference_ready: boolean; active_requests: number; running_requests?: number; queued_requests: number;
  inference_slots?: number | null; queue_full: boolean;
}
export interface Storage {
  total_bytes?: Reading; used_bytes?: Reading; available_bytes?: Reading; free_bytes?: Reading; percent?: Reading;
}
export interface QueueCounts { active: number; running?: number; waiting: number; capacity: number; slots?: number | null }

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function parseQueueCounts(data: string): QueueCounts | undefined {
  try {
    const { active, running, waiting, capacity, slots } = JSON.parse(data) ?? {};
    if (isCount(active) && isCount(waiting) && isCount(capacity) &&
        (running === undefined || isCount(running)) && (slots == null || (isCount(slots) && slots > 0))) {
      return { active, running, waiting, capacity, slots };
    }
  } catch { return undefined; }
}

interface InferenceReadings {
  inference_cpu_percent_raw?: Reading;
  inference_cpu_saturation_percent?: Reading;
  inference_rss_bytes?: Reading;
  inference_memory_percent?: Reading;
  inference_pss_bytes?: Reading;
  inference_private_bytes?: Reading;
  inference_shared_bytes?: Reading;
}
export interface Telemetry {
  timestamp: number;
  host: InferenceReadings & {
    cpu_percent?: Reading; cpu_temperature_c?: Reading; cpu_frequency_mhz?: Reading; ram?: Storage | null;
    swap?: Storage | null; disk?: Storage | null; llama_rss_bytes?: Reading; uptime_seconds?: Reading;
  };
  health: {
    api_running: boolean; llama_reachable: boolean; llama_healthy: boolean;
    model_loaded: boolean; inference_ready: boolean; queue_available: boolean;
  };
  queue: QueueCounts & { full: boolean };
  analytics_dropped: number;
}
export interface Model { id: ModelId; enabled: boolean; state: string; loading: boolean; unloading: boolean; failed: boolean }
export interface Models { active_model: ModelId | null; inference_ready: boolean; items: Model[] }
export interface Metric extends InferenceReadings {
  timestamp: number; cpu_percent: Reading; tokens_per_second: Reading;
  cpu_temperature_c?: Reading; cpu_frequency_mhz?: Reading; llama_rss_bytes?: Reading;
}
export interface List<T> { items: T[]; limit?: number; offset?: number }
export interface UsageTotals {
  requests: number; succeeded: number; failed: number; cancelled: number;
  input_tokens: Reading; output_tokens: Reading; total_tokens: Reading; average_duration_seconds: Reading;
}
export interface Bucket extends UsageTotals { bucket_start: number }
export interface Usage { totals: UsageTotals; series: Bucket[]; interval: "hour" | "day" }
export interface Group extends UsageTotals { model?: ModelId | null; key_id?: string; key_label?: string | null }
export type RequestStatus = "success" | "failed" | "cancelled";
export interface Activity {
  request_id: string; key_id?: string; key_label?: string | null; endpoint?: string; model?: ModelId | null;
  started_at: number; completed_at?: Reading; duration_seconds?: Reading; input_tokens?: Reading;
  output_tokens?: Reading; tokens_per_second?: Reading; status?: RequestStatus; stage?: string;
  http_status?: Reading; error_code?: string | null; streaming?: boolean | null;
}
export interface Key {
  id: string; role: "api"; label: string; revoked: boolean; created_at: string; last_used_at: Reading;
}
export interface CreatedKey { id: string; role: "api"; label: string; secret: string }

