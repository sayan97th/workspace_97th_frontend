import { apiClient } from "@/lib/api-client";
import type {
  BoardDashboardResponse,
  DashboardBoardOption,
  DashboardBoardsResponse,
  DashboardConnectedBoard,
  DashboardMembersResponse,
  DashboardScope,
  DashboardSettings,
  DashboardWidget,
  DashboardWidgetDataResponse,
  DashboardWidgetKind,
  DashboardWidgetLayout,
  DashboardWidgetSettings,
  DashboardWidgetsResponse,
} from "@/types/dashboard";

/** The API root of a dashboard's widgets: a dashboard leaf or a board's Dashboard tab. */
const scopeBase = (scope: DashboardScope): string =>
  scope.kind === "dashboard"
    ? `/api/dashboards/${scope.dashboard_id}`
    : `/api/boards/${scope.board_id}/views/${scope.view_id}/dashboard`;

/** A stable string for one scope, for effect dependencies and storage keys. */
export const dashboardScopeKey = (scope: DashboardScope): string =>
  scope.kind === "dashboard" ? `dashboard:${scope.dashboard_id}` : `board_view:${scope.board_id}:${scope.view_id}`;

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

  /**
   * GET the widgets of a dashboard leaf (`/widgets`) or of a board's Dashboard tab (the tab's
   * root, which also carries its saved filter, see {@link BoardDashboardResponse}).
   */
  async getWidgets(scope: DashboardScope): Promise<DashboardWidgetsResponse | BoardDashboardResponse> {
    return apiClient.get<DashboardWidgetsResponse | BoardDashboardResponse>(
      scope.kind === "dashboard" ? `${scopeBase(scope)}/widgets` : scopeBase(scope)
    );
  },

  /** POST {scope}/widgets */
  async createWidget(
    scope: DashboardScope,
    payload: { kind: DashboardWidgetKind; title?: string; settings?: DashboardWidgetSettings; layout?: DashboardWidgetLayout }
  ): Promise<DashboardWidget> {
    const response = await apiClient.post<{ data: DashboardWidget }>(`${scopeBase(scope)}/widgets`, payload);
    return response.data;
  },

  /** PATCH {scope}/widgets/{widget_id} */
  async updateWidget(
    scope: DashboardScope,
    widget_id: number,
    payload: { title?: string; settings?: DashboardWidgetSettings; layout?: DashboardWidgetLayout }
  ): Promise<DashboardWidget> {
    const response = await apiClient.patch<{ data: DashboardWidget }>(`${scopeBase(scope)}/widgets/${widget_id}`, payload);
    return response.data;
  },

  /** POST {scope}/widgets/{widget_id}/duplicate */
  async duplicateWidget(scope: DashboardScope, widget_id: number): Promise<DashboardWidget> {
    const response = await apiClient.post<{ data: DashboardWidget }>(`${scopeBase(scope)}/widgets/${widget_id}/duplicate`, {});
    return response.data;
  },

  /** DELETE {scope}/widgets/{widget_id} */
  async deleteWidget(scope: DashboardScope, widget_id: number): Promise<void> {
    await apiClient.delete(`${scopeBase(scope)}/widgets/${widget_id}`);
  },

  /** PUT {scope}/widgets/layout, every widget's place after a drag or resize. */
  async saveWidgetLayout(scope: DashboardScope, layouts: (DashboardWidgetLayout & { id: number })[]): Promise<DashboardWidget[]> {
    const response = await apiClient.put<{ data: DashboardWidget[] }>(`${scopeBase(scope)}/widgets/layout`, { layouts });
    return response.data;
  },

  /** GET {scope}/widget-data, the boards' data every widget reads. */
  /**
   * The boards' data every widget reads. With `known_version` (the `version` of the data the
   * page already holds) the API answers `{not_modified: true}` while nothing changed. `signal`
   * cancels a request a newer one replaced.
   */
  async getWidgetData(scope: DashboardScope, known_version: string | null = null, signal?: AbortSignal): Promise<DashboardWidgetDataResponse> {
    const query = known_version ? `?version=${encodeURIComponent(known_version)}` : "";
    return apiClient.get<DashboardWidgetDataResponse>(`${scopeBase(scope)}/widget-data${query}`, { signal });
  },

  /** PUT /api/boards/{id}/views/{view_id}/dashboard/settings, a board Dashboard tab's filter for everyone. */
  async saveBoardViewSettings(board_id: number, view_id: number, settings: DashboardSettings): Promise<DashboardSettings> {
    const response = await apiClient.put<{ settings: DashboardSettings }>(
      `${scopeBase({ kind: "board_view", board_id, view_id })}/settings`,
      settings
    );
    return response.settings;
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
