"use client";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import EmojiPalette from "./EmojiPalette";
import { recordReactionUsage } from "./reactionFrequency";
import type { ReactionSource } from "./reactionPeople";
import "./reactions-people-card.scss";
import "./quick-reaction-bar.scss";

/** monday's quick lineup. The thumbs up is the Like itself, so likes and reactions read as one control. */
const LIKE_EMOJI = "👍";
const QUICK_REACTIONS: { emoji: string; label: string }[] = [
  { emoji: LIKE_EMOJI, label: "Like" },
  { emoji: "👏", label: "Clap" },
  { emoji: "🙏", label: "Thank you" },
  { emoji: "❤️", label: "Love" },
  { emoji: "😃", label: "Happy" },
  { emoji: "✅", label: "Done" },
];

const BAR_GAP = 6;
const VIEWPORT_MARGIN = 8;

type BarPosition = { top: number; left: number; placement: "above" | "below" };

export type QuickReactionBarProps = {
  /** The update or reply being reacted to, for the picked state of each emoji. */
  entry: ReactionSource;
  /** The button the bar rises from. Pressing it is left to its own click handler. */
  anchor_el: HTMLElement | null;
  is_open: boolean;
  onClose: () => void;
  onToggleLike: () => void;
  onToggleReaction: (emoji: string) => void;
  /** Moves keyboard focus to the first emoji once open, for a bar opened from the keyboard. */
  focus_on_open?: boolean;
  /** Hover wiring, so a bar opened by hovering its trigger stays open while the pointer is on it. */
  onPointerEnter?: () => void;
  onPointerLeave?: (event: React.PointerEvent) => void;
};

/**
 * The small bar of quick reactions shared by every "react" entry point
 * (the Like button and the "+" next to reaction pills): six emoji, the
 * current user's own ones highlighted, and a "+" for the full picker.
 * Portaled to the body, above its anchor or below it near the top edge.
 */
const QuickReactionBar: React.FC<QuickReactionBarProps> = ({
  entry,
  anchor_el,
  is_open,
  onClose,
  onToggleLike,
  onToggleReaction,
  focus_on_open = false,
  onPointerEnter,
  onPointerLeave,
}) => {
  const bar_ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<BarPosition | null>(null);
  const [picker_anchor, setPickerAnchor] = useState<HTMLElement | null>(null);
  // Read inside listeners, so they never act on a stale close handler.
  const on_close_ref = useRef(onClose);
  useEffect(() => {
    on_close_ref.current = onClose;
  }, [onClose]);

  // A stale spot from the last opening is replaced here, before the browser paints.
  useLayoutEffect(() => {
    if (!is_open || !anchor_el) return;
    const placeBar = () => {
      const bar = bar_ref.current;
      if (!bar) return;
      const anchor = anchor_el.getBoundingClientRect();
      const fits_above = anchor.top - bar.offsetHeight - BAR_GAP >= VIEWPORT_MARGIN;
      const max_left = window.innerWidth - bar.offsetWidth - VIEWPORT_MARGIN;
      setPosition({
        top: fits_above ? anchor.top - bar.offsetHeight - BAR_GAP : anchor.bottom + BAR_GAP,
        left: Math.max(VIEWPORT_MARGIN, Math.min(anchor.left - 4, max_left)),
        placement: fits_above ? "above" : "below",
      });
    };
    placeBar();
    window.addEventListener("resize", placeBar);
    window.addEventListener("scroll", placeBar, true);
    return () => {
      window.removeEventListener("resize", placeBar);
      window.removeEventListener("scroll", placeBar, true);
    };
  }, [is_open, anchor_el]);

  useEffect(() => {
    if (!is_open || !focus_on_open) return;
    const frame = requestAnimationFrame(() => bar_ref.current?.querySelector<HTMLButtonElement>("button")?.focus());
    return () => cancelAnimationFrame(frame);
  }, [is_open, focus_on_open]);

  // A tap or click anywhere else closes it, Escape too (focus goes back to the anchor).
  useEffect(() => {
    if (!is_open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (anchor_el?.contains(target) || bar_ref.current?.contains(target)) return;
      on_close_ref.current();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      on_close_ref.current();
      anchor_el?.focus();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [is_open, anchor_el]);

  const isPicked = (emoji: string): boolean =>
    emoji === LIKE_EMOJI ? entry.liked_by_me : entry.reactions.some((reaction) => reaction.emoji === emoji && reaction.reacted_by_me);

  const pick = (emoji: string) => {
    onClose();
    if (emoji === LIKE_EMOJI) {
      onToggleLike();
      return;
    }
    recordReactionUsage(emoji);
    onToggleReaction(emoji);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const buttons = Array.from(bar_ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowRight" ? 1 : -1;
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
    event.preventDefault();
  };

  return (
    <>
      {is_open &&
        createPortal(
          <div
            ref={bar_ref}
            role="toolbar"
            aria-label="Reactions"
            data-floating-layer
            data-placement={position?.placement ?? "above"}
            className="quick-reaction-bar"
            style={position ? { top: position.top, left: position.left } : { top: -9999, left: -9999, visibility: "hidden" }}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            onKeyDown={handleKeyDown}
          >
            {QUICK_REACTIONS.map(({ emoji, label }, index) => {
              const is_picked = isPicked(emoji);
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => pick(emoji)}
                  aria-label={is_picked ? `Remove ${label}` : label}
                  aria-pressed={is_picked}
                  title={label}
                  data-picked={is_picked || undefined}
                  className="quick-reaction-bar__emoji"
                  style={{ "--qr-index": index } as React.CSSProperties}
                >
                  <span aria-hidden="true">{emoji}</span>
                </button>
              );
            })}
            <span className="quick-reaction-bar__divider" aria-hidden="true" />
            <button
              type="button"
              onClick={() => {
                onClose();
                setPickerAnchor(anchor_el);
              }}
              aria-label="More reactions"
              title="More reactions"
              className="quick-reaction-bar__more"
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <circle cx="9" cy="9" r="7.25" stroke="currentColor" strokeWidth="1.4" />
                <path d="M9 5.8v6.4M5.8 9h6.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
          </div>,
          document.body
        )}
      <EmojiPalette anchor_el={picker_anchor} is_open={picker_anchor !== null} onClose={() => setPickerAnchor(null)} onPick={pick} mode="insert" />
    </>
  );
};

export default QuickReactionBar;
