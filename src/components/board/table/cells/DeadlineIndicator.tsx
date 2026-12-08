"use client";

import { deadlineStateOf, type DeadlineState } from "../deadlineUtils";
import { useDeadlineClock } from "../useDeadlineClock";
import { useCellTooltip } from "./CellTooltip";
import "./deadline-indicator.scss";

const CENTER = 8;
const RADIUS = 6.25;

/** The filled wedge of the countdown pie, clockwise from 12 o'clock. Null when empty or full, a full pie is drawn as a disk. */
function wedgePath(fill: number): string | null {
  if (fill <= 0 || fill >= 1) return null;
  const angle = fill * 2 * Math.PI;
  const end_x = CENTER + RADIUS * Math.sin(angle);
  const end_y = CENTER - RADIUS * Math.cos(angle);
  const large_arc = fill > 0.5 ? 1 : 0;
  return `M${CENTER} ${CENTER} L${CENTER} ${CENTER - RADIUS} A${RADIUS} ${RADIUS} 0 ${large_arc} 1 ${end_x.toFixed(3)} ${end_y.toFixed(3)} Z`;
}

function PhaseGlyph({ state }: { state: DeadlineState }) {
  if (state.phase === "done") {
    return (
      <>
        <circle cx={CENTER} cy={CENTER} r={RADIUS + 0.75} className="deadline-indicator__disk" />
        <path d="M5.1 8.2 L7.1 10.2 L11 6.1" className="deadline-indicator__check" />
      </>
    );
  }
  if (state.phase === "overdue") {
    return (
      <>
        <circle cx={CENTER} cy={CENTER} r={RADIUS} className="deadline-indicator__ring" />
        <path d="M8 4.75 V8.75" className="deadline-indicator__mark" />
        <circle cx={CENTER} cy="11.1" r="0.85" className="deadline-indicator__dot" />
      </>
    );
  }
  const wedge = wedgePath(state.fill);
  return (
    <>
      <circle cx={CENTER} cy={CENTER} r={RADIUS} className="deadline-indicator__ring" />
      {state.fill >= 1 ? <circle cx={CENTER} cy={CENTER} r={RADIUS} className="deadline-indicator__wedge" /> : wedge && <path d={wedge} className="deadline-indicator__wedge" />}
    </>
  );
}

interface DeadlineIndicatorProps {
  state: DeadlineState;
  /** Who owns the deadline, from the deadline's optional People column. Listed under the state on hover. */
  owner_names?: string[];
}

/**
 * The Deadline mode icon of a Date cell, monday style: a countdown pie, a red alert once the
 * date has passed or a green check once the item is done. Hovering it names the state.
 */
export default function DeadlineIndicator({ state, owner_names = [] }: DeadlineIndicatorProps) {
  const owner_line = owner_names.length ? `Owner: ${owner_names.join(", ")}` : null;
  const { anchor_props, tooltip } = useCellTooltip<HTMLSpanElement>(
    owner_line ? (
      <span className="deadline-indicator__tip">
        <strong>{state.label}</strong>
        <span>{owner_line}</span>
      </span>
    ) : (
      state.label
    )
  );
  const aria_label = owner_line ? `${state.label}. ${owner_line}` : state.label;
  return (
    <span {...anchor_props} className="deadline-indicator" data-phase={state.phase} role="img" aria-label={aria_label}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <PhaseGlyph state={state} />
      </svg>
      {tooltip}
    </span>
  );
}

interface LiveDeadlineIndicatorProps {
  /** The Date cell value, `YYYY-MM-DD` with an optional `THH:mm`. */
  value: string;
  is_done: boolean;
  owner_names?: string[];
}

/** A `DeadlineIndicator` that keeps itself current: it re-reads the shared clock every minute. */
export function LiveDeadlineIndicator({ value, is_done, owner_names }: LiveDeadlineIndicatorProps) {
  const now_ms = useDeadlineClock();
  const state = deadlineStateOf(value, is_done, new Date(now_ms));
  return state ? <DeadlineIndicator state={state} owner_names={owner_names} /> : null;
}
