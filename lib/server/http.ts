export const privateHeaders = { "Cache-Control": "private, no-store" };

const messages: Record<number, string> = {
  401: "Prometheus rejected the configured admin credential.",
  403: "You do not have permission to perform this action.",
  404: "This resource is no longer available.",
  408: "The request took too long. Try again.",
  409: "This operation conflicts with the current backend state.",
  413: "The request is too large.",
  415: "This request requires JSON.",
  422: "Check the input and try again.",
  429: "Too many requests. Wait a moment and try again.",
  500: "Prometheus encountered an error.",
  502: "Prometheus returned an unexpected response.",
  503: "Prometheus is currently unavailable.",
  504: "Prometheus did not respond in time.",
};
export function problem(status: number, code = "request_failed", message = messages[status] ?? "The request could not be completed.") {
  return Response.json({ error: { code, message } }, { status, headers: privateHeaders });
}

export class BodyError extends Error {
  constructor(public status: number) { super("Invalid body"); }
}

export async function readJson(request: Request, limit = 4096): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new BodyError(415);
  }
  if (!request.body) throw new BodyError(422);
  const reader = request.body.getReader();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    void reader.cancel().catch(() => {});
  }, 5000);
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        throw new BodyError(413);
      }
      chunks.push(value);
    }
    if (timedOut) throw new BodyError(408);
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    throw error instanceof BodyError ? error : new BodyError(422);
  } finally {
    clearTimeout(timeout);
    reader.releaseLock();
  }
}

