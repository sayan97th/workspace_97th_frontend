"use client";
import React, { createContext, useContext } from "react";
import type { DashboardBoardScope } from "@/components/workspace-nav/TableBoardView";
import type { DashboardWidgetData } from "@/types/dashboard";
import type { WidgetFilter } from "./widgetData";

/** What every widget on a dashboard shares: the boards' data, the dashboard filter and page actions. */
export type DashboardWidgetContextValue = {
  dashboard_id: number;
  /**
   * `dashboard`: a dashboard leaf reading its connected boards. `board_view`: a board's
   * Dashboard tab, whose only data source is that board (no "Connect boards").
   */
  source: "dashboard" | "board_view";
  data: DashboardWidgetData | null;
  has_data_error: boolean;
  filter: WidgetFilter;
  connected_count: number;
  can_edit: boolean;
  is_editing: boolean;
  openConnectBoards: () => void;
  /** Opens the dashboard "Filter" panel, on `board_id` when given. */
  openFilter: (board_id?: number | null) => void;
  refreshData: () => void;
  /**
   * Asks for `data` when the dashboard has not loaded it yet. The board data (megabytes on big
   * boards) only downloads once something reads it: a data widget, a widget's settings, the
   * Filter panel. Absent where the data always loads (a board's Dashboard tab).
   */
  requestData?: () => void;
  /**
   * The Table widget: the connected boards' Main tables, only `board_ids` when given. With
   * `scopes` (a chart's items, keyed by board id) only those boards show, narrowed to those items.
   */
  renderBoardsStack: (board_ids: number[], scopes?: Record<number, DashboardBoardScope> | null) => React.ReactNode;
};

const DashboardWidgetContext = createContext<DashboardWidgetContextValue | null>(null);

export const DashboardWidgetProvider = DashboardWidgetContext.Provider;

export const useDashboardWidgetContext = (): DashboardWidgetContextValue => {
  const value = useContext(DashboardWidgetContext);
  if (!value) throw new Error("useDashboardWidgetContext must be used inside DashboardWidgetProvider");
  return value;
};
