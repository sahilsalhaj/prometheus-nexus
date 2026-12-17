import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { PythonSnippet } from "@/components/python-snippet";
import { advancedExamples, defaultModel, defaultPrompt, pythonExample } from "@/lib/playground-examples";
import { sessionExpiry } from "@/lib/server/session";

export const metadata = { title: "Docs" };

const parameters = [
  ["messages", "Message[]", "Required", "1–256 messages. Roles include system, developer (mapped to system), user, assistant, and tool. Text or text parts only. Message names are unsupported. Tool results must reference outstanding call IDs."],
  ["model", "string", "gemma-4-e2b (HTTP)", "Use a model ID from GET /v1/models, up to 128 characters. Pass it explicitly with the SDK."],
  ["temperature", "number", "Router default", "0–2"],
  ["top_p", "number", "Router default", "Greater than 0, up to 1"],
  ["top_k / min_p", "integer / number", "Router default", "top_k is 0–1000. min_p is 0–1."],
  ["max_completion_tokens / max_tokens", "integer", "Server-configured", "Supply either field, with a minimum of 1. Built-in default and ceiling are 512 and 768, respectively. Deployments can override both."],
  ["stream", "boolean", "false", "Set to true for server-sent events."],
  ["stream_options", "object", "Omitted", "Requires stream: true. include_usage (boolean, default false) enables a usage chunk."],
  ["stop", "string or string[]", "Omitted", "A nonempty string or 1–4 nonempty strings."],
  ["seed", "integer", "Omitted", "0–4,294,967,294"],
  ["frequency_penalty / presence_penalty", "number", "Router default", "−2 to 2 each."],
  ["logit_bias", "object", "Omitted", "Up to 1,024 unsigned decimal token IDs of at most 9 digits. Bias values range from −100 to 100."],
  ["logprobs / top_logprobs", "boolean / integer", "Omitted", "top_logprobs is 0–20 and requires logprobs: true. The gateway rejects logprobs with streamed tool requests."],
  ["n", "integer", "1", "Only one choice is supported."],
  ["user", "string", "Omitted", "1–256 characters. The gateway derives a per-key log tag."],
  ["tools", "FunctionTool[]", "Omitted", "1–32 functions with unique names. Function names use 1–64 letters, digits, underscores, or hyphens."],
  ["tool_choice", "string or object", "Omitted", "auto, none, required, or a named function. Active tool calling requires declared tools."],
  ["parallel_tool_calls", "boolean", "Omitted", "Depends on the model template. Set false to reject multiple calls."],
  ["response_format", "object", "Omitted", "text, json_object, or json_schema. Constrained JSON output cannot be combined with active tool calling."],
];

const errors = [
  ["400", "Invalid input, an unsupported option, or a token budget above the configured ceiling."],
  ["401 / 403", "Missing, invalid, or revoked credentials, or a key without inference permission."],
  ["404", "The selected model is unavailable or disabled."],
  ["413 / 415", "The request is too large, uses a non-JSON content type, or has compressed content."],
  ["429", "The key exceeded its rate limit, the inference queue is full, or queue admission timed out. Observe Retry-After when supplied."],
  ["502 / 503 / 504", "The router returned an invalid response, inference is unavailable, or the deadline expired."],
];

const basics = [
  { id: "basic", label: "Basic completion", stream: false },
  { id: "streaming", label: "Streaming completion", stream: true },
];

export default async function DocsPage() {
  if (!await sessionExpiry()) redirect("/login");
  return <div className="workspace developer-workspace">
    <div className="page-heading"><div><h1>Docs</h1><p>Develop with the Prometheus Chat Completions API.</p></div></div>
    <div className="docs-layout">
      <nav className="docs-nav" aria-label="Documentation topics">
        <a href="#getting-started">SDK setup</a><a href="#authentication">Authentication</a>
        {basics.map(example => <a href={`#${example.id}`} key={example.id}>{example.label}</a>)}
        <a href="#advanced">Advanced examples</a>
        <a href="#models">Available models</a><a href="#parameters">API parameters</a><a href="#errors">Error responses</a>
      </nav>
      <div className="docs-content">
        <section id="getting-started"><h2>SDK setup</h2><p>Install the OpenAI Python SDK with <code>python -m pip install -U openai</code>. Set <code>PROMETHEUS_BASE_URL</code> to the gateway URL ending in <code>/v1</code> and <code>PROMETHEUS_API_KEY</code> to your inference key. Choose a model in Playground to generate Python for that request.</p></section>
        <section id="authentication"><h2>Authentication</h2><p>Send <code>Authorization: Bearer &lt;inference-key&gt;</code>. The SDK sends this header when you pass <code>api_key</code>. Create an inference key in <Link href="/api-keys">API Keys</Link>.</p></section>
        {basics.map(({ id, label, stream }) => <section id={id} key={id}>
          <div className="docs-section-head"><h2>{label}</h2><Link className="button secondary" href={stream ? "/playground?stream=1" : "/playground"}>Try in Playground <ArrowUpRight size={14} /></Link></div>
          {stream ? <p>A successful SSE stream ends with <code>[DONE]</code>. Stream errors can arrive after the HTTP response starts. The SDK raises them while you iterate.</p> :
            <p>Call <code>POST /v1/chat/completions</code>. The response contains a single choice and reports token usage where available.</p>}
          <PythonSnippet code={pythonExample({ model: defaultModel, prompt: defaultPrompt, system: "", stream })} />
        </section>)}
        <section id="advanced"><h2>Advanced examples</h2><p>Install the packages with <code>python -m pip install -U langchain langchain-openai</code> and use the same gateway URL and inference key. Set <code>PROMETHEUS_MODEL</code> to select another available model. Tool examples require an enabled model and router template with tool support.</p>
          {advancedExamples.map(example => <section id={example.id} key={example.id}>
            <h3>{example.label}</h3><p>{example.description}</p>
            <PythonSnippet code={example.code} />
          </section>)}
        </section>
        <section id="models"><h2>Available models</h2><p>Use <code>GET /v1/models</code> with an inference key to see the gateway’s current inventory. Prometheus supports <code>gemma-4-e2b</code> and can also serve <code>gemma-4-e4b</code> when enabled and present in the router inventory. A listed model can be loaded on demand.</p></section>
        <section id="parameters"><h2>API parameters</h2><p>These fields are accepted by <code>POST /v1/chat/completions</code>. Omitted router defaults depend on the deployed model configuration.</p>
          <div className="table-scroll" tabIndex={0} aria-label="API parameters table"><table className="docs-parameters">
            <thead><tr><th scope="col">Parameter</th><th scope="col">Type</th><th scope="col">Default</th><th scope="col">Constraints</th></tr></thead>
            <tbody>{parameters.map(([field, type, defaultValue, constraints]) => <tr key={field}><th scope="row"><code>{field}</code></th><td>{type}</td><td>{defaultValue}</td><td>{constraints}</td></tr>)}</tbody>
          </table></div>
        </section>
        <section id="errors"><h2>Error responses</h2><p>HTTP errors use an <code>error</code> object with <code>message</code>, <code>type</code>, <code>param</code>, and <code>code</code>. Use the HTTP status and error code to decide whether to revise the request, retry, or replace the key.</p>
          <dl className="docs-errors">{errors.map(([status, description]) => <div key={status}><dt><code>{status}</code></dt><dd>{description}</dd></div>)}</dl>
        </section>
      </div>
    </div>
  </div>;
}

