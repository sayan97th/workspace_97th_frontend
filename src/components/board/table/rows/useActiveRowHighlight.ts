"use client";
import { useEffect, type RefObject } from "react";
import { useActiveRowId } from "../activeRow";

/**
 * Whether this row is the one open in the item drawer. When it becomes the
 * open one (a row click, the drawer switching items, or a deep link on page
 * load) its name cell scrolls into view, only as far as needed. Scrolling the
 * frozen name cell, not the whole wide row, keeps the table from jumping sideways.
 */
export function useActiveRowHighlight(node_id: string, anchor_ref: RefObject<HTMLElement | null>): boolean {
  const active_row_id = useActiveRowId();
  const is_active = active_row_id !== null && active_row_id === node_id;

  useEffect(() => {
    if (!is_active) return;
    const frame_id = requestAnimationFrame(() => anchor_ref.current?.scrollIntoView({ block: "nearest", inline: "nearest" }));
    return () => cancelAnimationFrame(frame_id);
  }, [is_active, anchor_ref]);

  return is_active;
}
