import { allowedRoute, backend, liveResponse, safeResponse, upstreamError } from "@/lib/server/prometheus";
import { BodyError, problem, readJson } from "@/lib/server/http";
import { sameOrigin, sessionExpiry } from "@/lib/server/session";

export const maxDuration = 300;

type Context = { params: Promise<{ segments: string[] }> };

async function forward(request: Request, context: Context) {
  const expiry = await sessionExpiry();
  if (!expiry) return problem(401, "session_expired", "Your dashboard session has expired.");
  if (request.method === "POST" && !sameOrigin(request)) return problem(403, "invalid_origin");

  const path = (await context.params).segments.join("/");
  const route = allowedRoute(request.method, path);
  if (!route) return problem(404, "unknown_route");

  let config: ReturnType<typeof backend>;
  try { config = backend(); }
  catch { return problem(503, "backend_unconfigured", "Prometheus integration is not configured."); }

  const { origin, credential } = config;
  const url = new URL(`/${path}`, origin);
  const accepted = new Set(route.query.split(" ").filter(Boolean));
  for (const [name, value] of new URL(request.url).searchParams) {
    if (!accepted.has(name) || url.searchParams.has(name) || value.length > 100) return problem(422, "invalid_query");
    url.searchParams.set(name, value);
  }

  const deadline = AbortSignal.timeout(Math.max(1, Math.min(expiry - Date.now(), route.stream ? 240_000 : 12_000)));
  const connectTimeout = route.stream ? new AbortController() : undefined;
  const connectTimer = connectTimeout && setTimeout(() => connectTimeout.abort(), 12_000);
  const signal = AbortSignal.any([request.signal, deadline, ...(connectTimeout ? [connectTimeout.signal] : [])]);
  const headers = new Headers({ Authorization: `Bearer ${credential}`, Accept: route.stream ? "text/event-stream" : "application/json" });
  const options: RequestInit = { headers, signal, cache: "no-store", redirect: "error" };

  try {
    if (route.keyId && path !== `admin/keys/${route.keyId}`) {
      const target = await fetch(new URL(`/admin/keys/${route.keyId}`, origin), options);
      if (!target.ok) return upstreamError(target);
      if ((await target.json())?.role !== "api") return problem(404, "key_not_found");
    }
    if (route.create) {
      const body = await readJson(request) as { label?: unknown } | null;
      const label = typeof body?.label === "string" ? body.label.trim() : "";
      if (!label || [...label].length > 80 || /[\p{C}\p{Zl}\p{Zp}]/u.test(label)) {
        return problem(422, "invalid_label", "Enter a printable label of 1 to 80 characters.");
      }
      options.body = JSON.stringify({ label });
      headers.set("Content-Type", "application/json");
    }
    const response = await fetch(url, { ...options, method: request.method });
    if (!response.ok) return upstreamError(response);
    if (route.stream) return liveResponse(response);
    const value = await response.json();
    if (route.keyId && path === `admin/keys/${route.keyId}` && value?.role !== "api") return problem(404, "key_not_found");
    if (route.create && (value?.role !== "api" || typeof value.secret !== "string" || !/^prom_[A-Za-z0-9_-]{43}$/.test(value.secret) || value.secret === credential)) {
      return problem(502, "invalid_key_response");
    }
    return safeResponse(route, value, credential, response.status);
  } catch (error) {
    if (error instanceof BodyError) return problem(error.status);
    if (deadline.aborted || connectTimeout?.signal.aborted) return problem(504, "backend_timeout");
    if (error instanceof SyntaxError) return problem(502, "invalid_backend_response");
    return problem(503, "backend_disconnected");
  } finally {
    clearTimeout(connectTimer);
  }
}

export const GET = forward;
export const POST = forward;

