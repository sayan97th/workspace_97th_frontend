import { apiClient } from "@/lib/api-client";
import type { BoardChartConfig, BoardChartViewResponse } from "@/components/board/chart/types";
import type { DashboardSettings, DashboardWidgetData, DashboardWidgetSettings } from "@/types/dashboard";

const chartBase = (board_id: number, view_id: number) => `/api/boards/${board_id}/views/${view_id}/chart`;

/**
 * A Chart tab (`App\Http\Controllers\Board\BoardChartViewController`): its settings and saved
 * filter, and the board data the widget engine charts on the device.
 */
export const boardChartService = {
  /** GET /api/boards/{board_id}/views/{view_id}/chart */
  async getChart(board_id: number, view_id: number): Promise<BoardChartViewResponse> {
    return apiClient.get<BoardChartViewResponse>(chartBase(board_id, view_id));
  },

  /** GET /api/boards/{board_id}/views/{view_id}/chart/widget-data */
  async getData(board_id: number, view_id: number): Promise<DashboardWidgetData> {
    return apiClient.get<DashboardWidgetData>(`${chartBase(board_id, view_id)}/widget-data`);
  },

  /** PUT /api/boards/{board_id}/views/{view_id}/chart. Without `filter` the saved filter stays as it is. */
  async saveChart(
    board_id: number,
    view_id: number,
    payload: { settings: DashboardWidgetSettings; filter?: DashboardSettings }
  ): Promise<{ config: Partial<BoardChartConfig>; filter: DashboardSettings }> {
    return apiClient.put(chartBase(board_id, view_id), payload);
  },
};
