"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AutomationRunLine, BoardAutomationEffect } from "@/types/automation-effects";

/**
 * A row an automation is about to move: "When Status changes to Done, wait 3 seconds, move the
 * item to Completed". Shown as a "Moving to Completed" pill with a countdown until the move lands.
 */
export type PendingAutomationMove = {
  delayed_run_id: number;
  run_uuid: string | null;
  item_id: number;
  automation_name: string | null;
  target_group_name: string;
  target_group_color: string | null;
  /** Epoch ms, read against the server clock skew measured when the entry arrived. */
  started_at: number;
  run_at: number;
  /** Set off by the viewer's own change, so the move gets an "Automation ran" card when it lands. */
  is_own: boolean;
};

/**
 * The run lines of an effect worth an "Automation ran" card: a short wait that just started is
 * left out, its row already shows where the item is going and in how long.
 */
export function automationToastRuns(effect: BoardAutomationEffect): AutomationRunLine[] {
  const scheduled_uuids = new Set(effect.scheduled.map((entry) => entry.run_uuid));
  return effect.runs.filter((run) => !(run.action_type === "wait" && scheduled_uuids.has(run.run_uuid)));
}

/**
 * How long past its due time a pill stays without news, the queue may be a moment late. After that
 * it goes away by itself: the scheduler still moves the item, the board then reloads the row.
 */
const STALE_GRACE_MS = 8000;

/**
 * Follows the short "wait, then move" runs of one board from the automation effects: adds the
 * pills the API announces in `scheduled`, drops them when a run is `cancelled` or its move arrives
 * (a run line with the same `run_uuid`), and forgets them shortly past their due time.
 *
 * `applyEffect` returns the run lines that finished one of the viewer's own pending moves, so the
 * board can show them in the "Automation ran" stack like an instant automation.
 */
export function usePendingAutomationMoves() {
  const [moves, setMoves] = useState<Record<string, PendingAutomationMove>>({});
  const moves_ref = useRef(moves);
  moves_ref.current = moves;

  const applyEffect = useCallback((effect: BoardAutomationEffect): AutomationRunLine[] => {
    const current = moves_ref.current;
    const next = { ...current };
    let is_changed = false;

    const finished_uuids = new Set(effect.runs.map((run) => run.run_uuid).filter((uuid): uuid is string => Boolean(uuid)));
    const own_finished: AutomationRunLine[] = [];
    for (const [row_id, move] of Object.entries(current)) {
      if (move.run_uuid && finished_uuids.has(move.run_uuid)) {
        if (move.is_own) own_finished.push(...effect.runs.filter((run) => run.run_uuid === move.run_uuid && run.action_type !== "wait"));
        delete next[row_id];
        is_changed = true;
      }
    }

    const cancelled_ids = new Set(effect.cancelled.map((entry) => entry.delayed_run_id));
    for (const [row_id, move] of Object.entries(next)) {
      if (cancelled_ids.has(move.delayed_run_id)) {
        delete next[row_id];
        is_changed = true;
      }
    }

    const now = Date.now();
    for (const entry of effect.scheduled) {
      if (entry.action_type !== "move_to_group" || !entry.target_group_name || cancelled_ids.has(entry.delayed_run_id)) continue;
      const started_at = Date.parse(entry.started_at);
      const run_at = Date.parse(entry.run_at);
      if (!Number.isFinite(started_at) || !Number.isFinite(run_at)) continue;
      // The server clock may differ from this one: keep the length of the wait, count it from now.
      const duration_ms = Math.max(0, run_at - started_at);
      next[String(entry.item_id)] = {
        delayed_run_id: entry.delayed_run_id,
        run_uuid: entry.run_uuid,
        item_id: entry.item_id,
        automation_name: entry.automation_name,
        target_group_name: entry.target_group_name,
        target_group_color: entry.target_group_color,
        started_at: now,
        run_at: now + duration_ms,
        is_own: effect.source === "self",
      };
      is_changed = true;
    }

    if (is_changed) {
      moves_ref.current = next;
      setMoves(next);
    }
    return own_finished;
  }, []);

  // Stale pills go away by themselves, one timer for the next one due.
  useEffect(() => {
    const entries = Object.values(moves);
    if (entries.length === 0) return;
    const next_expiry = Math.min(...entries.map((move) => move.run_at + STALE_GRACE_MS));
    const timer = setTimeout(() => {
      const now = Date.now();
      const next = Object.fromEntries(Object.entries(moves_ref.current).filter(([, move]) => move.run_at + STALE_GRACE_MS > now));
      moves_ref.current = next;
      setMoves(next);
    }, Math.max(0, next_expiry - Date.now()));
    return () => clearTimeout(timer);
  }, [moves]);

  const is_empty = Object.keys(moves).length === 0;
  return useMemo(() => ({ moves, is_empty, applyEffect }), [moves, is_empty, applyEffect]);
}
