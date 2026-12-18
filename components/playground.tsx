"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Activity, ArrowUpRight, Check, LoaderCircle, Play, SlidersHorizontal, Terminal } from "lucide-react";
import { response } from "@/lib/client";
import { completion, streamCompletion } from "@/lib/playground-client";
import { defaultModel, defaultPrompt, pythonExample } from "@/lib/playground-examples";
import { usePlaygroundCredentials } from "./playground-credentials";
import { PlaygroundEye } from "./playground-eye";
import { PythonSnippet } from "./python-snippet";
import { Feedback } from "./ui";

const errorText = (error: unknown) => error instanceof Error ? error.message : "Could not reach Prometheus.";

export function Playground({ initialStream }: { initialStream: boolean }) {
  const { credentials, setCredentials } = usePlaygroundCredentials();
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [system, setSystem] = useState("");
  const [stream, setStream] = useState(initialStream);
  const [showKey, setShowKey] = useState(false);
  const [keyFocused, setKeyFocused] = useState(false);
  const [checking, setChecking] = useState(false);
  const [keyReaction, setKeyReaction] = useState<"verified" | "failed" | null>(null);
  const [keyError, setKeyError] = useState("");
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState("");
  const [runError, setRunError] = useState("");
  const operation = useRef<AbortController | null>(null);
  const config = { model: credentials.model || defaultModel, prompt, system, stream };
  const eyeExpression = checking ? "checking" : keyFocused && !showKey ? "closed" : keyReaction ?? "open";
  const runStatus = busy ? output ? "Receiving response…" : "Waiting for inference…" : runError ? "Request failed" : output ? "Completed" : "";
  useEffect(() => () => operation.current?.abort(), []);

  async function validate() {
    const key = credentials.key.trim();
    if (!key || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setChecking(true);
    setKeyReaction(null);
    setKeyError("");
    try {
      const { data } = await response<{ data?: unknown }>("/api/playground/models", {
        method: "POST", headers: { Authorization: `Bearer ${key}` }, signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!Array.isArray(data.data) || !data.data.every((item: unknown): item is { id: string } =>
        !!item && typeof item === "object" && "id" in item && typeof item.id === "string" && !!item.id.trim()
      )) {
        throw new Error("Prometheus returned an invalid model list. Try again.");
      }
      const models = data.data.map(item => item.id);
      setCredentials({ key, models, model: models.includes(credentials.model) ? credentials.model : models[0] ?? "" });
      setKeyReaction("verified");
    } catch (error) {
      if (!controller.signal.aborted) {
        setCredentials({ key, models: null, model: "" });
        setKeyError(errorText(error));
        setKeyReaction("failed");
      }
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setChecking(false);
    }
  }

  async function run() {
    if (!credentials.model || !prompt.trim() || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setOutput("");
    setRunError("");
    try {
      const result = await completion(credentials.key, config, controller.signal);
      if (result.headers.get("content-type")?.startsWith("text/event-stream")) {
        await streamCompletion(result, setOutput);
      } else {
        const data = await result.json();
        setOutput(data.choices?.[0]?.message?.content || JSON.stringify(data, null, 2));
      }
    } catch (error) {
      if (!controller.signal.aborted) setRunError(errorText(error));
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <div className="workspace developer-workspace playground-workspace">
    <div className="page-heading"><div><h1>Playground</h1><p>Prototype Chat Completions calls, inspect model output, and replay requests with the Python SDK.</p></div><Link className="button secondary" href="/docs#getting-started">SDK setup <ArrowUpRight size={14} /></Link></div>
    <div className="playground-panels">
      <section className="panel playground-access" aria-labelledby="configuration-heading">
        <div className="playground-panel-head"><h2 id="configuration-heading"><span className="section-icon"><SlidersHorizontal size={16} aria-hidden="true" /></span>Request composer</h2></div>
        <form className="playground-credentials" onSubmit={event => { event.preventDefault(); void run(); }}>
          <label htmlFor="playground-key">Inference API key</label>
          <div className="playground-key">
            <input id="playground-key" type={showKey ? "text" : "password"} autoComplete="off" spellCheck={false} value={credentials.key}
              onFocus={() => { setKeyFocused(true); setKeyReaction(null); }} onBlur={() => setKeyFocused(false)}
              disabled={busy || checking} onChange={event => {
                setCredentials({ key: event.target.value, models: null, model: "" });
                setKeyError("");
                setKeyReaction(null);
              }} placeholder="Enter your inference key" />
            <button className="icon-button" type="button" aria-controls="playground-key" aria-label={showKey ? "Hide key" : "Show key"} onClick={() => setShowKey(visible => !visible)}>
              <PlaygroundEye expression={eyeExpression} />
            </button>
            <button type="button" className="button secondary" disabled={busy || checking || !credentials.key.trim()} onClick={validate}>{checking ? "Validating…" : "Validate key"}</button>
          </div>
          {!checking && credentials.models && <p className="playground-verified" role="status"><Check size={14} />{credentials.models.length ? "Key validated" : "Key validated. No models available."}</p>}
          <Feedback error={keyError} />
          <label htmlFor="playground-model">Model</label>
          <select id="playground-model" value={credentials.model} disabled={busy || checking || !credentials.models?.length}
            onChange={event => setCredentials({ ...credentials, model: event.target.value })}>
            {!credentials.models?.length && <option value="">{credentials.models ? "No models available" : "Validate key to load models"}</option>}
            {credentials.models?.map(model => <option key={model} value={model}>{model}</option>)}
          </select>
          <label htmlFor="playground-system">System prompt <small>Optional</small></label>
          <textarea id="playground-system" rows={2} value={system} onChange={event => setSystem(event.target.value)} placeholder="Assign a role or give instructions" />
          <label htmlFor="playground-prompt">User prompt</label>
          <textarea id="playground-prompt" rows={4} value={prompt} onChange={event => setPrompt(event.target.value)} required />
          <div className="playground-run">
            <label><input className="playground-switch" type="checkbox" role="switch" checked={stream} onChange={event => setStream(event.target.checked)} /> Streaming</label>
            <button className="button primary" disabled={busy || checking || !credentials.model || !prompt.trim()}>{busy ? <LoaderCircle className="spin" size={15} /> : <Play size={15} />}{busy ? "Running…" : "Run request"}</button>
          </div>
        </form>
      </section>
      <div className="playground-results">
        <section className="panel playground-output" aria-labelledby="response-heading" aria-busy={busy}>
          <div className="playground-panel-head"><h2 id="response-heading"><span className="section-icon"><Terminal size={17} aria-hidden="true" /></span>Response console</h2>
            <span className={`playground-run-status ${busy ? "running" : runError ? "failed" : output ? "complete" : ""}`} role="status">{runStatus}</span>
          </div>
          <Feedback error={runError} />
          {output ? <pre tabIndex={0}>{output}</pre> : !runError && <div className="playground-output-empty">
            {busy ? <LoaderCircle className="spin" size={20} aria-hidden="true" /> : <Activity size={20} aria-hidden="true" />}
            <p>{busy ? "Waiting for the first response…" : "Run a request to see the response here."}</p>
          </div>}
        </section>
        <PythonSnippet code={pythonExample(config)} />
      </div>
    </div>
  </div>;
}

