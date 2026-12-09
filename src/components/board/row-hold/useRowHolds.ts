"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BoardRowHold } from "../toolbar/types";

/** A new row stays visible this long before the filters can hide it, so the creator has time to fill it in. */
export const ROW_HOLD_CREATED_MS = 15000;
/** An edited row waits this long before the filters hide it or the sort moves it. */
export const ROW_HOLD_EDITED_MS = 2000;
/** The least time left once a paused hold resumes, so a row never vanishes the moment the pointer leaves it. */
export const ROW_HOLD_RESUME_MIN_MS = 1500;

export type RowHoldReason = "created" | "edited";

export type RowHoldEntry = BoardRowHold & {
  reason: RowHoldReason;
  /** Length of the current countdown, what the row's timer line depletes over. */
  duration_ms: number;
  /** When the hold ends, while it runs. */
  expires_at: number;
  /** Time left while the hold is paused (the row is being worked on), null while it runs. */
  paused_remaining_ms: number | null;
  /** Kept on purpose ("Keep" on the row's pill): the hold stays paused until it is released or unpinned. */
  is_pinned: boolean;
};

export type UseRowHoldsOptions = {
  /** Runs for every hold that ran out, with how it started. */
  onExpire?: (row_id: string, entry: RowHoldEntry) => void;
};

export type RowHoldsApi = {
  entries: Record<string, RowHoldEntry>;
  /** The slots the toolbar keeps, only rebuilt when a hold starts or ends (never on pause or resume). */
  row_holds: ReadonlyMap<string, BoardRowHold>;
  holdRow: (row_id: string, reason: RowHoldReason, slot: BoardRowHold) => void;
  releaseRow: (row_id: string) => void;
  pauseRow: (row_id: string) => void;
  resumeRow: (row_id: string) => void;
  /** Keeps a held row visible until it is unpinned, however long that takes. */
  pinRow: (row_id: string) => void;
  /** Lets a kept row's countdown run again, from a fresh full length. */
  unpinRow: (row_id: string) => void;
};

const remainingOf = (entry: RowHoldEntry, now: number) => entry.paused_remaining_ms ?? Math.max(0, entry.expires_at - now);

/**
 * Rows held in place for a moment after they are created or edited, like monday.com: a new item stays on a
 * filtered board long enough to be assigned, and an edited one moves to its sorted place a second later instead
 * of jumping away under the cursor. A hold pauses while its row is being worked on (see `ItemRow`).
 */
export function useRowHolds({ onExpire }: UseRowHoldsOptions = {}): RowHoldsApi {
  const [entries, setEntries] = useState<Record<string, RowHoldEntry>>({});
  const entries_ref = useRef(entries);
  entries_ref.current = entries;
  const on_expire_ref = useRef(onExpire);
  on_expire_ref.current = onExpire;

  const holdRow = useCallback((row_id: string, reason: RowHoldReason, slot: BoardRowHold) => {
    const duration_ms = reason === "created" ? ROW_HOLD_CREATED_MS : ROW_HOLD_EDITED_MS;
    setEntries((current) => {
      const now = Date.now();
      const existing = current[row_id];
      if (!existing) {
        return {
          ...current,
          [row_id]: { ...slot, reason, duration_ms, expires_at: now + duration_ms, paused_remaining_ms: null, is_pinned: false },
        };
      }
      // Another edit on a held row restarts its countdown but keeps its first slot, so it never jumps mid hold.
      const next_ms = Math.max(remainingOf(existing, now), duration_ms);
      return {
        ...current,
        [row_id]: {
          ...existing,
          duration_ms: next_ms,
          expires_at: now + next_ms,
          paused_remaining_ms: existing.paused_remaining_ms === null ? null : next_ms,
        },
      };
    });
  }, []);

  const releaseRow = useCallback((row_id: string) => {
    setEntries((current) => {
      if (!current[row_id]) return current;
      const next = { ...current };
      delete next[row_id];
      return next;
    });
  }, []);

  const pauseRow = useCallback((row_id: string) => {
    setEntries((current) => {
      const entry = current[row_id];
      if (!entry || entry.paused_remaining_ms !== null) return current;
      return { ...current, [row_id]: { ...entry, paused_remaining_ms: remainingOf(entry, Date.now()) } };
    });
  }, []);

  const resumeRow = useCallback((row_id: string) => {
    setEntries((current) => {
      const entry = current[row_id];
      if (!entry || entry.paused_remaining_ms === null || entry.is_pinned) return current;
      const remaining_ms = Math.max(entry.paused_remaining_ms, ROW_HOLD_RESUME_MIN_MS);
      return {
        ...current,
        [row_id]: {
          ...entry,
          duration_ms: Math.max(entry.duration_ms, remaining_ms),
          expires_at: Date.now() + remaining_ms,
          paused_remaining_ms: null,
        },
      };
    });
  }, []);

  const pinRow = useCallback((row_id: string) => {
    setEntries((current) => {
      const entry = current[row_id];
      if (!entry || entry.is_pinned) return current;
      return { ...current, [row_id]: { ...entry, is_pinned: true, paused_remaining_ms: remainingOf(entry, Date.now()) } };
    });
  }, []);

  const unpinRow = useCallback((row_id: string) => {
    setEntries((current) => {
      const entry = current[row_id];
      if (!entry || !entry.is_pinned) return current;
      const duration_ms = entry.reason === "created" ? ROW_HOLD_CREATED_MS : ROW_HOLD_EDITED_MS;
      return {
        ...current,
        [row_id]: { ...entry, is_pinned: false, duration_ms, expires_at: Date.now() + duration_ms, paused_remaining_ms: null },
      };
    });
  }, []);

  // One timer for the hold that ends first, rescheduled whenever the holds change.
  useEffect(() => {
    const running = Object.values(entries).filter((entry) => entry.paused_remaining_ms === null);
    if (!running.length) return;
    const next_expiry = Math.min(...running.map((entry) => entry.expires_at));
    const timer = window.setTimeout(() => {
      // A timer can fire a few ms early, the tolerance keeps it from finding nothing and never rescheduling.
      const now = Date.now() + 30;
      const expired = Object.entries(entries_ref.current).filter(
        ([, entry]) => entry.paused_remaining_ms === null && entry.expires_at <= now
      );
      if (!expired.length) return;
      setEntries((current) => {
        const next = { ...current };
        for (const [row_id] of expired) delete next[row_id];
        return next;
      });
      for (const [row_id, entry] of expired) on_expire_ref.current?.(row_id, entry);
    }, Math.max(0, next_expiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [entries]);

  // Keyed on the slots alone, so pausing or resuming a hold never re-derives the board's rows.
  const slots_key = Object.entries(entries)
    .map(([row_id, entry]) => `${row_id}:${entry.group_key ?? ""}:${entry.index ?? ""}`)
    .join("|");
  const row_holds = useMemo(
    () => new Map(Object.entries(entries_ref.current).map(([row_id, entry]) => [row_id, { group_key: entry.group_key, index: entry.index }])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slots_key]
  );

  return { entries, row_holds, holdRow, releaseRow, pauseRow, resumeRow, pinRow, unpinRow };
}
