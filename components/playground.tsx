"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Eye, EyeOff, Play } from "lucide-react";
import { response } from "@/lib/client";
import { completion, streamCompletion } from "@/lib/playground-client";
import { defaultModel, defaultPrompt, pythonExample } from "@/lib/playground-examples";
import { usePlaygroundCredentials } from "./playground-credentials";
import { PythonSnippet } from "./python-snippet";
import { Feedback } from "./ui";

const errorText = (error: unknown) => error instanceof Error ? error.message : "Could not reach Prometheus.";

export function Playground({ initialStream }: { initialStream: boolean }) {
  const { credentials, setCredentials } = usePlaygroundCredentials();
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [system, setSystem] = useState("");
  const [stream, setStream] = useState(initialStream);
  const [showKey, setShowKey] = useState(false);
  const [checking, setChecking] = useState(false);
  const [keyError, setKeyError] = useState("");
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState("");
  const [runError, setRunError] = useState("");
  const operation = useRef<AbortController | null>(null);
  const config = { model: credentials.model || defaultModel, prompt, system, stream };
  useEffect(() => () => operation.current?.abort(), []);

  async function validate() {
    const key = credentials.key.trim();
    if (!key || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setChecking(true);
    setKeyError("");
    try {
      const { data } = await response<{ data: { id: string }[] }>("/api/playground/models", {
        method: "POST", headers: { Authorization: `Bearer ${key}` }, signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const models = data.data.map(item => item.id);
      setCredentials({ key, models, model: models.includes(credentials.model) ? credentials.model : models[0] ?? "" });
    } catch (error) {
      if (!controller.signal.aborted) {
        setCredentials({ key, models: null, model: "" });
        setKeyError(errorText(error));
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

  return <div className="workspace developer-workspace">
    <div className="page-heading"><div><h1>Playground</h1><p>Configure an inference request and copy the matching Python code.</p></div></div>
    <div className="playground-panels">
      <section className="panel playground-access" aria-labelledby="configuration-heading">
        <div className="playground-panel-head"><h2 id="configuration-heading">Configuration</h2></div>
        <form className="playground-credentials" onSubmit={event => { event.preventDefault(); void run(); }}>
          <label htmlFor="playground-key">Inference API key</label>
          <div className="playground-key">
            <input id="playground-key" type={showKey ? "text" : "password"} autoComplete="off" spellCheck={false} value={credentials.key}
              disabled={busy || checking} onChange={event => {
                setCredentials({ key: event.target.value, models: null, model: "" });
                setKeyError("");
              }} placeholder="Enter your inference key" />
            <button className="icon-button" type="button" aria-label={showKey ? "Hide key" : "Show key"} onClick={() => setShowKey(!showKey)}>
              {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button type="button" className="button secondary" disabled={busy || checking || !credentials.key.trim()} onClick={validate}>{checking ? "Validating…" : "Validate key"}</button>
          </div>
          {credentials.models && <p className="playground-verified" role="status"><Check size={14} />{credentials.models.length ? "Key validated" : "Key validated. No models available."}</p>}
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
          <textarea id="playground-prompt" rows={3} value={prompt} onChange={event => setPrompt(event.target.value)} required />
          <div className="playground-run">
            <label><input type="checkbox" role="switch" checked={stream} onChange={event => setStream(event.target.checked)} /> Streaming</label>
            <button className="button primary" disabled={busy || checking || !credentials.model || !prompt.trim()}><Play size={15} />{busy ? "Running…" : "Run"}</button>
          </div>
        </form>
      </section>
      <PythonSnippet code={pythonExample(config)} />
    </div>
    <section className="panel playground-output" aria-label="API response" aria-busy={busy}>
      <div className="playground-panel-head"><h2>API response</h2><span role="status">{busy ? output ? "Receiving response…" : "Waiting for inference…" : runError ? "Request failed" : output ? "Completed" : ""}</span></div>
      <Feedback error={runError} />
      {output ? <pre tabIndex={0}>{output}</pre> : !runError && <p className="playground-output-empty">{busy ? "Waiting for the first response…" : "Run a request to see the response here."}</p>}
    </section>
  </div>;
}

