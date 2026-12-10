/**
 * API types for the reusable "table board" engine — the generic backend for
 * any board's tables (groups), rows (items/"pulses"), typed columns, and
 * saved views/tabs. Mirrors the Laravel `Board*Resource` payloads under
 * `App\Http\Controllers\Board\*`.
 *
 * `filter_state`/`sort_state`/etc on a {@link BoardViewDto} reuse the same
 * shapes `useBoardToolbar` already works with (`BoardAdvancedFilterRow`,
 * `BoardSortRule`, `BoardConditionalColorRule` from `@/components/board`),
 * so a saved view's state can be dropped straight into the toolbar without
 * translation.
 */
import type {
  BoardCalendarConfig,
  BoardGanttConfig,
  BoardChartConfig,
  BoardColumnKind,
  BoardConditionalColorRule,
  BoardHeaderHeight,
  BoardRowHeight,
  BoardSortRule,
  BoardToolbarFilterState,
  BoardViewKind,
} from "@/components/board";
import type { DependencyLink, DependencyMode } from "@/components/board/table/types";

/**
 * The engine's column data-type. Aliases {@link BoardColumnKind} from the board
 * kit so the presentational components and this API layer share one definition
 * (the kit must not depend on this file — that would be a circular import).
 */
export type BoardColumnType = BoardColumnKind;

/** One option in a `status`/`tags` column's `config.options`. */
export type BoardColumnOption = {
  id: string;
  label: string;
  color: string;
  /** Deactivated labels stay assigned to any item that already has them but drop out of the picker's selectable list. Defaults to true when omitted. */
  is_active?: boolean;
  /** Optional helper text shown under the label in the Edit Labels panel. */
  description?: string | null;
};

export type BoardColumnConfig = {
  options?: BoardColumnOption[];
  /** Button columns only: the text on the button and its color. */
  button_label?: string;
  button_color?: string;
  /** People columns only: whether assigning someone here notifies them (in-app + email). Defaults to `true` server-side when unset. Edited from the People cell picker's bottom toggle. */
  notify_on_assignment?: boolean;
  /** Formula columns only: the expression the formula dialog saves, with columns referenced by id (`{#12}`), see `FormulaConfig` in `@/components/board/table/types`. */
  expression?: string;
  /** Formula columns only, legacy: the fixed operation applied to `source_column_ids` before expressions existed. Converted to an `expression` when read, and dropped the next time the formula is saved. */
  operation?: "sum" | "subtract" | "multiply" | "divide" | "concat";
  source_column_ids?: number[];
  /** Connect-board columns only: the first of `linked_board_ids`, kept for automations and mirrors that read a single board. */
  linked_board_id?: number;
  /** Connect-board columns only: every board this column's cells link items on, in the order the settings list them. */
  linked_board_ids?: number[];
  /** Connect-board columns only: whether a cell may link more than one item. Unset means true. */
  allow_multiple_items?: boolean;
  /** Connect-board columns only: the links also show in a column on the connected board (`reverse_column_id`). */
  two_way?: boolean;
  reverse_column_id?: number;
  /** Mirror columns only: which of this tab's own connect-board columns to read through (`source_column_id`), and which column on that linked board to display (`mirrored_column_id`). */
  source_column_id?: number;
  mirrored_column_id?: number;
  /** Any column type: advisory validation rules — see `ColumnValidation` in `@/components/board/table/types` (same shape, this is the wire-format twin). */
  validation?: {
    required?: boolean;
    min?: number;
    max?: number;
    pattern?: string;
  };
  /** Number columns only: which aggregation the Table view's group summary footer shows for this column. Defaults to `"sum"` when unset — see `ColumnDef.aggregation` in `@/components/board/table/types`. */
  aggregation?: "sum" | "avg" | "min" | "max" | "count";
  /** Dependency columns only: the Date or Timeline column of the same table they schedule. */
  date_column_id?: number | null;
  /** Dependency columns only: how dependent dates move, see `DependencyMode`. Unset (columns saved before modes existed) behaves as `"none"`. */
  dependency_mode?: DependencyMode;
  /** Dependency columns only: lags count working days of the board's calendar. */
  use_working_days?: boolean;
  /** Any column: the "Column description" shown in the header's info popover. */
  description?: string | null;
  /** Any column: the column menu's "Hide column summary", see `ColumnDef.hide_summary` in `@/components/board/table/types`. */
  hide_summary?: boolean;
  /** Hour columns only: "12" (2:30 PM, the default) or "24" (14:30). */
  hour_format?: "12" | "24";
  /** Rating columns only: how many icons the scale has (1 to 10, 5 when unset). */
  rating_max?: number;
  /** Rating columns only: the icon the scale is drawn with (a star when unset). */
  rating_icon?: "star" | "heart" | "thumbs_up" | "smiley";
  /** Progress tracking columns only: the Status columns it tracks and their weight in percent. Unset tracks every Status column equally. */
  progress_columns?: { column_id: number; weight: number }[] | null;
  /** Date columns only: due-date reminder settings, sent daily by the backend's `board:send-due-date-reminders` command — see `ColumnDef.reminder` in `@/components/board/table/types`. */
  reminder?: { enabled: boolean; days_before: number };
  /** Date columns only: fill each new item with its creation date, see `DateAutoFill` in `@/components/board/table/types`. */
  auto_fill?: { enabled: boolean; include_time: boolean } | null;
  /** Date columns only: Deadline mode, the countdown pie next to each date, see `DateDeadline` in `@/components/board/table/types`. */
  deadline?: { enabled: boolean; status_column_id: number | null; done_label_ids: string[]; people_column_id?: number | null } | null;
  /** People columns only: each new item starts with its creator assigned (the gallery's "Reporter"), see `ColumnDef.auto_assign_creator`. */
  auto_assign_creator?: boolean;
  /** Date, Creation log and Last updated columns: how cells show their dates, see `DateDisplay` in `@/components/board/table/types`. */
  date_display?: {
    format: "auto" | "month_day_year" | "day_month_year" | "weekday_month_day" | "month_day" | "us_numeric" | "eu_numeric" | "iso";
    time_format: "12" | "24";
    show_time?: boolean;
  } | null;
};

/**
 * Values the server wrote into a column's empty cells, keyed by item id: dates
 * for a Date column (after "Fill empty cells", or a Creation log / Last updated
 * column changed back into a Date column), user id lists for a People column
 * that assigns item creators (after "Fill empty cells", a new Reporter column,
 * or a Creation log column changed into a People column).
 */
export type FilledColumnValuesDto = Record<string, string | string[]>;

/** Which row a column applies to: a board's own (root) items, or their subitems — two independent column sets, mirroring monday.com's implicit subitem sub-board. */
export type BoardColumnScope = "item" | "subitem";

export type BoardColumnDto = {
  id: number;
  board_id: number;
  /** The tab (view) this column belongs to — columns are independent per tab. */
  board_view_id: number;
  key: string;
  label: string;
  type: BoardColumnType;
  scope: BoardColumnScope;
  position: number;
  width: number;
  config: BoardColumnConfig | null;
  hideable: boolean;
  pinnable: boolean;
  /** Column permissions: who may see this column's values. `null` means everyone. */
  view_restriction: BoardColumnRestriction | null;
  /** Column permissions: who may change this column's values. `null` means everyone. */
  edit_restriction: BoardColumnRestriction | null;
  /** Whether the current user may change this column's cells (board owners always may). */
  can_edit_values: boolean;
  /** Connect boards and Mirror columns only: what they are linked to. Null for every other type. */
  linkage?: BoardColumnLinkageDto | null;
};

/** See {@link BoardColumnDto.linkage}. Boards the viewer may not open are only counted. */
export type BoardColumnLinkageDto = {
  boards: { id: number; name: string }[];
  hidden_board_count: number;
  mirrored_column: { id: number; label: string; board_id: number; board_name: string } | null;
};

/** The people and teams a restricted column lets through, on top of the board owners. */
export type BoardColumnRestriction = {
  user_ids: number[];
  team_ids: number[];
};

export type UpdateBoardColumnPermissionsPayload = {
  view_restriction?: BoardColumnRestriction | null;
  edit_restriction?: BoardColumnRestriction | null;
};

export type BoardGroupDto = {
  id: number;
  board_id: number;
  /** The tab (view) this group belongs to — groups (and therefore their items) are independent per tab. */
  board_view_id: number;
  name: string;
  accent_color: string;
  /** Flags this group as a priority client — separate from any per-item Status/Priority column, this marks the whole client as high-end so their tasks sort above everyone else's. */
  is_priority: boolean;
  position: number;
  /**
   * Root item count (excludes subitems/archived), independent of whether
   * this table's actual rows have been fetched yet — see `GroupSection`'s
   * lazy per-table loading, which uses this to size a table's "N items"
   * label and its loading skeleton before `getItems` resolves.
   */
  item_count: number;
};

/** A `timeline`-type column's value — both `YYYY-MM-DD`. */
export type BoardTimelineValue = { start: string; end: string };

/** A `link`-type column's value — the display text is separate from the URL. */
export type BoardLinkValue = { url: string; text: string };

/** A `time_tracking`-type column's value — see the Table kit's own `TimeTrackingValue` for the field meanings. */
export type BoardTimeTrackingValue = { seconds: number; running_since: string | null; running_user_id?: number | null; action?: "start" | "stop" };

/** One session of a Time Tracking cell, as `BoardItemTimeSessionResource` sends it. */
export interface BoardTimeSessionDto {
  id: number;
  item_id: number;
  column_id: number;
  user_id: number | null;
  user: { id: number; full_name: string; profile_photo_url: string | null } | null;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  source: "timer" | "manual";
  is_manual: boolean;
  edited_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

/** The Time Tracking Log endpoints' answer: the whole log plus the cell's new value. */
export interface BoardTimeTrackingLogDto {
  sessions: BoardTimeSessionDto[];
  value: BoardTimeTrackingValue;
  can_edit: boolean;
  can_manage_others: boolean;
  max_session_seconds: number;
}

/** "Add session manually" and session edits, ISO timestamps with the browser's offset. */
export interface BoardTimeSessionPayload {
  started_at: string;
  ended_at: string;
  user_id?: number;
  client_request_id?: string;
}

/** One file or external link in a `files`-type column's cell, mirrors the Table kit's own `CellFile`. */
export type BoardCellFile = {
  id: string;
  kind?: "file" | "link" | "doc";
  source?: "link" | "google_drive" | "dropbox" | "box" | "onedrive";
  doc_id?: number;
  file_name: string;
  url: string;
  mime_type: string;
  size_bytes: number;
  /** Uploaded images only: real size (after EXIF rotation), so the viewer lays it out without downloading it first. */
  width?: number;
  height?: number;
  /** Uploaded images only: WebP copy of at most 480px, for thumbnails, hover previews and the viewer placeholder. */
  thumb_url?: string | null;
  /** Uploaded images only, when the original is big or heavy: WebP copy of at most 2048px the viewer opens on. */
  preview_url?: string | null;
  preview_width?: number | null;
};

/** A cell value, shaped per the owning column's type — see {@link BoardColumnType}. */
export type BoardItemValue =
  | string
  | number
  | boolean
  | string[]
  | BoardTimelineValue
  | BoardLinkValue
  | BoardTimeTrackingValue
  | BoardCellFile[]
  | null;

export type BoardItemDto = {
  id: number;
  board_id: number;
  group_id: number;
  /** The item this is a subitem of, or null for a top-level (root) item. */
  parent_id: number | null;
  name: string;
  /** Free-form item detail, edited from the item drawer — unlike column `values`, this is a first-class field on the item itself (like `name`), so it needs no backing column to exist. */
  description: string | null;
  position: number;
  /** Flags this individual item (or subitem) as a priority row — the per-row counterpart of `BoardGroupDto.is_priority`, independent of any per-item Status/Priority column. */
  is_priority: boolean;
  values: Record<string, BoardItemValue>;
  /** Each Dependency cell's link settings, `{column_id: {predecessor_id: link}}`. Empty when the call did not load them. */
  dependency_links?: Record<string, Record<string, DependencyLink>>;
  /** Total comments (including replies) on this item — powers the row chat icon. Only `getItems` returns a real count; other calls return 0. */
  comment_count: number;
  /** Whether the viewer is `@mentioned` in one of those comments, which paints the row chat bubble blue instead of gray (monday's tagged state). Only `getItems` loads it; other calls return false. */
  has_viewer_mention?: boolean;
  /** Total attachments across this item's comments — powers the Kanban card's attachment count. Only `getItems` returns a real count; other calls return 0. */
  attachment_count: number;
  /** Total subtask checklist lines — powers the Kanban card's "✓ done/total" badge. Only `getItems` returns a real count; other calls return 0. */
  checklist_total_count: number;
  /** Subtask checklist lines marked done — see {@link checklist_total_count}. */
  checklist_done_count: number;
  /** Direct subitem count — powers the collapsed row's "N Subitems" badge. Only `getItems` returns a real count; other calls return 0. */
  subitem_count: number;
  /**
   * This item's direct subitems — only ever one level deep, since a subitem
   * can't itself have subitems (mirroring monday.com's two-level item/subitem
   * model; the backend rejects a `parent_id` that isn't already a root item).
   * Only `getItems` populates this; every other call (create/rename/update
   * value) returns an empty array. Children never flow through the table's
   * filter/sort/search/group-by pipeline — they only ever render nested
   * beneath their (visible, expanded) parent row.
   */
  children: BoardItemDto[];
  /** The Row menu's "Set recurring..." schedule, when this item has one — only `getItems` populates this; every other call resolves it to null. */
  recurrence: { frequency: "daily" | "weekly" | "monthly"; interval_count: number } | null;
  /** Who created the item, the "Created by" filter and sort field. Null for items created before authors were recorded. */
  created_by_id?: number | null;
  /** ISO timestamp the item was created, the "Creation date" filter and sort field. */
  created_at?: string | null;
  /** ISO timestamp of the latest change to the item or any of its values, the "Last updated" filter and sort field. */
  last_updated_at?: string | null;
  /** Who made the newest recorded change (falls back to the creator), the Last updated column's person. */
  last_updated_by_id?: number | null;
};

/** One page of a table's rows, see `boardContentService.getGroupItemsPage`. */
export type BoardItemsPageDto = {
  items: BoardItemDto[];
  has_more: boolean;
  /** Where the next page starts, the count of rows served so far. */
  next_offset: number;
};

/**
 * A search and/or server filter applied to a board, sent as one request: `search` matches item
 * names and values, `filter` is the toolbar's Person/Quick/Advanced state. How a dashboard asks
 * a big board for its matches a table and a page at a time.
 */
export type BoardItemsNarrowing = {
  search: string;
  filter: BoardItemsServerFilter | null;
};

/** `GET /api/boards/{id}/items?only_counts=1`, matching root rows per table (group id as a string key). */
export type BoardItemsMatchCountsDto = {
  total: number;
  group_counts: Record<string, number>;
};

/** One line of a board item's subtask checklist — see `BoardItemDto.checklist_total_count`. */
export type BoardItemChecklistItemDto = {
  id: number;
  item_id: number;
  label: string;
  is_done: boolean;
  position: number;
};

/** One recorded change of a board item, for the item card's Activity Log tab (`GET /api/boards/{id}/items/{item_id}/activity`). */
export type BoardItemActivityDto = {
  id: number;
  user: {
    id: number;
    full_name: string;
    profile_photo_url: string | null;
    is_deactivated?: boolean;
  } | null;
  /** Set when an automation made the change, the log then credits it instead of the user. */
  automation: { id: number | null; name: string } | null;
  /** Null for a change to the item's own fields, see `column_type` `item_name` and `item_group`. */
  column_id: number | null;
  column_label: string;
  /** A column type, or `item_name` for a rename and `item_group` for a move to another group. */
  column_type: string;
  old_display: string | null;
  new_display: string | null;
  created_at: string;
};

export type BoardItemActivityPageDto = {
  data: BoardItemActivityDto[];
  meta: { current_page: number; last_page: number; total: number };
};

/** Extends {@link BoardItemDto} with the fields the pulse detail drawer shows. */
export type BoardItemDetailDto = BoardItemDto & {
  created_at: string | null;
  group: {
    id: number;
    name: string;
    accent_color: string;
  };
  creator: {
    id: number;
    full_name: string;
    profile_photo_url: string | null;
  } | null;
  checklist_items: BoardItemChecklistItemDto[];
};

/**
 * The serializable subset of `useBoardToolbar` state a view saves/restores.
 * The And/Or groups, top-level operator and Quick filters column choice are
 * optional, since views saved before they existed do not carry them.
 */
export type BoardFilterState = BoardToolbarFilterState;

export type BoardViewDto = {
  id: number;
  board_id: number;
  label: string;
  /** Which content the tab renders — see `BoardViewKind` (@/components/board/boardViewTypes). Set once at creation and immutable afterward. */
  view_type: BoardViewKind;
  /**
   * Set on a filter view: the tab whose items, groups and columns this tab
   * shows (normally the Main table). Everything it shows is shared with that
   * tab, only its filter/sort/display settings are its own. Null when the tab
   * owns its data. Missing on responses from before filter views existed.
   */
  source_view_id?: number | null;
  /** Markdown source for a `doc`-type view (see `BoardDocView`) — null/unused for every other kind. */
  doc_content: string | null;
  /** Chart type/data source/grouping for a `chart`-type view (seeds the tab's Chart widget, see `BoardChartConfigService::starterWidgetSettings`) — null/unused for every other kind. */
  chart_config: BoardChartConfig | null;
  /** Date columns, coloring, group filter and week start for a `calendar`-type view (see `BoardCalendar`), null/unused for every other kind. */
  calendar_config?: BoardCalendarConfig | null;
  /** Bar source, coloring, group filter, view toggles and baseline for a `gantt`-type view (see `GanttChart`), null/unused for every other kind. */
  gantt_config?: BoardGanttConfig | null;
  /** A single emoji carried by the tab; null renders the view type's icon. */
  emoji: string | null;
  /** Short explanation of what the tab is for, shown in its hover card and the "Manage views" panel. */
  description: string | null;
  position: number;
  is_primary: boolean;
  /** Sorts ahead of unpinned tabs (behind the primary tab) whenever the viewer has no personal tab order saved. */
  pinned: boolean;
  /** While locked, nobody can rename/delete/duplicate the view or save filter/sort/display changes to it. */
  is_locked: boolean;
  locked_by_id: number | null;
  filter_state: BoardFilterState | null;
  sort_state: BoardSortRule[] | null;
  group_by_option_id: string | null;
  hidden_column_ids: string[] | null;
  pinned_column_ids: string[] | null;
  row_height: BoardRowHeight;
  /** Missing on views saved before the "Header height" setting existed, read as `"single"`. */
  header_height?: BoardHeaderHeight;
  conditional_color_rules: BoardConditionalColorRule[] | null;
  created_at: string | null;
  updated_at: string | null;
  creator: {
    id: number;
    full_name: string;
    profile_photo_url: string | null;
  } | null;
};

/**
 * `GET /api/boards/{board_id}/views`, the board's tabs plus the authenticated
 * viewer's own tab preferences for this board: their personal order (if they
 * ever saved one), the tabs they hid and the tab they want opened first.
 */
export type BoardViewsIndexDto = {
  views: BoardViewDto[];
  personal_order: number[] | null;
  /** Tabs the viewer hid for themselves ("Hide view for me"). */
  personal_hidden_view_ids: number[];
  /** The tab the viewer wants opened first when they open the board, or null for the primary tab. */
  personal_default_view_id: number | null;
  /** The viewer's remembered, unsaved toolbar changes per view id. Only views they changed have an entry. */
  personal_states: Record<string, BoardViewPersonalStateDto>;
};

/**
 * One viewer's remembered toolbar changes to one view ("Remember my filters"):
 * what they filtered, sorted, hid or grouped by without saving it to the view.
 * Private to them, and replayed instead of the view's saved state until they
 * reset it or it matches the view again.
 */
/** `PUT /api/boards/{board_id}/views/preferences` payload and response. Only the fields sent are changed. */
export type BoardViewPreferencesDto = {
  personal_hidden_view_ids: number[];
  personal_default_view_id: number | null;
};

export type BoardViewPersonalStateDto = {
  filter_state: BoardFilterState | null;
  sort_state: Omit<BoardSortRule, "id">[] | null;
  hidden_column_ids: string[] | null;
  group_by_option_id: string | null;
};

/** A personal, named filter one viewer saved on a board (the Filter panel's "Saved filters"). */
export type BoardSavedFilterDto = {
  id: number;
  name: string;
  filter_state: BoardFilterState;
  created_at: string;
};

export type CreateBoardColumnPayload = {
  /** Which tab (view) the new column belongs to. */
  view_id: number;
  key: string;
  label: string;
  type: BoardColumnType;
  /** Defaults to "item" server-side when omitted. Immutable after creation — not part of {@link UpdateBoardColumnPayload}. */
  scope?: BoardColumnScope;
  position?: number;
  width?: number;
  config?: BoardColumnConfig | null;
  hideable?: boolean;
  pinnable?: boolean;
};

export type UpdateBoardColumnPayload = Partial<Omit<CreateBoardColumnPayload, "key" | "scope">>;

/**
 * PATCH /api/boards/{board_id}/columns/reorder — a column-header
 * drag-and-drop reorder within one scope (main table header or subitem
 * header). `view_id` defaults to the board's primary tab server-side when
 * omitted, mirroring every other per-tab column endpoint.
 */
export type ReorderBoardColumnsPayload = {
  scope: BoardColumnScope;
  view_id?: number;
  ordered_ids: number[];
};

export type CreateBoardGroupPayload = {
  /** Which tab (view) the new group belongs to. */
  view_id: number;
  name: string;
  accent_color?: string;
  is_priority?: boolean;
  position?: number;
};

export type UpdateBoardGroupPayload = Partial<CreateBoardGroupPayload>;

/**
 * `GET /api/boards/{board_id}/groups` — a tab's tables plus the authenticated
 * viewer's own collapsed/expanded state for them, if they've ever saved one
 * for this tab. Only the *collapsed* ids are ever sent, so this stays a small
 * payload even for a tab with hundreds of tables.
 */
export type BoardGroupsIndexDto = {
  groups: BoardGroupDto[];
  collapsed_group_ids: number[];
};

/** `PUT /api/boards/{board_id}/groups/collapsed-state` — saves the viewer's own collapsed/expanded set for one tab's tables. */
export type UpdateGroupCollapseStatePayload = {
  /** Which tab (view) this collapse state applies to. Defaults to the board's primary tab server-side when omitted. */
  view_id?: number;
  collapsed_group_ids: number[];
};

/**
 * One option in the Tags column's board-wide list — shared across every
 * `tags`-type column on the same board (unlike Status/Dropdown, whose options
 * live per-column in `BoardColumnDto.config.options`), mirroring monday.com's
 * own Tags column.
 */
export type BoardTagDto = {
  id: number;
  board_id: number;
  label: string;
  color: string;
  position: number;
  /** Items using the tag, sent by the list endpoint only. */
  usage_count?: number;
};

export type CreateBoardTagPayload = {
  label: string;
  color: string;
};

export type UpdateBoardTagPayload = Partial<CreateBoardTagPayload> & { position?: number };

export type CreateBoardItemPayload = {
  name: string;
  description?: string | null;
  /** Required unless `parent_id` is given — a subitem inherits its group from its parent. */
  group_id?: number;
  /** Creates a subitem of this item instead of a top-level row. */
  parent_id?: number;
  /** Creates the row as the next sibling of this item (same table, same parent), shifting later siblings down. Row menu's "Create new item below". */
  after_item_id?: number;
  position?: number;
  is_priority?: boolean;
  values?: Record<string, BoardItemValue>;
};

/** Row menu's "Convert to subitem" / "Convert to item" / "Move to item". `group_id` is only read when `parent_id` is null, it names the table the promoted row lands in. */
export type UpdateBoardItemParentPayload = {
  parent_id: number | null;
  group_id?: number;
};

export type UpdateBoardItemPayload = {
  name?: string;
  description?: string | null;
  group_id?: number;
  position?: number;
  is_priority?: boolean;
};

/**
 * PATCH /api/boards/{board_id}/items/reorder — a drag-and-drop reorder.
 * `"root"` resequences a table's root items, optionally moving the dragged
 * one (`moved_item_id`) into a *different* table (`target_group_id`) at an
 * arbitrary position; `source_group_id`/`source_ordered_ids` resequence the
 * vacated table's remaining items on a cross-table move. `"subitem"`
 * resequences one item's subitems — subitems never change parent through
 * this endpoint.
 */
export type ReorderBoardItemsPayload =
  | {
      scope: "root";
      moved_item_id: number;
      target_group_id: number;
      target_ordered_ids: number[];
      source_group_id?: number;
      source_ordered_ids?: number[];
    }
  | {
      scope: "subitem";
      target_parent_id: number;
      target_ordered_ids: number[];
    };

export type CreateChecklistItemPayload = {
  label: string;
};

export type UpdateChecklistItemPayload = {
  label?: string;
  is_done?: boolean;
};

/** Saves/creates a view — this is also the "save filters for this board view" payload. */
/** The filter slice `GET /api/boards/{board_id}/items` narrows rows by (see `boardContentService.getItems`). */
export type BoardItemsServerFilter = {
  filter_state: Pick<
    BoardFilterState,
    | "selected_person_ids"
    | "selected_team_ids"
    | "person_column_ids"
    | "quick_filter_selections"
    | "quick_filter_exclusions"
    | "advanced_filter_rows"
    | "advanced_filter_groups"
    | "advanced_filter_operator"
    | "include_subitems"
  >;
  /** The viewer's own date, `YYYY-MM-DD`. */
  today: string;
  /** The viewer's IANA time zone, which turns Creation date and Last updated timestamps into the days they see. */
  timezone: string;
};

/**
 * POST /api/boards/{board_id}/views/{view_id}/duplicate. With no payload it is
 * the tab menu's plain "Duplicate". The toolbar's "Save as new view" also sends
 * the label and the live filter/sort/display state, which the API saves on the
 * copy after remapping column and group ids onto the copied ones.
 */
export type DuplicateBoardViewPayload = {
  label?: string;
  filter_state?: BoardFilterState | null;
  sort_state?: BoardSortRule[] | null;
  group_by_option_id?: string | null;
  hidden_column_ids?: string[] | null;
  pinned_column_ids?: string[] | null;
  row_height?: BoardRowHeight;
  header_height?: BoardHeaderHeight;
  conditional_color_rules?: BoardConditionalColorRule[] | null;
};

export type SaveBoardViewPayload = {
  label?: string;
  /** Only meaningful on creation — the backend ignores it on update (a view's type is immutable). Defaults to `"table"` when omitted. */
  view_type?: BoardViewKind;
  /**
   * Only read on creation. Omitted, a Table/Gantt/Calendar tab becomes a filter
   * view of the Main table; a view id links it to that view's data and null
   * gives it its own, empty data.
   */
  source_view_id?: number | null;
  emoji?: string | null;
  description?: string | null;
  position?: number;
  is_primary?: boolean;
  filter_state?: BoardFilterState | null;
  sort_state?: BoardSortRule[] | null;
  group_by_option_id?: string | null;
  hidden_column_ids?: string[] | null;
  pinned_column_ids?: string[] | null;
  row_height?: BoardRowHeight;
  header_height?: BoardHeaderHeight;
  conditional_color_rules?: BoardConditionalColorRule[] | null;
  /** Markdown source, saved by a `doc`-type view's autosave. */
  doc_content?: string | null;
  /** Chart type/data source/grouping, saved whenever a `chart`-type view's config panel changes. */
  chart_config?: BoardChartConfig | null;
  /** Saved whenever a `calendar`-type view's settings or filter change. */
  calendar_config?: BoardCalendarConfig | null;
  /** Saved whenever a `gantt`-type view's settings, filter or baseline change. */
  gantt_config?: BoardGanttConfig | null;
};

/** One table (group) of a board an item can be moved into, see {@link BoardItemMoveTargetDto}. */
export type BoardItemMoveTargetGroupDto = {
  id: number;
  name: string;
  accent_color: string;
};

/** A board the item drawer's "Move to board" action can move an item into, with its tables. */
export type BoardItemMoveTargetDto = {
  id: number;
  label: string;
  groups: BoardItemMoveTargetGroupDto[];
};

/** Where the item drawer's "Move to board" action lands an item. */
export type MoveBoardItemToBoardPayload = {
  target_board_id: number;
  target_group_id: number;
};

/** One group of a connected board, see {@link ConnectItemsResponseDto}. */
export type ConnectBoardGroupDto = {
  id: number;
  name: string;
  color: string;
};

/** One column of a connected board, offered in the picker's "Choose columns to search". */
export type ConnectBoardColumnDto = {
  id: number;
  label: string;
  type: BoardColumnType;
  is_searchable: boolean;
};

/** One item of a connected board. `group_id` is null when it lives in another tab of that board. */
export type ConnectBoardItemDto = {
  id: number;
  name: string;
  group_id: number | null;
  color: string | null;
  view_id: number | null;
  created_at: string | null;
  /** Searchable text of each cell, keyed by column id. */
  texts: Record<string, string>;
  /** Raw values of the mirrored columns, keyed by column id. */
  values: Record<string, BoardItemValue>;
};

export type ConnectBoardDto = {
  id: number;
  name: string;
  view_id: number | null;
  can_add_items: boolean;
  groups: ConnectBoardGroupDto[];
  columns: ConnectBoardColumnDto[];
  items: ConnectBoardItemDto[];
  /** This board's columns shown by Mirror columns reading through the Connect boards column. */
  mirrored_columns: { id: number; label: string; type: BoardColumnType; options: BoardColumnOption[] }[];
};

/** GET /api/boards/{id}/columns/{column_id}/connect-items, a Connect boards column's picker data. */
export type ConnectItemsResponseDto = {
  boards: ConnectBoardDto[];
  /** Connected boards the viewer may not open, left out of `boards`. */
  hidden_board_count: number;
};

/** One connected board in "Connected board column settings". `name` and `path` are null/empty for a board the viewer may not open. */
export type ConnectedBoardSummaryDto = {
  id: number;
  name: string | null;
  is_private: boolean;
  is_accessible: boolean;
  /** Workspace, then each folder down to the board. */
  path: string[];
};

/** GET /api/boards/{id}/columns/{column_id}/connect-settings */
export type ConnectSettingsResponseDto = {
  boards: ConnectedBoardSummaryDto[];
  allow_multiple_items: boolean;
  two_way: boolean;
};

/** PUT /api/boards/{id}/columns/{column_id}/connect-settings */
export type UpdateConnectSettingsPayload = {
  linked_board_ids: number[];
  allow_multiple_items: boolean;
  two_way: boolean;
};
