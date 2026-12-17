"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, message } from "@/lib/client";
import { EVENTS, type LiveEvent, type Telemetry } from "@/lib/contract";

type Subscriber = (event: LiveEvent) => void;
const LiveContext = createContext({ state: "connecting", emit: (_event: LiveEvent) => {}, subscribe: (_fn: Subscriber) => () => {} });

export function LiveProvider({ children }: { children: ReactNode }) {
  const listeners = useRef(new Set<Subscriber>());
  const [state, setState] = useState("connecting");
  const emit = useCallback((event: LiveEvent) => listeners.current.forEach(fn => fn(event)), []);
  const subscribe = useCallback((fn: Subscriber) => {
    listeners.current.add(fn);
    return () => { listeners.current.delete(fn); };
  }, []);

  useEffect(() => {
    let socket: EventSource;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let connected = false;
    let failures = false;
    function connect() {
      socket = new EventSource("/api/prometheus/admin/events");
      socket.onopen = () => {
        const refresh = connected || failures;
        connected = true;
        attempts = 0;
        setState("live");
        if (refresh) emit("reconnected");
      };
      for (const name of EVENTS) socket.addEventListener(name, () => emit(name));
      socket.onerror = () => {
        socket.close();
        failures = true;
        setState("polling");
        const delay = Math.min(60_000, 2000 * 2 ** Math.min(attempts++, 5));
        timer = setTimeout(connect, delay + Math.random() * 750);
      };
    }
    connect();
    return () => { socket.close(); clearTimeout(timer); };
  }, [emit]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") emit(state === "live" ? "sample" : "poll");
    }, state === "live" ? 15_000 : 30_000);
    return () => clearInterval(timer);
  }, [emit, state]);

  return <LiveContext.Provider value={{ state, emit, subscribe }}>{children}</LiveContext.Provider>;
}
export const useLive = () => useContext(LiveContext);

type Resource<T> = { data?: T; error?: string; pending: boolean; updated?: number; reload: () => void };
export function useResource<T>(path: string | null, events: readonly LiveEvent[] = [], delay = 350, loader?: (path: string, signal: AbortSignal) => Promise<T>): Resource<T> {
  const { subscribe } = useLive();
  const [snapshot, setSnapshot] = useState<Omit<Resource<T>, "reload"> & { path: string | null }>({ path, pending: !!path });
  const refresh = useRef<() => void>(() => {});
  const eventKey = events.join(",");
  useEffect(() => {
    if (!path) return;
    const endpoint = path;
    const controller = new AbortController();
    const accepts = new Set(eventKey.split(","));
    let timer: ReturnType<typeof setTimeout>;
    let busy = false;
    let dirty = false;
    let scheduled = false;
    let retryAt = 0;

    async function load() {
      scheduled = false;
      if (controller.signal.aborted) return;
      if (busy) { dirty = true; return; }
      if (Date.now() < retryAt) { schedule(retryAt - Date.now()); return; }
      busy = true;
      setSnapshot(previous => previous.path === endpoint ? { ...previous, pending: true } : { path: endpoint, pending: true });
      try {
        const data = await (loader ? loader(endpoint, controller.signal) : api<T>(endpoint, { signal: controller.signal }));
        if (!controller.signal.aborted) setSnapshot({ path: endpoint, data, updated: Date.now(), pending: false });
      } catch (error) {
        if (error instanceof ApiError && error.status === 429) retryAt = Date.now() + (error.retryAfter || 15) * 1000;
        if (!controller.signal.aborted) setSnapshot(previous => ({ ...previous, path: endpoint, error: message(error), pending: false }));
      } finally {
        busy = false;
        if (dirty) { dirty = false; schedule(); }
      }
    }

    function schedule(wait = delay) {
      if (scheduled || controller.signal.aborted) return;
      scheduled = true;
      timer = setTimeout(load, wait);
    }

    refresh.current = () => schedule(0);
    const unsubscribe = subscribe(event => {
      if (event === "refresh" || event === "reconnected" || event === "resync" || accepts.has(event)) schedule(event === "refresh" ? 0 : undefined);
    });
    void load();
    return () => { controller.abort(); unsubscribe(); clearTimeout(timer); refresh.current = () => {}; };
  }, [path, eventKey, subscribe, delay, loader]);
  const visible = snapshot.path === path ? snapshot : { pending: !!path };
  return { ...visible, reload: () => refresh.current() };
}

export const healthEvents = ["health_changed", "request_started", "request_completed", "request_failed", "request_cancelled", "model_loaded", "model_unloaded", "operation_updated", "sample", "poll"] as const;
export const requestEvents = ["request_completed", "request_failed", "request_cancelled", "poll"] as const;
export const keyEvents = ["key_created", "key_revoked"] as const;
const TelemetryContext = createContext<Resource<Telemetry>>({ pending: true, reload: () => {} });
export function TelemetryProvider({ children }: { children: ReactNode }) {
  const telemetry = useResource<Telemetry>("admin/telemetry", healthEvents, 1250);
  return <TelemetryContext.Provider value={telemetry}>{children}</TelemetryContext.Provider>;
}
export const useTelemetry = () => useContext(TelemetryContext);

