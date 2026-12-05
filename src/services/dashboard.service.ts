import { apiClient } from "@/lib/api-client";
import type {
  DashboardBoardOption,
  DashboardBoardsResponse,
  DashboardConnectedBoard,
  DashboardMembersResponse,
  DashboardSettings,
  DashboardWidget,
  DashboardWidgetData,
  DashboardWidgetKind,
  DashboardWidgetLayout,
  DashboardWidgetSettings,
  DashboardWidgetsResponse,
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

  /** GET /api/dashboards/{id}/widgets */
  async getWidgets(dashboard_id: number): Promise<DashboardWidgetsResponse> {
    return apiClient.get<DashboardWidgetsResponse>(`/api/dashboards/${dashboard_id}/widgets`);
  },

  /** POST /api/dashboards/{id}/widgets */
  async createWidget(
    dashboard_id: number,
    payload: { kind: DashboardWidgetKind; title?: string; settings?: DashboardWidgetSettings; layout?: DashboardWidgetLayout }
  ): Promise<DashboardWidget> {
    const response = await apiClient.post<{ data: DashboardWidget }>(`/api/dashboards/${dashboard_id}/widgets`, payload);
    return response.data;
  },

  /** PATCH /api/dashboards/{id}/widgets/{widget_id} */
  async updateWidget(
    dashboard_id: number,
    widget_id: number,
    payload: { title?: string; settings?: DashboardWidgetSettings; layout?: DashboardWidgetLayout }
  ): Promise<DashboardWidget> {
    const response = await apiClient.patch<{ data: DashboardWidget }>(`/api/dashboards/${dashboard_id}/widgets/${widget_id}`, payload);
    return response.data;
  },

  /** POST /api/dashboards/{id}/widgets/{widget_id}/duplicate */
  async duplicateWidget(dashboard_id: number, widget_id: number): Promise<DashboardWidget> {
    const response = await apiClient.post<{ data: DashboardWidget }>(`/api/dashboards/${dashboard_id}/widgets/${widget_id}/duplicate`, {});
    return response.data;
  },

  /** DELETE /api/dashboards/{id}/widgets/{widget_id} */
  async deleteWidget(dashboard_id: number, widget_id: number): Promise<void> {
    await apiClient.delete(`/api/dashboards/${dashboard_id}/widgets/${widget_id}`);
  },

  /** PUT /api/dashboards/{id}/widgets/layout, every widget's place after a drag or resize. */
  async saveWidgetLayout(dashboard_id: number, layouts: (DashboardWidgetLayout & { id: number })[]): Promise<DashboardWidget[]> {
    const response = await apiClient.put<{ data: DashboardWidget[] }>(`/api/dashboards/${dashboard_id}/widgets/layout`, { layouts });
    return response.data;
  },

  /** GET /api/dashboards/{id}/widget-data, the connected boards' data every widget reads. */
  async getWidgetData(dashboard_id: number): Promise<DashboardWidgetData> {
    return apiClient.get<DashboardWidgetData>(`/api/dashboards/${dashboard_id}/widget-data`);
  },

  /** GET /api/dashboards/{id}/members, "Invite team members & guests". */
  async getMembers(dashboard_id: number): Promise<DashboardMembersResponse> {
    return apiClient.get<DashboardMembersResponse>(`/api/dashboards/${dashboard_id}/members`);
  },

  /** POST /api/dashboards/{id}/members */
  async addMembers(dashboard_id: number, user_ids: number[]): Promise<DashboardMembersResponse> {
    return apiClient.post<DashboardMembersResponse>(`/api/dashboards/${dashboard_id}/members`, { user_ids });
  },

  /** PATCH /api/dashboards/{id}/members/{user_id}, the crown. */
  async setMemberOwner(dashboard_id: number, user_id: number, is_owner: boolean): Promise<DashboardMembersResponse> {
    return apiClient.patch<DashboardMembersResponse>(`/api/dashboards/${dashboard_id}/members/${user_id}`, { is_owner });
  },

  /** DELETE /api/dashboards/{id}/members/{user_id} */
  async removeMember(dashboard_id: number, user_id: number): Promise<DashboardMembersResponse> {
    return apiClient.delete<DashboardMembersResponse>(`/api/dashboards/${dashboard_id}/members/${user_id}`);
  },

  /** POST /api/dashboards/{id}/members/{user_id}/board-access, adds them to the connected boards they miss. */
  async grantBoardAccess(dashboard_id: number, user_id: number): Promise<DashboardMembersResponse> {
    return apiClient.post<DashboardMembersResponse>(`/api/dashboards/${dashboard_id}/members/${user_id}/board-access`, {});
  },
};
