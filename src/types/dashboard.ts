import type { BoardAdvancedFilterRow, BoardFilterJoinOperator } from "@/components/board/toolbar/types";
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

/**
 * One connected board's part of the dashboard "Filter" panel. Same shape (and the same column
 * and option ids) as a board view's filter state, so the Table widget hands it to the board's
 * own toolbar and server filter, and every other widget evaluates it with `filterEngine`.
 */
export type DashboardBoardFilter = {
  /** Column id (or `__group__`) to the picked option ids. Values of one column are Or, columns are And. */
  quick_filter_selections: Record<string, string[]>;
  advanced_filter_rows: BoardAdvancedFilterRow[];
  advanced_filter_operator: BoardFilterJoinOperator;
};

/** The filter everyone opening the dashboard starts from: "Type to filter" text, People and each board's filter. */
export type DashboardSettings = {
  search_query: string;
  /** User ids, as People columns store them. */
  person_ids: string[];
  /** Board id to that board's Quick and Advanced filters. */
  board_filters: Record<string, DashboardBoardFilter>;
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

/**
 * monday's chart type gallery. "Bar" draws vertical bars, "Column" horizontal ones (monday's
 * naming), "_100" stacks to 100%.
 */
export type DashboardChartType =
  | "bar"
  | "stacked_bar"
  | "stacked_bar_100"
  | "column"
  | "stacked_column"
  | "stacked_column_100"
  | "line"
  | "line_smooth"
  | "line_stepped"
  | "stacked_line"
  | "stacked_line_100"
  | "area"
  | "stacked_area"
  | "stacked_area_100"
  | "pie"
  | "donut"
  | "bubble"
  | "funnel";

/** One "Benchmark lines" entry: a target drawn across the chart. */
export type DashboardBenchmarkLine = { value: number | null; label?: string | null; color?: string | null };

/** "Show only top/bottom items": keep the N highest or lowest categories. */
export type DashboardChartLimit = { mode: "top" | "bottom"; count: number };

/** How a funnel paints its stages, monday's "Display options". */
export type DashboardFunnelColorMode = "status" | "green" | "blue_green";

/** A chart category's own name and color, from "Customize labels". */
export type DashboardCategoryStyle = { label?: string | null; color?: string | null };
export type DashboardAggregate = "count" | "sum" | "average" | "median" | "min" | "max";
export type DashboardDateBucket = "day" | "week" | "month";
export type DashboardColorBy = "status" | "group" | "board";

/** How the chart Y axis picks its columns, like monday.com: one function for all, or one per column. */
export type DashboardYAxisMode = "all_at_once" | "one_by_one";

/** How a chart orders its X axis. */
export type DashboardChartSort = "default" | "x_asc" | "x_desc" | "y_asc" | "y_desc";

/**
 * One Y axis series of a chart: a numbers column (by key) or `__count__` for "Count items",
 * with its own function, label and color. Each one draws its own bar per X axis category.
 */
export type DashboardChartSeriesSetting = {
  column: string;
  aggregate: DashboardAggregate;
  label?: string | null;
  color?: string | null;
};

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
  /** "__group__", "__board__", a column key, or "subitem:" + a subitem column key (charts the subitems). */
  x_axis?: string | null;
  split_by?: string | null;
  aggregate?: DashboardAggregate;
  value_column?: string | null;
  date_bucket?: DashboardDateBucket;
  show_labels?: boolean;
  y_axis_mode?: DashboardYAxisMode;
  /** Y axis series. Missing on charts saved before multi series: `aggregate` and `value_column` stand in. */
  y_columns?: DashboardChartSeriesSetting[];
  /** Off by default: items with no value on the X axis (or split) never make a "No value" bar. */
  show_empty_values?: boolean;
  sort_by?: DashboardChartSort;
  /** The widget's own filter, on top of the dashboard filter. Board id to that board's filters. */
  board_filters?: Record<string, DashboardBoardFilter>;
  /** "Choose groups": `board_id:group_id` or `board_id:__top__` keys. Empty or missing means all groups. */
  group_ids?: string[];
  /** Category key to its renamed label and custom color. */
  category_styles?: Record<string, DashboardCategoryStyle>;
  /** Category keys in the order they were dragged to. Used while "Sort by" is Default. */
  category_order?: string[];
  /** Each X axis point adds up every point before it (bar and line charts). */
  is_cumulative?: boolean;
  /** "Benchmark lines": targets drawn across the chart. */
  benchmarks?: DashboardBenchmarkLine[];
  /** One line, from charts saved before "Benchmark lines" took several. Read when `benchmarks` is missing. */
  benchmark_value?: number | null;
  benchmark_label?: string | null;
  /** "Show only top/bottom items". Null or missing shows every category. */
  category_limit?: DashboardChartLimit | null;
  /** "Choose which columns to show": column keys of the table under the chart. Missing or empty means all. */
  table_columns?: string[];
  /** Funnel: every status label key in stage order, unselected ones included. */
  funnel_order?: string[];
  /** Funnel: label keys left out of the stages. Their items still flow through the funnel. */
  funnel_hidden?: string[];
  funnel_color_mode?: DashboardFunnelColorMode;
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

/**
 * Where a set of widgets lives: a dashboard leaf in the sidebar (`/api/dashboards/{id}`), or a
 * board's Dashboard tab (`/api/boards/{board_id}/views/{view_id}/dashboard`), which reads only
 * that board. Both run on the same widget engine.
 */
export type DashboardScope =
  | { kind: "dashboard"; dashboard_id: number }
  | { kind: "board_view"; board_id: number; view_id: number };

/** `GET /api/boards/{id}/views/{view_id}/dashboard`: the tab's widgets plus its saved filter. */
export type BoardDashboardResponse = DashboardWidgetsResponse & {
  settings: DashboardSettings;
  /** Whether the viewer may save the filter for everyone (content editors, unlocked tab). */
  can_save_filter: boolean;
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

/** A subitem, with its parent's group so "Groups" and the filters narrow it like its parent. */
export type DashboardDataSubitem = DashboardDataItem & { parent_id: number };

export type DashboardDataBoard = {
  id: number;
  label: string;
  columns: DashboardDataColumn[];
  groups: DashboardDataGroup[];
  items: DashboardDataItem[];
  /** The subitems' own columns, for a chart on a "Subitems of" X-axis. Missing on older payloads. */
  subitem_columns?: DashboardDataColumn[];
  subitems?: DashboardDataSubitem[];
};

export type DashboardDataPerson = { id: string; full_name: string; profile_photo_url: string | null };

/** `GET /api/dashboards/{id}/widget-data`, what every widget reads. */
export type DashboardWidgetData = {
  boards: DashboardDataBoard[];
  people: DashboardDataPerson[];
  is_truncated: boolean;
  max_items: number;
  /** Fingerprint of the payload. Sent back on a refresh, the API answers "not modified" while it still matches. */
  version?: string;
};

/** What a refresh that sent the current `version` gets back when nothing changed. */
export type DashboardWidgetDataNotModified = { not_modified: true; version: string };

export type DashboardWidgetDataResponse = DashboardWidgetData | DashboardWidgetDataNotModified;

export const isWidgetDataNotModified = (response: DashboardWidgetDataResponse): response is DashboardWidgetDataNotModified =>
  "not_modified" in response && response.not_modified === true;

// ── Permissions ("Invite team members & guests") ─────────────────────────────

/** A connected board a dashboard member cannot open yet. `label` is null when the viewer cannot open it either. */
export type DashboardMissingBoard = { id: number; label: string | null; can_grant: boolean };

/** One person on a dashboard (`GET /api/dashboards/{id}/members`). */
export type DashboardMember = {
  id: number;
  full_name: string;
  email: string;
  job_title: string | null;
  profile_photo_url: string | null;
  is_owner: boolean;
  /** The creator or the Administration owner: always an owner, never removable. */
  is_built_in_owner: boolean;
  missing_boards: DashboardMissingBoard[];
};

export type DashboardMembersResponse = {
  data: DashboardMember[];
  /** Whether the viewer may add, remove and crown people. */
  can_manage: boolean;
  edit_permission: string;
};
