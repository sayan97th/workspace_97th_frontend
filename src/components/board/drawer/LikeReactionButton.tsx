"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { LikeIcon } from "@/icons/drawer-icons";
import QuickReactionBar from "./QuickReactionBar";
import type { ReactionSource } from "./reactionPeople";

const OPEN_DELAY_MS = 300;
const CLOSE_DELAY_MS = 220;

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

/**
 * The single Like control of an update or reply, as in monday: a click
 * likes, and hovering (or the click itself) raises the {@link QuickReactionBar}
 * above the button.
 */
const LikeReactionButton: React.FC<LikeReactionButtonProps> = ({ entry, onToggleLike, onToggleReaction, class_name, icon_size, compact = false }) => {
  const [trigger_el, setTriggerEl] = useState<HTMLButtonElement | null>(null);
  const timer_ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [is_bar_open, setIsBarOpen] = useState(false);
  const [is_keyboard_open, setIsKeyboardOpen] = useState(false);
  const can_react = Boolean(onToggleReaction);
  const has_likes = entry.like_count > 0;

  const clearTimer = useCallback(() => {
    if (timer_ref.current) clearTimeout(timer_ref.current);
    timer_ref.current = null;
  }, []);

  const openBar = (from_keyboard = false) => {
    clearTimer();
    setIsKeyboardOpen(from_keyboard);
    setIsBarOpen(true);
  };

  const scheduleOpen = () => {
    clearTimer();
    if (!can_react) return;
    timer_ref.current = setTimeout(() => openBar(), OPEN_DELAY_MS);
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

  const handleClick = () => {
    onToggleLike();
    if (can_react) openBar();
  };

  // Arrow up or down moves keyboard focus into the bar.
  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (!can_react || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    openBar(true);
  };

  const like_label = `Like${has_likes ? `, ${entry.like_count}` : ""}. ${entry.liked_by_me ? "Click to remove your like." : "Click to like."}${can_react ? " Hover for more reactions." : ""}`;

  return (
    <>
      <button
        ref={setTriggerEl}
        type="button"
        onClick={handleClick}
        onKeyDown={handleKeyDown}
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
      {onToggleReaction && (
        <QuickReactionBar
          entry={entry}
          anchor_el={trigger_el}
          is_open={is_bar_open}
          onClose={closeBar}
          onToggleLike={onToggleLike}
          onToggleReaction={onToggleReaction}
          focus_on_open={is_keyboard_open}
          onPointerEnter={clearTimer}
          onPointerLeave={(event) => event.pointerType === "mouse" && scheduleClose()}
        />
      )}
    </>
  );
};

export default LikeReactionButton;
