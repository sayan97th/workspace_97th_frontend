"use client";
import { useCallback, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

/** Distance before a touch counts as a swipe rather than a tap. */
const SWIPE_START_PX = 8;
/** Share of the card's width a swipe must travel to dismiss it. */
const DISMISS_RATIO = 0.35;
/** A quick flick dismisses even when it is short. */
const FLICK_SPEED_PX_PER_MS = 0.6;

type SwipeState = {
  pointer_id: number;
  start_x: number;
  start_y: number;
  started_at: number;
  is_swiping: boolean;
};

/**
 * Sideways swipe to dismiss for touch and pen, the card follows the finger and
 * fades, then either leaves or settles back. Mouse pointers are ignored, so
 * text selection and button clicks on desktop behave as usual. The card moves
 * through the `--toast-swipe-x` custom property, so no render runs per move.
 */
export function useSwipeToDismiss(card_ref: RefObject<HTMLElement | null>, onDismiss: () => void) {
  const state_ref = useRef<SwipeState | null>(null);

  const setOffset = useCallback(
    (offset_x: number) => {
      const card = card_ref.current;
      if (!card) return;
      const width = card.offsetWidth || 1;
      card.style.setProperty("--toast-swipe-x", `${offset_x}px`);
      card.style.setProperty("--toast-swipe-progress", String(Math.min(1, Math.abs(offset_x) / width)));
    },
    [card_ref]
  );

  const settle = useCallback(() => {
    const card = card_ref.current;
    if (!card) return;
    card.classList.remove("is-swiping");
    card.classList.add("is-settling");
    setOffset(0);
    window.setTimeout(() => card.classList.remove("is-settling"), 220);
  }, [card_ref, setOffset]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    state_ref.current = {
      pointer_id: event.pointerId,
      start_x: event.clientX,
      start_y: event.clientY,
      started_at: performance.now(),
      is_swiping: false,
    };
  }, []);

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const state = state_ref.current;
      if (!state || state.pointer_id !== event.pointerId) return;
      const delta_x = event.clientX - state.start_x;
      const delta_y = event.clientY - state.start_y;

      if (!state.is_swiping) {
        // A mostly vertical move is a page scroll, let it go.
        if (Math.abs(delta_y) > SWIPE_START_PX && Math.abs(delta_y) > Math.abs(delta_x)) {
          state_ref.current = null;
          return;
        }
        if (Math.abs(delta_x) < SWIPE_START_PX) return;
        state.is_swiping = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.classList.add("is-swiping");
      }

      setOffset(delta_x);
    },
    [setOffset]
  );

  const onPointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const state = state_ref.current;
      if (!state || state.pointer_id !== event.pointerId) return;
      state_ref.current = null;
      if (!state.is_swiping) return;

      const delta_x = event.clientX - state.start_x;
      const elapsed_ms = Math.max(1, performance.now() - state.started_at);
      const width = event.currentTarget.offsetWidth || 1;
      const is_far_enough = Math.abs(delta_x) > width * DISMISS_RATIO;
      const is_flick = Math.abs(delta_x) / elapsed_ms > FLICK_SPEED_PX_PER_MS && Math.abs(delta_x) > SWIPE_START_PX * 3;

      if (event.type === "pointerup" && (is_far_enough || is_flick)) {
        event.currentTarget.classList.remove("is-swiping");
        // The leave animation keeps going the way the finger went.
        event.currentTarget.style.setProperty("--toast-leave-x", `${delta_x * 2}px`);
        onDismiss();
      } else {
        settle();
      }
    },
    [onDismiss, settle]
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
  };
}
