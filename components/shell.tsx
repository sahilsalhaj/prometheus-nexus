"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Activity, BookOpen, ChevronDown, ChevronsLeft, ChevronsRight, CircleHelp, Gauge, KeyRound, LogOut, Menu, RefreshCw, Terminal, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Brand } from "@/components/brand";
import { LiveProvider, TelemetryProvider, useLive, useTelemetry } from "@/components/live";
import { PlaygroundCredentials } from "@/components/playground-credentials";
import { AmbientParticles } from "@/components/ambient-particles";
import { message, response, serviceReadiness } from "@/lib/client";

const menu = [
  { href: "/", label: "Overview", icon: Gauge },
  { href: "/api-keys", label: "API Keys", icon: KeyRound },
  { href: "/playground", label: "Playground", icon: Terminal },
  { href: "/docs", label: "Docs", icon: BookOpen },
];

const OverviewIntroContext = createContext({ introComplete: false, completeIntro: () => {} });
export const useOverviewIntro = () => useContext(OverviewIntroContext);

export function Shell({ children, expiry }: { children: ReactNode; expiry: number }) {
  useEffect(() => {
    const expire = () => { if (Date.now() >= expiry) window.location.replace("/login?expired=1"); };
    const timer = setTimeout(expire, Math.max(0, expiry - Date.now()));
    window.addEventListener("focus", expire);
    return () => { clearTimeout(timer); window.removeEventListener("focus", expire); };
  }, [expiry]);
  return <MotionConfig reducedMotion="user"><LiveProvider><TelemetryProvider><PlaygroundCredentials><Frame>{children}</Frame></PlaygroundCredentials></TelemetryProvider></LiveProvider></MotionConfig>;
}

function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const page = menu.find(item => item.href === pathname) ?? menu[0];
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [introComplete, setIntroComplete] = useState(false);
  const completeIntro = useCallback(() => setIntroComplete(true), []);
  const adminButton = useRef<HTMLButtonElement>(null);
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const { state, emit } = useLive();
  const telemetry = useTelemetry();
  const ready = Object.values(serviceReadiness(telemetry.data?.health)).every(value => value === true);
  const connection = telemetry.error ? "Unavailable" : !telemetry.data ? "Connecting" : ready ? "Operational" : "Degraded";

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMobile(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);

  async function logout() {
    setLogoutError("");
    setLoggingOut(true);
    try {
      await response("/api/auth/logout", { method: "POST" });
      window.location.replace("/login");
    } catch (error) { setLogoutError(message(error)); setLoggingOut(false); }
  }

  return <div className={`shell ${collapsed ? "collapsed" : ""} ${mobile ? "menu-open" : ""}`}>
    <a className="skip-link" href="#main">Skip to content</a>
    <button className="mobile-scrim" type="button" tabIndex={-1} onClick={() => setMobile(false)} aria-label="Close navigation" />
    <aside className="sidebar" id="sidebar" aria-label="Administration">
      <div className="sidebar-brand"><Brand compact={collapsed && !mobile} /><button className="icon-button mobile-close" type="button" onClick={() => setMobile(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <div className="sidebar-body">
        <div className="nav-heading">WORKSPACE</div>
        <nav className="nav" aria-label="Workspace">
          {menu.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} aria-label={label} title={label} onClick={() => setMobile(false)}><Icon size={18} /><span>{label}</span></Link>)}
        </nav>
      </div>
      <div className="sidebar-bottom">
        <div className="backend-box" title={`Backend ${connection.toLowerCase()}`}>
          <span className="backend-icon"><Activity size={16} /></span>
          <div><span>Prometheus backend</span><small><span className={`status-dot ${connection === "Operational" ? "green" : connection === "Connecting" ? "violet" : "amber"}`} />{connection}</small></div>
        </div>
        <button type="button" className="collapse-control" onClick={() => setCollapsed(!collapsed)} aria-expanded={!collapsed} aria-controls="sidebar" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? <ChevronsRight size={17} /> : <ChevronsLeft size={17} />}<span>Collapse sidebar</span></button>
      </div>
    </aside>

    <div className="main-column">
      <AmbientParticles />
      <header className="topbar">
        <div className="breadcrumb"><button type="button" className="icon-button mobile-toggle" aria-expanded={mobile} aria-controls="sidebar" aria-label="Open navigation" onClick={() => setMobile(!mobile)}><Menu size={20} /></button><span className="breadcrumb-root">Workspace</span><span className="breadcrumb-separator">/</span><strong>{page.label}</strong></div>
        <div className="top-actions">
          <div className="top-sync">
            <span className="top-status" role="status"><span className={`status-dot ${connection === "Operational" ? "green" : connection === "Connecting" ? "violet" : "amber"}`} />{connection}</span>
            <span className="last-updated" title="Last successful telemetry sync">{telemetry.updated ? `Updated ${new Date(telemetry.updated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "Awaiting sync"}</span>
          </div>
          <button className="icon-button refresh" type="button" aria-label="Refresh dashboard" title="Refresh dashboard" onClick={() => emit("refresh")}><RefreshCw size={16} className={telemetry.pending ? "spin" : undefined} /></button>
          <div className="admin-menu" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setAdminOpen(false); }}
            onKeyDown={event => { if (event.key === "Escape" && adminOpen) { setAdminOpen(false); adminButton.current?.focus(); } }}>
            <button type="button" className="admin-toggle" ref={adminButton} aria-label="Administrator menu" aria-expanded={adminOpen} onClick={() => setAdminOpen(!adminOpen)}><span className="avatar">A</span><span className="admin-label">Admin</span><ChevronDown size={13} /></button>
            {adminOpen && <div className="admin-popover"><div className="admin-popover-title">Administrator</div><button type="button" disabled={loggingOut} onClick={logout}><LogOut size={16} />{loggingOut ? "Signing out…" : "Sign out"}</button>{logoutError && <p className="menu-error" role="alert">{logoutError}</p>}</div>}
          </div>
        </div>
      </header>
      <main id="main" className="main" tabIndex={-1}>
        <OverviewIntroContext.Provider value={{ introComplete, completeIntro }}>
          <AnimatePresence mode="wait" initial={false}><motion.div key={pathname} initial={{ opacity: 0, y: 9 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: .23, ease: [.22, 1, .36, 1] }}>{children}</motion.div></AnimatePresence>
        </OverviewIntroContext.Provider>
      </main>
      <footer className="footer"><span>Prometheus AI Server</span><span title="Connection to the Prometheus event stream"><CircleHelp size={13} />{state === "live" ? "Live events connected" : state === "polling" ? "Polling fallback" : "Connecting to live events"}</span></footer>
    </div>
  </div>;
}

