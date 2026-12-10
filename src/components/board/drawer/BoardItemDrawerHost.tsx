"use client";
import React, { useImperativeHandle, useLayoutEffect, type Ref } from "react";
import { useBoardItemDrawer } from "./useBoardItemDrawer";
import type { BoardItemDrawerApi, BoardItemDrawerConfig } from "./types";

/** What the board needs to know about its item drawer: whether it is open, and on which item. */
export type BoardItemDrawerSummary = {
  is_open: boolean;
  open_row_id: string | null;
  open_row_title: string;
};

export const CLOSED_DRAWER_SUMMARY: BoardItemDrawerSummary = { is_open: false, open_row_id: null, open_row_title: "" };

/** The drawer actions the board calls (row clicks, deep links, closing on removal, Kanban group moves). */
export type BoardItemDrawerHandle<TRow> = Pick<BoardItemDrawerApi<TRow>, "openRow" | "close" | "moveItemToGroup">;

export const isSameDrawerSummary = (a: BoardItemDrawerSummary, b: BoardItemDrawerSummary): boolean =>
  a.is_open === b.is_open && a.open_row_id === b.open_row_id && a.open_row_title === b.open_row_title;

type BoardItemDrawerHostProps<TRow> = {
  config: BoardItemDrawerConfig<TRow>;
  /** Filled with the drawer actions, so the board can open and close it. */
  handle_ref: Ref<BoardItemDrawerHandle<TRow>>;
  /** Called only when the open item, its title or the open state change. */
  onSummaryChange: (summary: BoardItemDrawerSummary) => void;
  /** Draws the drawer (side panel or Kanban card) from its live state. */
  children: (drawer: BoardItemDrawerApi<TRow>) => React.ReactNode;
};

/**
 * Owns the item drawer's state, apart from the board that shows it.
 *
 * Everything the drawer keeps (composer text, replies, mention search, palettes, comments)
 * changes many times a second while someone writes an update. Kept here, those changes only
 * render the drawer: the board, which may hold 30,000+ rows or, on a dashboard, many
 * boards, only renders again when the open item itself changes (see {@link BoardItemDrawerSummary}).
 */
function BoardItemDrawerHost<TRow>({ config, handle_ref, onSummaryChange, children }: BoardItemDrawerHostProps<TRow>) {
  const drawer = useBoardItemDrawer(config);

  // No dependency list: the board always calls the latest actions, which close over the latest state.
  useImperativeHandle(handle_ref, () => ({
    openRow: drawer.openRow,
    close: drawer.close,
    moveItemToGroup: drawer.moveItemToGroup,
  }));

  const { is_open, open_row_id, open_row_title } = drawer;
  // Layout effect: the board highlights the open row in the same frame the drawer opens.
  useLayoutEffect(() => {
    onSummaryChange({ is_open, open_row_id, open_row_title });
  }, [is_open, open_row_id, open_row_title, onSummaryChange]);

  return <>{children(drawer)}</>;
}

export default BoardItemDrawerHost;
