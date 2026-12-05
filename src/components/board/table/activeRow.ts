"use client";
import { createContext, useContext } from "react";

/**
 * Id of the item or subitem whose item drawer is open, so its row stays
 * highlighted in the table while the drawer is showing, like monday.com.
 * `BoardTable` provides it from its `active_row_id` prop, null when no drawer is open.
 */
export const ActiveRowContext = createContext<string | null>(null);

export const useActiveRowId = (): string | null => useContext(ActiveRowContext);
