"use client";

import React, { useState } from "react";
import "./count-bubble.scss";

type CountBubbleProps = {
  count: number;
  /** Above this the bubble reads "99+". */
  max?: number;
  /** Positions the bubble on its host (the inbox button, a phone tab). */
  className?: string;
};

/** How the bubble last changed, each one plays its own short animation. */
type BubblePhase = "idle" | "enter" | "up" | "down" | "leave";

type BubbleState = {
  shown_count: number;
  phase: BubblePhase;
  /** Restarts the animation when the same phase plays twice in a row. */
  tick: number;
};

const formatCount = (count: number, max: number): string => (count > max ? `${max}+` : String(count));

/**
 * The red unread bubble of the inbox, monday.com style. It follows `count`
 * live: pops in when the first update arrives, bumps on each new one,
 * settles when one is read, and shrinks away once the inbox is clear. While
 * it leaves it keeps showing the last number instead of a "0".
 *
 * Decorative only (`aria-hidden`), the host button carries the count in its
 * accessible name.
 */
const CountBubble: React.FC<CountBubbleProps> = ({ count, max = 99, className = "" }) => {
  const [previous_count, setPreviousCount] = useState(count);
  const [state, setState] = useState<BubbleState>({ shown_count: count, phase: "idle", tick: 0 });

  // Derived during render (not in an effect), so the bubble never paints one frame with a stale number.
  if (count !== previous_count) {
    setPreviousCount(count);
    if (count > 0) {
      const phase: BubblePhase = previous_count <= 0 || state.phase === "leave" ? "enter" : count > previous_count ? "up" : "down";
      setState({ shown_count: count, phase, tick: state.tick + 1 });
    } else {
      setState({ ...state, phase: "leave", tick: state.tick + 1 });
    }
  }

  if (count <= 0 && state.phase !== "leave") return null;

  const finishAnimation = () => setState((current) => (current.phase === "idle" ? current : { ...current, phase: "idle" }));

  return (
    <span
      key={state.tick}
      className={`count-bubble count-bubble--${state.phase} ${state.shown_count > 9 ? "count-bubble--wide" : ""} ${className}`}
      onAnimationEnd={(event) => {
        // The pulse ring (`::after`) ends on its own clock, only the bubble's own animation counts.
        if (event.target === event.currentTarget && !event.pseudoElement) finishAnimation();
      }}
      aria-hidden="true"
    >
      {formatCount(state.shown_count, max)}
    </span>
  );
};

export default CountBubble;
