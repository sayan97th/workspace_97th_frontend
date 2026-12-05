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

// ── Widgets ("Add widget", monday.com parity) ────────────────────────────────

/** Every widget a dashboard can hold, see `DashboardWidgetService::KINDS` on the API. */
export type DashboardWidgetKind =
  | "chart"
  | "numbers"
  | "battery"
  | "calendar"
  | "gantt"
  | "files_gallery"
  | "table"
  | "text"
  | "countdown"
  | "clock";

/** Where a widget sits on the 12 column grid, in grid cells. */
export type DashboardWidgetLayout = { x: number; y: number; w: number; h: number };

export type DashboardChartType = "bar" | "stacked_bar" | "line" | "pie" | "donut";
export type DashboardAggregate = "count" | "sum" | "average" | "median" | "min" | "max";
export type DashboardDateBucket = "week" | "month";
export type DashboardColorBy = "status" | "group" | "board";

/**
 * How a widget reads the connected boards. Columns are matched across boards by type and
 * name (see `columnKey` in `widgets/widgetData.ts`), the way monday.com merges columns that
 * share a title on a multi board widget. Every key is optional: a fresh widget picks sensible
 * defaults from the data it finds.
 */
export type DashboardWidgetSettings = {
  /** Connected boards this widget reads, empty or missing means all of them. */
  board_ids?: number[];
  // Chart
  chart_type?: DashboardChartType;
  /** "__group__", "__board__" or a column key. */
  x_axis?: string | null;
  split_by?: string | null;
  aggregate?: DashboardAggregate;
  value_column?: string | null;
  date_bucket?: DashboardDateBucket;
  show_labels?: boolean;
  // Numbers
  unit?: string;
  unit_position?: "left" | "right";
  decimals?: number;
  accent?: string;
  // Battery, calendar, gantt, files
  status_column?: string | null;
  date_column?: string | null;
  color_by?: DashboardColorBy;
  file_column?: string | null;
  gallery_layout?: "grid" | "list";
  // Text, countdown, clock
  content?: string;
  background?: string;
  target_at?: string | null;
  time_zones?: string[];
};

export type DashboardWidget = {
  id: number;
  kind: DashboardWidgetKind;
  title: string;
  layout: DashboardWidgetLayout;
  settings: DashboardWidgetSettings;
  created_at: string | null;
  updated_at: string | null;
};

export type DashboardWidgetsResponse = {
  data: DashboardWidget[];
  can_edit: boolean;
  max_widgets: number;
};

export type DashboardDataOption = { id: string; label: string; color: string };

export type DashboardDataColumn = {
  id: string;
  label: string;
  type: string;
  options: DashboardDataOption[];
};

export type DashboardDataGroup = { id: number; name: string; color: string | null };

export type DashboardDataFile = {
  id: string;
  kind?: "file" | "link" | "doc";
  source?: string;
  file_name: string;
  url: string;
  mime_type: string;
  size_bytes: number;
  thumb_url?: string | null;
  width?: number;
  height?: number;
};

export type DashboardDataItem = {
  id: number;
  name: string;
  group_id: number;
  created_at: string | null;
  /** Keyed by column id. Shapes follow the column type (status option id, people ids, dates...). */
  values: Record<string, unknown>;
};

export type DashboardDataBoard = {
  id: number;
  label: string;
  columns: DashboardDataColumn[];
  groups: DashboardDataGroup[];
  items: DashboardDataItem[];
};

export type DashboardDataPerson = { id: string; full_name: string; profile_photo_url: string | null };

/** `GET /api/dashboards/{id}/widget-data`, what every widget reads. */
export type DashboardWidgetData = {
  boards: DashboardDataBoard[];
  people: DashboardDataPerson[];
  is_truncated: boolean;
  max_items: number;
};
