"use client";

import { useState } from "react";
import { Check, Clipboard, CodeXml } from "lucide-react";
import { PythonCode } from "./python-code";

export function PythonSnippet({ code }: { code: string }) {
  const [copied, setCopied] = useState("");
  const [error, setError] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setError(false);
    } catch {
      setError(true);
    }
  }

  return <section className="panel python-snippet" aria-label="Python code">
    <div className="playground-panel-head"><h2><CodeXml size={17} aria-hidden="true" />Python</h2>
      <button className="button secondary" type="button" onClick={copy}>{copied === code ? <Check size={15} /> : <Clipboard size={15} />}{copied === code ? "Copied" : "Copy"}</button>
    </div>
    {error && <p className="playground-hint" role="status">Clipboard unavailable. You can select and copy the code.</p>}
    <pre className="docs-code" tabIndex={0}><code><PythonCode code={code} /></code></pre>
  </section>;
}

