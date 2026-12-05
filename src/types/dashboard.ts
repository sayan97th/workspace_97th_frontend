import type { BoardDetail, BoardType } from "./workspace";

/** What a dashboard needs to draw a workspace's small badge next to a board's name. */
export type DashboardWorkspaceBadge = {
  mono: string | null;
  color: string | null;
  avatar_thumbnail_url: string | null;
};

/**
 * One board stacked on a dashboard (`GET /api/dashboards/{id}/boards`). `board` is the same
 * payload `GET /api/boards/{id}` returns, or null for a private board the viewer was not
 * added to, which the dashboard shows as a locked row without its name.
 */
export type DashboardConnectedBoard = {
  id: number;
  position: number;
  is_accessible: boolean;
  board: BoardDetail | null;
  workspace_badge: DashboardWorkspaceBadge | null;
};

/** The filter everyone opening the dashboard starts from: "Type to filter" text and People. */
export type DashboardSettings = {
  search_query: string;
  /** User ids, as People columns store them. */
  person_ids: string[];
};

export type DashboardBoardsResponse = {
  data: DashboardConnectedBoard[];
  settings: DashboardSettings;
  /** Whether the viewer may change which boards the dashboard connects. */
  can_edit: boolean;
  max_boards: number;
};

/** A board the "Connect boards" dialog offers (`GET /api/dashboards/{id}/board-options`). */
export type DashboardBoardOption = {
  id: number;
  label: string;
  board_type: BoardType;
  workspace: DashboardWorkspaceBadge & { id: number; name: string };
  folder_path: { id: number; label: string }[];
};
