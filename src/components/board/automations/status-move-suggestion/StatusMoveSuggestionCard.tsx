"use client";

import { ArrowRight, Loader2, Timer, X, Zap } from "lucide-react";
import { useEffect } from "react";
import { STATUS_MOVE_SUGGESTION_WAIT_SECONDS, type StatusMovePair, type StatusMoveSuggestion } from "./statusMoveSuggestion";
import "./status-move-suggestion.scss";

/** How long the card waits for an answer before leaving by itself, hovering pauses it. */
export const SUGGESTION_DURATION_MS = 12000;

type StatusMoveSuggestionCardProps = {
  suggestion: StatusMoveSuggestion;
  is_saving: boolean;
  /** `include_others` also connects every other label that has a group of its name. */
  onTurnOn: (include_others: boolean) => void;
  /** Never offer this label again on this board. */
  onDismiss: () => void;
  /** Leaves without an answer, the label may be offered again later. */
  onTimeout: () => void;
};

function FlowRow({ pair, is_compact = false }: { pair: StatusMovePair; is_compact?: boolean }) {
  return (
    <div className={`status-move-suggestion__flow${is_compact ? " status-move-suggestion__flow--compact" : ""}`}>
      <span className="status-move-suggestion__status" style={{ backgroundColor: pair.option_color }} title={pair.option_label}>
        {pair.option_label}
      </span>
      <span className="status-move-suggestion__wait" aria-label={`after ${STATUS_MOVE_SUGGESTION_WAIT_SECONDS} seconds`}>
        <ArrowRight size={12} strokeWidth={2.4} aria-hidden />
        {!is_compact && (
          <>
            <Timer size={11} strokeWidth={2.4} aria-hidden />
            {STATUS_MOVE_SUGGESTION_WAIT_SECONDS}s
          </>
        )}
      </span>
      <span className="status-move-suggestion__group" style={{ ["--group-color" as string]: pair.group_color }} title={pair.group_label}>
        {pair.group_label}
      </span>
    </div>
  );
}

export default function StatusMoveSuggestionCard({ suggestion, is_saving, onTurnOn, onDismiss, onTimeout }: StatusMoveSuggestionCardProps) {
  const other_count = suggestion.other_pairs.length;

  // Without motion the countdown bar does not animate, so a plain timer closes the card instead.
  useEffect(() => {
    if (is_saving) return;
    if (typeof window === "undefined" || !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(onTimeout, SUGGESTION_DURATION_MS);
    return () => clearTimeout(timer);
  }, [is_saving, onTimeout]);

  return (
    <div className="status-move-suggestion" role="region" aria-label="Automation suggestion">
      <div
        key={`${suggestion.column_id}:${suggestion.pair.option_id}:${suggestion.item_id}`}
        className={`status-move-suggestion__card${is_saving ? " is-saving" : ""}`}
        role="status"
        aria-live="polite"
        style={{ ["--toast-duration" as string]: `${SUGGESTION_DURATION_MS}ms` }}
      >
        <span className="status-move-suggestion__badge" aria-hidden>
          <Zap size={16} strokeWidth={2.4} />
        </span>

        <div className="status-move-suggestion__body">
          <div className="status-move-suggestion__eyebrow">
            <span>Automation</span>
            <span className="status-move-suggestion__dot" aria-hidden />
            <span>{suggestion.column_title}</span>
          </div>
          <p className="status-move-suggestion__title">Move to &ldquo;{suggestion.pair.group_label}&rdquo; automatically?</p>

          <FlowRow pair={suggestion.pair} />

          {other_count > 0 && (
            <div className="status-move-suggestion__others" aria-label="Other statuses with a matching group">
              {suggestion.other_pairs.slice(0, 3).map((pair) => (
                <FlowRow key={pair.option_id} pair={pair} is_compact />
              ))}
              {other_count > 3 && <span className="status-move-suggestion__more">+{other_count - 3}</span>}
            </div>
          )}

          <div className="status-move-suggestion__actions">
            <button type="button" className="status-move-suggestion__action status-move-suggestion__action--primary" disabled={is_saving} onClick={() => onTurnOn(false)}>
              {is_saving ? <Loader2 size={14} className="status-move-suggestion__spin" aria-hidden /> : null}
              Turn on
            </button>
            {other_count > 0 && (
              <button type="button" className="status-move-suggestion__action" disabled={is_saving} onClick={() => onTurnOn(true)}>
                Turn on all {other_count + 1}
              </button>
            )}
            <button type="button" className="status-move-suggestion__action" disabled={is_saving} onClick={onDismiss}>
              Not now
            </button>
          </div>
        </div>

        <button type="button" className="status-move-suggestion__close" aria-label="Close" disabled={is_saving} onClick={onTimeout}>
          <X size={15} aria-hidden />
        </button>

        {!is_saving && <span className="status-move-suggestion__progress" aria-hidden onAnimationEnd={onTimeout} />}
      </div>
    </div>
  );
}
