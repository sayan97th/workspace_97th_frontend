"use client";
import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../tooltip/portal-tooltip.css";

/** A menu row whose label is cut off, with the full text to show beside it. */
export type MenuRowTip = { text: string; row_rect: DOMRect };

const GAP = 8;
const VIEWPORT_MARGIN = 8;

type BubblePosition = { top: number; left: number; placement: "left" | "right" };

/**
 * True when a row's label no longer fits and ends in "…". Rounding can leave
 * a 1px difference on a label that fits, so that much is tolerated.
 */
export const isLabelTruncated = (row: HTMLElement): boolean => {
  const label = row.querySelector<HTMLElement>(".action-menu__label");
  return label !== null && label.scrollWidth - label.clientWidth > 1;
};

/**
 * monday's dark tooltip beside a menu row, carrying the full label the row
 * truncates. Opens on the side of the menu with more room (the left for a
 * menu near the right edge), vertically centered on the row and kept inside
 * the window.
 */
const MenuRowTooltip: React.FC<{ tip: MenuRowTip | null; id?: string }> = ({ tip, id }) => {
  const bubble_ref = useRef<HTMLSpanElement>(null);
  const fallback_id = useId();
  const [position, setPosition] = useState<BubblePosition | null>(null);

  // Measured with the bubble's real size before paint, so it never jumps.
  useLayoutEffect(() => {
    const bubble = bubble_ref.current;
    if (!tip || !bubble) return;
    const { row_rect } = tip;
    const room_left = row_rect.left;
    const room_right = window.innerWidth - row_rect.right;
    const placement = room_left >= bubble.offsetWidth + GAP + VIEWPORT_MARGIN || room_left >= room_right ? "left" : "right";
    const left = placement === "left" ? row_rect.left - GAP - bubble.offsetWidth : row_rect.right + GAP;
    const centered_top = row_rect.top + row_rect.height / 2 - bubble.offsetHeight / 2;
    const max_top = window.innerHeight - VIEWPORT_MARGIN - bubble.offsetHeight;
    setPosition({
      top: Math.max(VIEWPORT_MARGIN, Math.min(centered_top, max_top)),
      left: Math.max(VIEWPORT_MARGIN, left),
      placement,
    });
  }, [tip]);

  if (!tip) return null;

  return createPortal(
    <span
      ref={bubble_ref}
      id={id ?? fallback_id}
      role="tooltip"
      className="portal-tooltip portal-tooltip--side"
      data-placement={position?.placement ?? "left"}
      style={position ? { top: position.top, left: position.left } : { top: 0, left: 0, visibility: "hidden" }}
    >
      {tip.text}
    </span>,
    document.body
  );
};

export default MenuRowTooltip;
