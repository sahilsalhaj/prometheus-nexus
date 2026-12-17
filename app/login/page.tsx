import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { LoginForm } from "@/components/login";
import { sessionExpiry } from "@/lib/server/session";
import { ShieldCheck } from "lucide-react";

export const metadata = { title: "Administrator sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  if (await sessionExpiry()) redirect("/");
  const { expired } = await searchParams;
  return <main className="login-screen">
    <section className="login-visual">
      <div className="login-grid" aria-hidden="true" />
      <div className="login-orbit" aria-hidden="true"><i /><i /><i /><i /></div>
      <Brand />
      <div className="login-caption"><span className="eyebrow"><span className="status-dot violet" /> INFERENCE CONTROL PLANE</span><h1>Prometheus<br />AI Server</h1><p>Monitor inference, manage access, and see how your server is performing.</p></div>
    </section>
    <section className="login-content">
      <div className="login-card">
        <div className="mobile-brand"><Brand /></div>
        <span className="section-icon"><ShieldCheck size={21} /></span>
        <h2>Administrator sign in</h2>
        <p>Enter your dashboard password to continue.</p>
        <LoginForm expired={expired === "1"} />
      </div>
    </section>
  </main>;
}

