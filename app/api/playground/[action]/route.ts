import { backendOrigin } from "@/lib/server/prometheus";
import { BodyError, problem, readJson } from "@/lib/server/http";
import { sameOrigin, sessionExpiry } from "@/lib/server/session";
import { playgroundRequest, type PlaygroundConfig } from "@/lib/playground-examples";

export const maxDuration = 300;

const conciseInstruction = "Keep responses concise and directly answer the user's request. Avoid unnecessary elaboration or repetition.";

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const expiry = await sessionExpiry();
  if (!expiry) return problem(401, "session_expired", "Your dashboard session has expired.");
  if (!sameOrigin(request)) return problem(403, "invalid_origin");

  const { action } = await params;
  if (action !== "models" && action !== "chat") return problem(404, "unknown_route");
  const key = /^Bearer ([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key || key.length > 512) return problem(401, "invalid_api_key", "Enter a valid inference API key.");
  if (key === process.env.PROMETHEUS_ADMIN_KEY) return problem(403, "insufficient_permissions", "Use an inference API key.");
  const timeout = AbortSignal.timeout(Math.max(1, Math.min(expiry - Date.now(), action === "models" ? 12_000 : 280_000)));
  try {
    const path = action === "models" ? "/v1/models" : "/v1/chat/completions";
    const headers = new Headers({ Authorization: `Bearer ${key}`, Accept: "application/json, text/event-stream" });
    let body: string | undefined;
    if (action === "chat") {
      const config = await readJson(request, 256 * 1024) as Partial<PlaygroundConfig> | null;
      if (!config || Object.keys(config).length !== 4 || typeof config.model !== "string" || !config.model ||
          typeof config.prompt !== "string" || !config.prompt.trim() || typeof config.system !== "string" || typeof config.stream !== "boolean") {
        return problem(422, "invalid_configuration", "Supply a model, a user prompt, a system prompt string, and a streaming setting.");
      }
      const { model, prompt, system, stream } = config;
      const systemPrompt = system.trim() ? `${system}\n\n${conciseInstruction}` : conciseInstruction;
      body = JSON.stringify(playgroundRequest({ model, prompt, system: systemPrompt, stream }));
      headers.set("Content-Type", "application/json");
    }
    const options: RequestInit = {
      method: action === "models" ? "GET" : "POST",
      headers,
      cache: "no-store", redirect: "error", signal: AbortSignal.any([request.signal, timeout]),
      body,
    };
    const upstream = await fetch(new URL(path, backendOrigin()), options);
    const kind = upstream.headers.get("content-type")?.split(";")[0];
    if (upstream.ok && (kind === "application/json" || (action === "chat" && kind === "text/event-stream"))) {
      return new Response(upstream.body, { headers: {
        "Content-Type": kind, "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no",
      } });
    }
    if (!upstream.ok) {
      const data = kind === "application/json" ? await upstream.json().catch(() => null) : null;
      const error = data?.error;
      const code = typeof error?.code === "string" && /^[a-z0-9_]{1,80}$/.test(error.code) ? error.code : "inference_error";
      const safe = typeof error?.message === "string"
        ? error.message.replaceAll(key, "[redacted]").replace(/prom_[A-Za-z0-9_-]{43}/g, "[redacted]").slice(0, 500)
        : undefined;
      const failure = problem(upstream.status, code, safe);
      const retry = upstream.headers.get("retry-after");
      if (retry && /^\d+$/.test(retry)) failure.headers.set("Retry-After", retry);
      return failure;
    }
    return problem(502, "unexpected_response");
  } catch (error) {
    if (error instanceof BodyError) return problem(error.status);
    return timeout.aborted
      ? problem(504, "inference_timeout")
      : problem(503, "inference_unavailable", "Could not reach the Prometheus inference API.");
  }
}

