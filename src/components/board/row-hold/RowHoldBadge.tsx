"use client";
import type { CSSProperties } from "react";
import type { RowHoldBadgeState } from "./RowHoldContext";
import "./row-hold.scss";

const COPY = {
  filter: { label: "Filtered out", title: "Doesn't match the filters. Hides when the timer ends, hover to keep it." },
  move: { label: "Moving", title: "Moves to its sorted place when the timer ends." },
} as const;

/** The countdown as CSS variables: a negative delay starts the animation as far along as the hold already is. */
function countdownStyle({ entry }: RowHoldBadgeState): CSSProperties {
  const remaining_ms = entry.paused_remaining_ms ?? Math.max(0, entry.expires_at - Date.now());
  const elapsed_ms = Math.max(0, entry.duration_ms - remaining_ms);
  return {
    "--row-hold-duration": `${entry.duration_ms}ms`,
    "--row-hold-delay": `-${elapsed_ms}ms`,
    "--row-hold-exit-delay": `${Math.max(0, remaining_ms - 320)}ms`,
  } as CSSProperties;
}

/** Restarts the CSS countdown whenever the hold is extended, paused or resumed. */
const countdownKey = ({ entry }: RowHoldBadgeState) => `${entry.expires_at}:${entry.paused_remaining_ms ?? "run"}`;

/** The pill next to a held row's name: why it is about to change. */
export function RowHoldBadge({ hold }: { hold: RowHoldBadgeState }) {
  const copy = COPY[hold.kind];
  return (
    <span
      className="row-hold-badge"
      data-kind={hold.kind}
      data-paused={hold.entry.paused_remaining_ms !== null || undefined}
      title={copy.title}
      role="status"
    >
      {hold.kind === "filter" ? (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M2 8s2.2-4.2 6-4.2S14 8 14 8s-2.2 4.2-6 4.2S2 8 2 8z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
          <circle cx="8" cy="8" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M3 13 13 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path d="M5 2.8v10.4M2.6 5.2 5 2.8l2.4 2.4M11 13.2V2.8M8.6 10.8l2.4 2.4 2.4-2.4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      <span className="row-hold-badge__label">{copy.label}</span>
    </span>
  );
}

/**
 * Spans the whole row: a thin line along its bottom edge that runs down with the hold, and, for a row about to be
 * filtered out, a veil that fades it in the last moment before it leaves.
 */
export function RowHoldTimerLine({ hold }: { hold: RowHoldBadgeState }) {
  return (
    <div
      key={countdownKey(hold)}
      className="row-hold-timer"
      data-kind={hold.kind}
      data-paused={hold.entry.paused_remaining_ms !== null || undefined}
      style={countdownStyle(hold)}
      aria-hidden="true"
    >
      <span className="row-hold-timer__line" />
      {hold.kind === "filter" && <span className="row-hold-timer__veil" />}
    </div>
  );
}
