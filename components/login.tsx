"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { message, response } from "@/lib/client";

export function LoginForm({ expired }: { expired: boolean }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const password = new FormData(event.currentTarget).get("password");
    try {
      await response("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      window.location.replace("/");
    } catch (cause) {
      setError(message(cause));
      setBusy(false);
    }
  }
  return <form onSubmit={submit} className="login-form">
    {expired && !error && <p className="feedback">Your session expired. Sign in again to continue.</p>}
    <label htmlFor="password">Dashboard password</label>
    <div className="password-wrap">
      <input id="password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" required placeholder="Enter password" />
      <button className="icon-button" type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
    </div>
    {error && <p className="feedback error" role="alert">{error}</p>}
    <button className="button primary login-submit" disabled={busy}>{busy ? "Signing in" : "Sign in"} {busy ? <LoaderCircle size={17} className="spin" /> : <ArrowRight size={17} />}</button>
  </form>;
}

