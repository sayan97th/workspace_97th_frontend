"use client";
import { createContext, useContext } from "react";

/**
 * Id of the item or subitem row highlighted in full while the item drawer is
 * open, like monday.com: the drawer's own row at first, then whichever row
 * the arrow keys move to. A click on another row moves the drawer itself
 * there (see `useRowDrawerClicks`). `BoardTable` provides it, null
 * when no drawer is open.
 */
export const ActiveRowContext = createContext<string | null>(null);

export const useActiveRowId = (): string | null => useContext(ActiveRowContext);

/**
 * Id of the item or subitem the drawer shows. Once the highlight moves to
 * another row, this one keeps a lighter tint so it stays easy to find.
 * `BoardTable` provides it from its `active_row_id` prop, null when no drawer is open.
 */
export const OpenRowContext = createContext<string | null>(null);

/** Id of the item or subitem the drawer shows, null when no drawer is open. */
export const useOpenRowId = (): string | null => useContext(OpenRowContext);

/** Whether `node_id` is the row open in the drawer while the highlight sits on another row. */
export const useIsOpenRowMarker = (node_id: string): boolean => {
  const open_row_id = useContext(OpenRowContext);
  const highlighted_row_id = useContext(ActiveRowContext);
  return open_row_id === node_id && highlighted_row_id !== node_id;
};
