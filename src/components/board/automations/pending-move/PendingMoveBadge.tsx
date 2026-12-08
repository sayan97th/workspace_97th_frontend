"use client";

import { createContext, useContext, useEffect, useState, type CSSProperties } from "react";
import type { PendingAutomationMove } from "./usePendingAutomationMoves";
import "./pending-move.scss";

const PendingMoveContext = createContext<Record<string, PendingAutomationMove> | null>(null);

export const PendingMoveProvider = PendingMoveContext.Provider;

/** The automation move a row is waiting on, or null. */
export function usePendingMove(row_id: string): PendingAutomationMove | null {
  return useContext(PendingMoveContext)?.[row_id] ?? null;
}

/** Whole seconds left, ticking while the wait runs. */
function useSecondsLeft(run_at: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (now >= run_at) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(250, run_at - now));
    return () => clearTimeout(timer);
  }, [now, run_at]);
  return Math.max(0, Math.ceil((run_at - now) / 1000));
}

function moveStyle(move: PendingAutomationMove): CSSProperties {
  const duration_ms = Math.max(1, move.run_at - move.started_at);
  const elapsed_ms = Math.min(duration_ms, Math.max(0, Date.now() - move.started_at));
  return {
    "--pending-move-color": move.target_group_color || "var(--color-boardtree-accent)",
    "--pending-move-duration": `${duration_ms}ms`,
    "--pending-move-delay": `-${elapsed_ms}ms`,
  } as CSSProperties;
}

/** The pill next to the item name: where the automation is about to move it, and in how long. */
export function PendingMoveBadge({ move }: { move: PendingAutomationMove }) {
  const seconds_left = useSecondsLeft(move.run_at);
  const title = `${move.automation_name ? `${move.automation_name}: ` : ""}moves to ${move.target_group_name}${seconds_left > 0 ? ` in ${seconds_left}s` : ""}`;

  return (
    <span className="pending-move-badge" style={moveStyle(move)} title={title} role="status" aria-live="polite">
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        <path d="M2.5 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="pending-move-badge__dot" aria-hidden="true" />
      <span className="pending-move-badge__label">{move.target_group_name}</span>
      <span className="pending-move-badge__count">{seconds_left > 0 ? `${seconds_left}s` : "now"}</span>
    </span>
  );
}

/** A thin line along the bottom of the row, in the destination group's color, running down with the wait. */
export function PendingMoveTimerLine({ move }: { move: PendingAutomationMove }) {
  return (
    <div key={move.delayed_run_id} className="pending-move-timer" style={moveStyle(move)} aria-hidden="true">
      <span className="pending-move-timer__line" />
    </div>
  );
}
