"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertCircle, CircleCheck, CircleMinus, Clock3, Inbox, X } from "lucide-react";
import { motion } from "framer-motion";

type Tone = "good" | "warning" | "danger" | "muted" | "accent";
const icons = { good: CircleCheck, warning: AlertCircle, danger: AlertCircle, muted: CircleMinus, accent: Clock3 };
export function Badge({ tone = "muted", children }: { tone?: Tone; children: ReactNode }) {
  const Icon = icons[tone];
  return <span className={`badge ${tone}`}><Icon size={13} />{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty"><Inbox size={20} strokeWidth={1.6} /><span>{children}</span></div>;
}

export function Feedback({ error, retry, stale }: { error?: string; retry?: () => void; stale?: boolean }) {
  if (!error) return null;
  return <div className="feedback error" role="status"><AlertCircle size={16} /><span>{error}{stale ? " Showing last successful data." : ""}</span>{retry && <button type="button" className="text-button" onClick={retry}>Retry</button>}</div>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-label="Loading" aria-busy="true" />;
}

export function Dialog({ title, description, children, onClose, locked = false, drawer = false, closeLabel = "Close dialog" }: {
  title: string; description?: string; children: ReactNode; onClose: () => void; locked?: boolean; drawer?: boolean; closeLabel?: string;
}) {
  const id = useId();
  const element = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = element.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return <dialog ref={element} className={drawer ? "dialog drawer" : "dialog"} aria-labelledby={id} aria-describedby={description ? `${id}-description` : undefined}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!locked) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !locked) onClose(); }}>
    <motion.div className="dialog-inner" initial={drawer ? { opacity: 0, x: 24 } : { opacity: 0, y: 8, scale: .98 }} animate={{ opacity: 1, x: 0, y: 0, scale: 1 }} transition={{ duration: .18 }}>
      <div className="dialog-header"><div><h2 id={id}>{title}</h2>{description && <p id={`${id}-description`}>{description}</p>}</div>
        {!locked && <button type="button" className="icon-button" onClick={onClose} aria-label={closeLabel}><X size={19} /></button>}
      </div>
      {children}
    </motion.div>
  </dialog>;
}

