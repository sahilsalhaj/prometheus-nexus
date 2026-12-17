import type { PlaygroundConfig } from "./playground-examples";

export async function completion(key: string, payload: PlaygroundConfig, signal: AbortSignal) {
  const response = await fetch("/api/playground/chat", {
    method: "POST", signal, cache: "no-store",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    if (error?.error?.code === "session_expired") window.location.replace("/login?expired=1");
    throw new Error(error?.error?.message ?? `Inference failed (HTTP ${response.status}).`);
  }
  return response;
}

export async function streamCompletion(response: Response, update: (output: string) => void) {
  if (!response.body) throw new Error("Prometheus returned an empty stream.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let data: string[] = [];
  let output = "";
  let errorEvent = false;
  let hasFinished = false;

  try {
    while (!hasFinished) {
      const chunk = await reader.read();
      if (chunk.done) break;
      pending += chunk.value;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        const text = line.replace(/\r$/, "");
        if (text.startsWith("event:")) errorEvent = text.slice(6).trim() === "error";
        if (text.startsWith("data:")) data.push(text.slice(5).trimStart());
        if (text !== "" || !data.length) continue;
        const event = data.join("\n");
        data = [];
        if (event === "[DONE]") { hasFinished = true; break; }
        const item = JSON.parse(event);
        if (errorEvent || item.error) throw new Error(item.error?.message ?? "Prometheus reported a streaming error.");
        errorEvent = false;
        const token: unknown = item.choices?.[0]?.delta?.content;
        if (typeof token === "string") output += token;
        if (item.usage) output += `\n\nUsage\n${JSON.stringify(item.usage, null, 2)}`;
        update(output);
      }
    }
    if (!hasFinished) throw new Error("The stream ended before Prometheus sent [DONE].");
    if (!output) update("Stream completed without text or usage.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}


