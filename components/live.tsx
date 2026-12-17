"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, message } from "@/lib/client";
import { EVENTS, parseQueueCounts, type LiveEvent, type QueueCounts, type Telemetry } from "@/lib/contract";

type Subscriber = (event: LiveEvent) => void;
const LiveContext = createContext({ state: "connecting", emit: (_event: LiveEvent) => {}, subscribe: (_fn: Subscriber) => () => {} });
const LiveQueueContext = createContext<QueueCounts | undefined>(undefined);

export function LiveProvider({ children }: { children: ReactNode }) {
  const listeners = useRef(new Set<Subscriber>());
  const [state, setState] = useState("connecting");
  const [queue, setQueue] = useState<QueueCounts>();
  const emit = useCallback((event: LiveEvent) => listeners.current.forEach(fn => fn(event)), []);
  const subscribe = useCallback((fn: Subscriber) => {
    listeners.current.add(fn);
    return () => { listeners.current.delete(fn); };
  }, []);

  useEffect(() => {
    let socket: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let connected = false;
    let failures = false;

    function reconnect(source: EventSource, resync = false) {
      if (socket !== source) return;
      socket = undefined;
      source.close();
      failures = true;
      setQueue(undefined);
      setState("polling");
      if (resync) emit("resync");
      const delay = resync ? 0 : Math.min(60_000, 2000 * 2 ** Math.min(attempts++, 5)) + Math.random() * 750;
      timer = setTimeout(connect, delay);
    }

    function connect() {
      const source = new EventSource("/api/prometheus/admin/events");
      socket = source;
      source.onopen = () => {
        if (socket !== source) return;
        const refresh = connected || failures;
        connected = true;
        attempts = 0;
        setState("live");
        if (refresh) emit("reconnected");
      };
      for (const name of EVENTS) source.addEventListener(name, event => {
        if (socket !== source) return;
        if (name === "queue_changed") {
          const counts = parseQueueCounts((event as MessageEvent<string>).data);
          if (counts) {
            setQueue(counts);
            emit(name);
          }
        } else if (name === "resync") reconnect(source, true);
        else emit(name);
      });
      source.onerror = () => reconnect(source);
    }
    connect();
    return () => { socket?.close(); socket = undefined; clearTimeout(timer); };
  }, [emit]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") emit(state === "live" ? "sample" : "poll");
    }, state === "live" ? 15_000 : 30_000);
    return () => clearInterval(timer);
  }, [emit, state]);

  const live = useMemo(() => ({ state, emit, subscribe }), [state, emit, subscribe]);
  return <LiveContext.Provider value={live}><LiveQueueContext.Provider value={queue}>{children}</LiveQueueContext.Provider></LiveContext.Provider>;
}
export const useLive = () => useContext(LiveContext);
export const useLiveQueue = () => useContext(LiveQueueContext);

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

