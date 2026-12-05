import { apiClient } from "@/lib/api-client";
import type {
  DashboardBoardOption,
  DashboardBoardsResponse,
  DashboardConnectedBoard,
  DashboardSettings,
} from "@/types/dashboard";

/**
 * A dashboard's "Connect boards" (monday.com parity): the boards it stacks, the boards that
 * could be added and its saved filter. Each board's own content keeps going through
 * `board-content.service.ts`, under that board's permissions.
 */
export const dashboardService = {
  /** GET /api/dashboards/{id}/boards */
  async getBoards(dashboard_id: number): Promise<DashboardBoardsResponse> {
    return apiClient.get<DashboardBoardsResponse>(`/api/dashboards/${dashboard_id}/boards`);
  },

  /** PUT /api/dashboards/{id}/boards, the full ordered list of connected boards. */
  async syncBoards(dashboard_id: number, board_ids: number[]): Promise<DashboardConnectedBoard[]> {
    const response = await apiClient.put<{ data: DashboardConnectedBoard[] }>(`/api/dashboards/${dashboard_id}/boards`, { board_ids });
    return response.data;
  },

  /** GET /api/dashboards/{id}/board-options?search= */
  async getBoardOptions(dashboard_id: number, search = ""): Promise<DashboardBoardOption[]> {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    const query = params.toString();
    const response = await apiClient.get<{ data: DashboardBoardOption[] }>(
      `/api/dashboards/${dashboard_id}/board-options${query ? `?${query}` : ""}`
    );
    return response.data;
  },

  /** PUT /api/dashboards/{id}/settings */
  async saveSettings(dashboard_id: number, settings: DashboardSettings): Promise<DashboardSettings> {
    const response = await apiClient.put<{ settings: DashboardSettings }>(`/api/dashboards/${dashboard_id}/settings`, settings);
    return response.settings;
  },
};
