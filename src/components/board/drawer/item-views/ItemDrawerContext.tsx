"use client";
import React, { createContext, useContext } from "react";
import type { BoardItemDrawerApi, DrawerTabId } from "../types";
import type { useCommentPresence } from "../useCommentPresence";

export type ItemDrawerPresence = ReturnType<typeof useCommentPresence>;

/** What every item drawer view reads: the open item's live drawer state, who is on it, and a way to open another view. */
export type ItemDrawerContextValue = {
  drawer: BoardItemDrawerApi<unknown>;
  presence: ItemDrawerPresence;
  openView: (view_key: DrawerTabId) => void;
};

const ItemDrawerContext = createContext<ItemDrawerContextValue | null>(null);

export const ItemDrawerProvider: React.FC<{ value: ItemDrawerContextValue; children: React.ReactNode }> = ({ value, children }) => (
  <ItemDrawerContext.Provider value={value}>{children}</ItemDrawerContext.Provider>
);

/**
 * The item shared by every view of the drawer. Views never get their own copy of
 * the item: they read and change it through the same drawer state the board uses,
 * so switching views never changes the open item and every change reaches the board.
 */
export function useItemDrawer(): ItemDrawerContextValue {
  const context = useContext(ItemDrawerContext);
  if (!context) throw new Error("useItemDrawer must be used inside an ItemDrawerProvider.");
  return context;
}
