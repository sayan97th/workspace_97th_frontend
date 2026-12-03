"use client";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LikeIcon } from "@/icons/drawer-icons";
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

const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 220;
const BAR_GAP = 6;
const VIEWPORT_MARGIN = 8;

type LikeReactionButtonProps = {
  entry: ReactionSource;
  onToggleLike: () => void;
  /** Leave out where the entry takes likes only: the button then behaves as a plain Like. */
  onToggleReaction?: (emoji: string) => void;
  /** `update-card__action` on an update, `thread-reply__action` under a reply. */
  class_name: string;
  icon_size?: number;
  /** Icon and count only, no "Like" word, for the small footer under a reply bubble. */
  compact?: boolean;
};

type BarPosition = { top: number; left: number; placement: "above" | "below" };

/**
 * The single Like control of an update or reply, as in monday: a click
 * likes, and hovering (or the click itself) raises a small bar of quick
 * reactions above the button. Its "+" opens the full emoji picker.
 */
const LikeReactionButton: React.FC<LikeReactionButtonProps> = ({ entry, onToggleLike, onToggleReaction, class_name, icon_size, compact = false }) => {
  const trigger_ref = useRef<HTMLButtonElement>(null);
  const bar_ref = useRef<HTMLDivElement>(null);
  const timer_ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [is_bar_open, setIsBarOpen] = useState(false);
  const [picker_anchor, setPickerAnchor] = useState<HTMLElement | null>(null);
  const [position, setPosition] = useState<BarPosition | null>(null);
  const can_react = Boolean(onToggleReaction);
  const has_likes = entry.like_count > 0;

  const clearTimer = useCallback(() => {
    if (timer_ref.current) clearTimeout(timer_ref.current);
    timer_ref.current = null;
  }, []);

  const scheduleOpen = () => {
    clearTimer();
    if (!can_react) return;
    timer_ref.current = setTimeout(() => setIsBarOpen(true), OPEN_DELAY_MS);
  };

  const scheduleClose = () => {
    clearTimer();
    timer_ref.current = setTimeout(() => setIsBarOpen(false), CLOSE_DELAY_MS);
  };

  const closeBar = useCallback(() => {
    clearTimer();
    setIsBarOpen(false);
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  // Sits above the button, drops below it when the drawer's top edge is too close.
  useLayoutEffect(() => {
    // A stale spot from the last opening is replaced here, before the browser paints.
    if (!is_bar_open) return;
    const placeBar = () => {
      const trigger = trigger_ref.current;
      const bar = bar_ref.current;
      if (!trigger || !bar) return;
      const anchor = trigger.getBoundingClientRect();
      const bar_width = bar.offsetWidth;
      const bar_height = bar.offsetHeight;
      const fits_above = anchor.top - bar_height - BAR_GAP >= VIEWPORT_MARGIN;
      const max_left = window.innerWidth - bar_width - VIEWPORT_MARGIN;
      setPosition({
        top: fits_above ? anchor.top - bar_height - BAR_GAP : anchor.bottom + BAR_GAP,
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
  }, [is_bar_open]);

  // A tap or click anywhere else closes it, Escape too (focus goes back to the button).
  useEffect(() => {
    if (!is_bar_open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (trigger_ref.current?.contains(target) || bar_ref.current?.contains(target)) return;
      closeBar();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      closeBar();
      trigger_ref.current?.focus();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [is_bar_open, closeBar]);

  const isPicked = (emoji: string): boolean =>
    emoji === LIKE_EMOJI ? entry.liked_by_me : entry.reactions.some((reaction) => reaction.emoji === emoji && reaction.reacted_by_me);

  const pick = (emoji: string) => {
    closeBar();
    if (emoji === LIKE_EMOJI) {
      onToggleLike();
      return;
    }
    recordReactionUsage(emoji);
    onToggleReaction?.(emoji);
  };

  const handleTriggerClick = () => {
    onToggleLike();
    if (!can_react) return;
    clearTimer();
    setIsBarOpen(true);
  };

  // Arrow up (or down when it opened below) moves keyboard focus into the bar.
  const handleTriggerKeyDown = (event: React.KeyboardEvent) => {
    if (!can_react || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    clearTimer();
    setIsBarOpen(true);
    requestAnimationFrame(() => bar_ref.current?.querySelector<HTMLButtonElement>("button")?.focus());
  };

  const handleBarKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const buttons = Array.from(bar_ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = event.key === "ArrowRight" ? 1 : -1;
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
    event.preventDefault();
  };

  const like_label = `Like${has_likes ? `, ${entry.like_count}` : ""}. ${entry.liked_by_me ? "Click to remove your like." : "Click to like."}${can_react ? " Hover for more reactions." : ""}`;

  const bar =
    is_bar_open &&
    createPortal(
      <div
        ref={bar_ref}
        role="toolbar"
        aria-label="Reactions"
        data-floating-layer
        data-placement={position?.placement ?? "above"}
        className="quick-reaction-bar"
        style={position ? { top: position.top, left: position.left } : { top: -9999, left: -9999, visibility: "hidden" }}
        onPointerEnter={clearTimer}
        onPointerLeave={(event) => event.pointerType === "mouse" && scheduleClose()}
        onKeyDown={handleBarKeyDown}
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
            closeBar();
            setPickerAnchor(trigger_ref.current);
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
    );

  return (
    <>
      <button
        ref={trigger_ref}
        type="button"
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        onPointerEnter={(event) => event.pointerType === "mouse" && scheduleOpen()}
        onPointerLeave={(event) => event.pointerType === "mouse" && scheduleClose()}
        aria-pressed={entry.liked_by_me}
        aria-label={like_label}
        aria-haspopup={can_react ? "true" : undefined}
        aria-expanded={can_react ? is_bar_open : undefined}
        data-active={entry.liked_by_me ? "liked" : undefined}
        className={class_name}
      >
        <LikeIcon size={icon_size} filled={entry.liked_by_me} />
        {compact ? has_likes && <span>{entry.like_count}</span> : `Like${has_likes ? ` · ${entry.like_count}` : ""}`}
      </button>
      {bar}
      {can_react && (
        <EmojiPalette
          anchor_el={picker_anchor}
          is_open={picker_anchor !== null}
          onClose={() => setPickerAnchor(null)}
          onPick={(emoji) => (emoji === LIKE_EMOJI ? onToggleLike() : pick(emoji))}
          mode="insert"
        />
      )}
    </>
  );
};

export default LikeReactionButton;
