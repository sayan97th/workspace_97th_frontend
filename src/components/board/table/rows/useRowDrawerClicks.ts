"use client";
import { useCallback, type MouseEvent } from "react";
import { useOpenRowId } from "../activeRow";

/** Controls inside the name cell that keep their own click (expand arrow, star, add subitem, the name text). */
const NAME_CELL_CONTROL_SELECTOR = "button, a, input, textarea, [role='checkbox'], [role='button'], .item-name-cell__label";

interface UseRowDrawerClicksOptions {
  node_id: string;
  is_editing: boolean;
  openItem: (node_id: string) => void;
  startEditName: () => void;
}

interface RowDrawerClicks {
  /** Whether this row is the one the drawer shows. */
  is_open_row: boolean;
  /** Name cell click: the blank space around the name opens the item, like monday.com. */
  onNameCellClick: (e: MouseEvent<HTMLElement>) => void;
  /** Name text click: renames, or switches the open drawer to this row first. */
  onNameLabelClick: () => void;
  /** Capture click on a value cell: while the drawer shows another row, it moves to this one. */
  onValueCellClickCapture: (e: MouseEvent<HTMLElement>) => void;
}

/** A plain click that should count as picking a row: no modifier key and no text being selected. */
const isPlainClick = (e: MouseEvent<HTMLElement>): boolean => {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const selection = typeof window === "undefined" ? null : window.getSelection();
  return !selection || selection.isCollapsed;
};

/**
 * Row clicks that open the item drawer, like monday.com:
 *
 * - The blank space of the Item cell opens the item, whether or not a drawer is open.
 * - While the drawer is open, clicking another row (its name or any of its cells)
 *   shows that row in the drawer. The cell still does its own job, so a Status
 *   click opens the picker and the drawer follows along.
 * - The arrow keys never change the drawer (client decision 2026-12-05), only clicks do.
 *
 * Events from portaled popovers bubble through the React tree, so every handler
 * checks that the click really happened inside the cell's own DOM.
 */
export function useRowDrawerClicks({ node_id, is_editing, openItem, startEditName }: UseRowDrawerClicksOptions): RowDrawerClicks {
  const open_row_id = useOpenRowId();
  const is_drawer_open = open_row_id !== null;
  const is_open_row = open_row_id === node_id;

  const onNameCellClick = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      if (is_editing || !isPlainClick(e)) return;
      const target = e.target as Element;
      if (!e.currentTarget.contains(target) || target.closest(NAME_CELL_CONTROL_SELECTOR)) return;
      if (!is_open_row) openItem(node_id);
    },
    [is_editing, is_open_row, node_id, openItem]
  );

  const onNameLabelClick = useCallback(() => {
    if (is_drawer_open && !is_open_row) {
      openItem(node_id);
      return;
    }
    startEditName();
  }, [is_drawer_open, is_open_row, node_id, openItem, startEditName]);

  const onValueCellClickCapture = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      if (!is_drawer_open || is_open_row || !isPlainClick(e)) return;
      if (!e.currentTarget.contains(e.target as Node)) return;
      openItem(node_id);
    },
    [is_drawer_open, is_open_row, node_id, openItem]
  );

  return { is_open_row, onNameCellClick, onNameLabelClick, onValueCellClickCapture };
}
