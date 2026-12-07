"use client";
import { createContext, useContext } from "react";
import type { BoardRowHoldKind } from "../toolbar/types";
import type { RowHoldEntry } from "./useRowHolds";

/** A held row the filters would hide or the sort would move once its hold ends. */
export type RowHoldBadgeState = {
  kind: BoardRowHoldKind;
  entry: RowHoldEntry;
};

export type RowHoldContextValue = {
  badges: Record<string, RowHoldBadgeState>;
  pauseRow: (row_id: string) => void;
  resumeRow: (row_id: string) => void;
};

const RowHoldContext = createContext<RowHoldContextValue | null>(null);

export const RowHoldProvider = RowHoldContext.Provider;

/** The hold a row shows, or null when it has none (or nothing would change once it ends). */
export function useRowHoldBadge(row_id: string): RowHoldBadgeState | null {
  return useContext(RowHoldContext)?.badges[row_id] ?? null;
}

/** Pause and resume for the rows' own holds. Null outside a board that holds rows. */
export function useRowHoldControls(): Pick<RowHoldContextValue, "pauseRow" | "resumeRow"> | null {
  return useContext(RowHoldContext);
}
