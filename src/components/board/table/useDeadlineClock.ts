"use client";

import { useSyncExternalStore } from "react";

/*
 * One shared clock for every Deadline mode icon on screen. A single interval ticks once a minute
 * (and again whenever the tab regains focus) so countdown pies move on and turn overdue without
 * a refresh, however many date cells are mounted.
 */

const TICK_MS = 60_000;

let now_ms = Date.now();
const listeners = new Set<() => void>();
let interval_id: ReturnType<typeof setInterval> | null = null;

function tick() {
  now_ms = Date.now();
  listeners.forEach((listener) => listener());
}

function onVisibility() {
  if (document.visibilityState === "visible") tick();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    now_ms = Date.now();
    interval_id = setInterval(tick, TICK_MS);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", onVisibility);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (interval_id !== null) clearInterval(interval_id);
      interval_id = null;
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", onVisibility);
    }
  };
}

const getSnapshot = () => now_ms;

/** The current time in ms, refreshed every minute and on tab focus. */
export function useDeadlineClock(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
