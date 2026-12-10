import { apiClient } from "@/lib/api-client";
import type { DependencyLinkType } from "@/components/board/table/types";
import type {
  BoardColumnDto,
  ConnectItemsResponseDto,
  ConnectSettingsResponseDto,
  UpdateConnectSettingsPayload,
  BoardGroupDto,
  BoardGroupsIndexDto,
  BoardItemActivityPageDto,
  BoardItemChecklistItemDto,
  BoardItemDetailDto,
  BoardItemDto,
  BoardItemsPageDto,
  BoardItemMoveTargetDto,
  BoardItemValue,
  BoardTimeSessionPayload,
  BoardTimeTrackingLogDto,
  BoardTagDto,
  FilledColumnValuesDto,
  BoardViewDto,
  BoardViewsIndexDto,
  BoardViewPreferencesDto,
  BoardViewPersonalStateDto,
  BoardSavedFilterDto,
  BoardFilterState,
  CreateBoardColumnPayload,
  CreateBoardGroupPayload,
  CreateBoardItemPayload,
  CreateBoardTagPayload,
  CreateChecklistItemPayload,
  MoveBoardItemToBoardPayload,
  ReorderBoardColumnsPayload,
  ReorderBoardItemsPayload,
  BoardItemsServerFilter,
  BoardItemsNarrowing,
  BoardItemsMatchCountsDto,
  DuplicateBoardViewPayload,
  SaveBoardViewPayload,
  UpdateBoardColumnPayload,
  UpdateBoardColumnPermissionsPayload,
  UpdateBoardGroupPayload,
  UpdateBoardItemParentPayload,
  UpdateBoardItemPayload,
  UpdateBoardTagPayload,
  UpdateChecklistItemPayload,
  UpdateGroupCollapseStatePayload,
} from "@/types/board-content";

/** What `duplicateItems()` copies along with each row. */
export interface DuplicateItemsOptions {
  with_subitems?: boolean;
  with_updates?: boolean;
}

/** One id per duplicate click, the API answers a repeat of it with the copies it already made. */
const createRequestKey = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `duplicate-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** The query string of a search and/or filter, the same shape `getItems` sends for each on its own. */
const narrowingParams = (view_id: number | null | undefined, narrowing: BoardItemsNarrowing): URLSearchParams => {
  const params = new URLSearchParams();
  if (view_id) params.set("view_id", String(view_id));
  if (narrowing.search) params.set("search", narrowing.search);
  if (narrowing.filter) {
    params.set("filter_state", JSON.stringify(narrowing.filter.filter_state));
    params.set("today", narrowing.filter.today);
    params.set("timezone", narrowing.filter.timezone);
  }
  return params;
};

/**
 * Talks to the Laravel "table board" engine (`App\Http\Controllers\Board\*`)
 * — the reusable backend for any board's tables (groups), items, columns and
 * saved views. Mirrors {@link import("./workspace.service").workspaceService}'s
 * style: every call goes through the shared `apiClient`.
 */
export const boardContentService = {
  /** GET /api/boards/{board_id}/columns — scoped to `view_id` (a tab), defaulting to the board's primary tab. */
  async getColumns(board_id: number, view_id?: number | null): Promise<BoardColumnDto[]> {
    const query = view_id ? `?view_id=${view_id}` : "";
    const response = await apiClient.get<{ data: BoardColumnDto[] }>(`/api/boards/${board_id}/columns${query}`);
    return response.data;
  },

  /** POST /api/boards/{board_id}/columns */
  async createColumn(board_id: number, payload: CreateBoardColumnPayload): Promise<BoardColumnDto> {
    return (await this.createColumnWithValues(board_id, payload)).column;
  },

  /**
   * POST /api/boards/{board_id}/columns, also returning the values the server wrote into the
   * existing items' cells (a new Reporter column assigns each item's creator right away).
   */
  async createColumnWithValues(
    board_id: number,
    payload: CreateBoardColumnPayload
  ): Promise<{ column: BoardColumnDto; filled_values: FilledColumnValuesDto }> {
    const response = await apiClient.post<{ column: BoardColumnDto; filled_values?: FilledColumnValuesDto }>(`/api/boards/${board_id}/columns`, payload);
    return { column: response.column, filled_values: response.filled_values ?? {} };
  },

  /** PATCH /api/boards/{board_id}/columns/{column_id} */
  async updateColumn(board_id: number, column_id: number, payload: UpdateBoardColumnPayload): Promise<BoardColumnDto> {
    const response = await apiClient.patch<{ column: BoardColumnDto }>(
      `/api/boards/${board_id}/columns/${column_id}`,
      payload
    );
    return response.column;
  },

  /**
   * PATCH /api/boards/{board_id}/columns/{column_id} with a new `type`. Also returns the values the
   * server wrote into empty cells: dates when a Creation log or Last updated column becomes a Date
   * column, creators when a Creation log becomes a People column.
   */
  async changeColumnType(
    board_id: number,
    column_id: number,
    payload: UpdateBoardColumnPayload
  ): Promise<{ column: BoardColumnDto; filled_values: FilledColumnValuesDto }> {
    const response = await apiClient.patch<{ column: BoardColumnDto; filled_values?: FilledColumnValuesDto }>(
      `/api/boards/${board_id}/columns/${column_id}`,
      payload
    );
    return { column: response.column, filled_values: response.filled_values ?? {} };
  },

  /** POST /api/boards/{board_id}/columns/{column_id}/fill-dates, a Date column's "Fill empty cells" with each item's creation date. */
  async fillDateColumn(board_id: number, column_id: number): Promise<FilledColumnValuesDto> {
    const response = await apiClient.post<{ filled_values?: FilledColumnValuesDto }>(`/api/boards/${board_id}/columns/${column_id}/fill-dates`, {});
    return response.filled_values ?? {};
  },

  /** POST /api/boards/{board_id}/columns/{column_id}/fill-creators, a People column's "Fill empty cells" with each item's creator. */
  async fillCreatorColumn(board_id: number, column_id: number): Promise<FilledColumnValuesDto> {
    const response = await apiClient.post<{ filled_values?: FilledColumnValuesDto }>(`/api/boards/${board_id}/columns/${column_id}/fill-creators`, {});
    return response.filled_values ?? {};
  },

  /** PATCH /api/boards/{id}/columns/{column_id}/permissions, board owners only. */
  async updateColumnPermissions(board_id: number, column_id: number, payload: UpdateBoardColumnPermissionsPayload): Promise<BoardColumnDto> {
    const response = await apiClient.patch<{ column: BoardColumnDto }>(
      `/api/boards/${board_id}/columns/${column_id}/permissions`,
      payload
    );
    return response.column;
  },

  /** PATCH /api/boards/{board_id}/columns/{column_id}/move */
  /** GET /api/boards/{board_id}/columns/{column_id}/connect-items, the connected boards' groups, columns and items for a Connect boards cell. */
  async getConnectItems(board_id: number, column_id: number): Promise<ConnectItemsResponseDto> {
    return apiClient.get<ConnectItemsResponseDto>(`/api/boards/${board_id}/columns/${column_id}/connect-items`);
  },

  /** GET /api/boards/{board_id}/columns/{column_id}/connect-settings, the connected boards listed in "Connected board column settings". */
  async getConnectSettings(board_id: number, column_id: number): Promise<ConnectSettingsResponseDto> {
    return apiClient.get<ConnectSettingsResponseDto>(`/api/boards/${board_id}/columns/${column_id}/connect-settings`);
  },

  /** PUT /api/boards/{board_id}/columns/{column_id}/connect-settings, the Connect boards column's "Boards settings". */
  async updateConnectSettings(board_id: number, column_id: number, payload: UpdateConnectSettingsPayload): Promise<BoardColumnDto> {
    const response = await apiClient.put<{ column: BoardColumnDto }>(`/api/boards/${board_id}/columns/${column_id}/connect-settings`, payload);
    return response.column;
  },

  async moveColumn(board_id: number, column_id: number, position: number): Promise<BoardColumnDto> {
    const response = await apiClient.patch<{ column: BoardColumnDto }>(
      `/api/boards/${board_id}/columns/${column_id}/move`,
      { position }
    );
    return response.column;
  },

  /** DELETE /api/boards/{board_id}/columns/{column_id} */
  async deleteColumn(board_id: number, column_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/columns/${column_id}`);
  },

  /**
   * PATCH /api/boards/{board_id}/columns/reorder — column-header
   * drag-and-drop reordering (main table or subitem header), resequenced
   * server-side in one transaction, mirroring `reorderItems`.
   */
  async reorderColumns(board_id: number, payload: ReorderBoardColumnsPayload): Promise<BoardColumnDto[]> {
    const response = await apiClient.patch<{ data: BoardColumnDto[] }>(`/api/boards/${board_id}/columns/reorder`, payload);
    return response.data;
  },

  /** POST /api/boards/{board_id}/columns/{column_id}/duplicate — column menu's "Duplicate column". */
  async duplicateColumn(board_id: number, column_id: number, with_values: boolean): Promise<BoardColumnDto> {
    const response = await apiClient.post<{ column: BoardColumnDto }>(
      `/api/boards/${board_id}/columns/${column_id}/duplicate`,
      { with_values }
    );
    return response.column;
  },

  /** POST /api/boards/{board_id}/columns/{column_id}/duplicate — column menu's "Duplicate to another board", never carries cell values across, since the target board's items are a different set of rows. */
  async duplicateColumnToBoard(board_id: number, column_id: number, target_board_id: number): Promise<BoardColumnDto> {
    const response = await apiClient.post<{ column: BoardColumnDto }>(
      `/api/boards/${board_id}/columns/${column_id}/duplicate`,
      { target_board_id }
    );
    return response.column;
  },

  /** GET /api/boards/{board_id}/groups — a tab's tables (any number, 1…N) plus the viewer's own collapsed/expanded state for them, scoped to `view_id`, defaulting to the board's primary tab. */
  async getGroups(board_id: number, view_id?: number | null): Promise<BoardGroupsIndexDto> {
    const query = view_id ? `?view_id=${view_id}` : "";
    const response = await apiClient.get<{ data: BoardGroupDto[]; collapsed_group_ids: number[] }>(
      `/api/boards/${board_id}/groups${query}`
    );
    return { groups: response.data, collapsed_group_ids: response.collapsed_group_ids };
  },

  /** POST /api/boards/{board_id}/groups — add a new table to the board. */
  async createGroup(board_id: number, payload: CreateBoardGroupPayload): Promise<BoardGroupDto> {
    const response = await apiClient.post<{ group: BoardGroupDto }>(`/api/boards/${board_id}/groups`, payload);
    return response.group;
  },

  /** PATCH /api/boards/{board_id}/groups/{group_id} */
  async updateGroup(board_id: number, group_id: number, payload: UpdateBoardGroupPayload): Promise<BoardGroupDto> {
    const response = await apiClient.patch<{ group: BoardGroupDto }>(
      `/api/boards/${board_id}/groups/${group_id}`,
      payload
    );
    return response.group;
  },

  /**
   * PATCH /api/boards/{board_id}/groups/{group_id}/move, group menu's "Move group". `position` is the
   * zero-based slot among the tab's groups. Resolves with the moved group plus the whole resequenced
   * list, so the caller can reconcile every position at once.
   */
  async moveGroup(board_id: number, group_id: number, position: number): Promise<{ group: BoardGroupDto; groups: BoardGroupDto[] }> {
    return apiClient.patch<{ group: BoardGroupDto; groups: BoardGroupDto[] }>(`/api/boards/${board_id}/groups/${group_id}/move`, { position });
  },

  /** PATCH /api/boards/{board_id}/groups/{group_id}/archive, group menu's "Archive group". Hides the table until it is restored from the board's archive panel. */
  async archiveGroup(board_id: number, group_id: number): Promise<BoardGroupDto> {
    const response = await apiClient.patch<{ group: BoardGroupDto }>(`/api/boards/${board_id}/groups/${group_id}/archive`);
    return response.group;
  },

  /** DELETE /api/boards/{board_id}/groups/{group_id} — cascades to its items. */
  async deleteGroup(board_id: number, group_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/groups/${group_id}`);
  },

  /**
   * PUT /api/boards/{board_id}/groups/collapsed-state — saves the viewer's own
   * collapsed/expanded set for this tab's tables (group headers, toggled from
   * `GroupHeaderBar`/`CollapsedGroupSummaryRow`), so it's restored the next
   * time they open this tab. Only the *collapsed* ids are ever sent, keeping
   * this cheap even for a tab with hundreds of tables.
   */
  async updateGroupCollapseState(board_id: number, payload: UpdateGroupCollapseStatePayload): Promise<number[]> {
    const response = await apiClient.put<{ collapsed_group_ids: number[] }>(
      `/api/boards/${board_id}/groups/collapsed-state`,
      payload
    );
    return response.collapsed_group_ids;
  },

  /** POST /api/boards/{board_id}/groups/{group_id}/duplicate — group menu's "Duplicate this group". The response only carries the new group itself (no items), so a `with_items` duplicate still needs a follow-up `getItems` to pick up the copied rows under their real ids. */
  async duplicateGroup(board_id: number, group_id: number, with_items: boolean): Promise<BoardGroupDto> {
    const response = await apiClient.post<{ group: BoardGroupDto }>(
      `/api/boards/${board_id}/groups/${group_id}/duplicate`,
      { with_items }
    );
    return response.group;
  },

  /**
   * GET /api/boards/{board_id}/tags — the Tags column's board-wide option
   * list, shared across every Tags column on this board (unlike
   * Status/Dropdown's own per-column `config.options`). Board-wide rather
   * than per-tab, so this isn't scoped by `view_id`.
   */
  async getTags(board_id: number): Promise<BoardTagDto[]> {
    const response = await apiClient.get<{ data: BoardTagDto[] }>(`/api/boards/${board_id}/tags`);
    return response.data;
  },

  /** POST /api/boards/{board_id}/tags — a Tags cell's own "Create new tag", or the column's "Manage tags" modal. */
  async createTag(board_id: number, payload: CreateBoardTagPayload): Promise<BoardTagDto> {
    const response = await apiClient.post<{ tag: BoardTagDto }>(`/api/boards/${board_id}/tags`, payload);
    return response.tag;
  },

  /** PATCH /api/boards/{board_id}/tags/{tag_id} — "Manage tags" modal's recolor/rename. */
  async updateTag(board_id: number, tag_id: number, payload: UpdateBoardTagPayload): Promise<BoardTagDto> {
    const response = await apiClient.patch<{ tag: BoardTagDto }>(`/api/boards/${board_id}/tags/${tag_id}`, payload);
    return response.tag;
  },

  /** DELETE /api/boards/{board_id}/tags/{tag_id} */
  async deleteTag(board_id: number, tag_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/tags/${tag_id}`);
  },

  /**
   * GET /api/boards/{board_id}/items — scoped to `view_id` (a tab),
   * defaulting to the board's primary tab, optionally narrowed by a
   * server-side `search` term.
   *
   * `group_ids`, when given, narrows the response to just those tables
   * (groups) — used by `GroupSection`'s lazy per-table loading so opening a
   * tab with many/large tables doesn't fetch every row up front. Omitted,
   * every table in the tab is returned, unchanged from before.
   */
  async getItems(
    board_id: number,
    view_id?: number | null,
    search?: string,
    group_ids?: number[],
    filter?: BoardItemsServerFilter,
    item_ids?: number[]
  ): Promise<BoardItemDto[]> {
    const params = new URLSearchParams();
    if (view_id) params.set("view_id", String(view_id));
    if (search) params.set("search", search);
    group_ids?.forEach((group_id) => params.append("group_ids[]", String(group_id)));
    // Only these root rows, how the board reloads what an automation just changed.
    item_ids?.forEach((item_id) => params.append("item_ids[]", String(item_id)));
    // Server-side filtering (`BoardItemFilterService::applyFilterState()`): only
    // the rows matching the toolbar's Person/Quick/Advanced filters come back.
    // `today` keeps relative dates ("This week") in the viewer's own time zone.
    if (filter) {
      params.set("filter_state", JSON.stringify(filter.filter_state));
      params.set("today", filter.today);
      params.set("timezone", filter.timezone);
    }
    const query = params.toString() ? `?${params.toString()}` : "";
    const response = await apiClient.get<{ data: BoardItemDto[] }>(`/api/boards/${board_id}/items${query}`);
    return response.data;
  },

  /**
   * GET /api/boards/{board_id}/items?group_ids[]=&limit=&offset= , one page of a single table,
   * in its row order. How a very large table streams in as the viewer scrolls (see
   * `TableBoardBody`'s `requestGroupItems`) instead of arriving in one huge response.
   */
  async getGroupItemsPage(
    board_id: number,
    view_id: number | null | undefined,
    group_id: number,
    offset: number,
    limit: number
  ): Promise<BoardItemsPageDto> {
    const params = new URLSearchParams();
    if (view_id) params.set("view_id", String(view_id));
    params.append("group_ids[]", String(group_id));
    params.set("limit", String(limit));
    params.set("offset", String(offset));
    const response = await apiClient.get<{ data: BoardItemDto[]; meta: { has_more: boolean; next_offset: number } }>(
      `/api/boards/${board_id}/items?${params.toString()}`
    );
    return { items: response.data, has_more: response.meta.has_more, next_offset: response.meta.next_offset };
  },

  /**
   * GET /api/boards/{board_id}/items?only_counts=1 with a search and/or filter: how many root
   * rows match in each table, no rows. Lets a dashboard show a board's match count and its
   * matching tables before any row downloads.
   */
  async getNarrowedMatchCounts(
    board_id: number,
    view_id: number | null | undefined,
    narrowing: BoardItemsNarrowing,
    signal?: AbortSignal
  ): Promise<BoardItemsMatchCountsDto> {
    const params = narrowingParams(view_id, narrowing);
    params.set("only_counts", "1");
    const response = await apiClient.get<{ meta: BoardItemsMatchCountsDto }>(`/api/boards/${board_id}/items?${params.toString()}`, { signal });
    return { total: response.meta.total, group_counts: response.meta.group_counts ?? {} };
  },

  /**
   * One page of a table's rows matching a search and/or filter, in row order. `limit` omitted
   * returns every remaining match of that table (a folded table's summary needs them all).
   */
  async getNarrowedGroupItemsPage(
    board_id: number,
    view_id: number | null | undefined,
    narrowing: BoardItemsNarrowing,
    group_id: number,
    offset: number,
    limit: number | null
  ): Promise<BoardItemsPageDto> {
    const params = narrowingParams(view_id, narrowing);
    params.append("group_ids[]", String(group_id));
    if (limit === null) {
      const response = await apiClient.get<{ data: BoardItemDto[] }>(`/api/boards/${board_id}/items?${params.toString()}`);
      return { items: response.data, has_more: false, next_offset: offset + response.data.length };
    }
    params.set("limit", String(limit));
    params.set("offset", String(offset));
    const response = await apiClient.get<{ data: BoardItemDto[]; meta: { has_more: boolean; next_offset: number } }>(
      `/api/boards/${board_id}/items?${params.toString()}`
    );
    return { items: response.data, has_more: response.meta.has_more, next_offset: response.meta.next_offset };
  },

  /** GET /api/boards/{board_id}/items/{item_id} — resolves a pulse for the item detail drawer. */
  async getItem(board_id: number, item_id: number): Promise<BoardItemDetailDto> {
    return apiClient.get<BoardItemDetailDto>(`/api/boards/${board_id}/items/${item_id}`);
  },

  /** GET /api/boards/{board_id}/items/{item_id}/activity, the item card's Activity Log, newest first. */
  async getItemActivity(board_id: number, item_id: number, page = 1): Promise<BoardItemActivityPageDto> {
    return apiClient.get<BoardItemActivityPageDto>(`/api/boards/${board_id}/items/${item_id}/activity?page=${page}`);
  },

  /** POST /api/boards/{board_id}/items */
  async createItem(board_id: number, payload: CreateBoardItemPayload): Promise<BoardItemDto> {
    const response = await apiClient.post<{ item: BoardItemDto }>(`/api/boards/${board_id}/items`, payload);
    return response.item;
  },

  /** PATCH /api/boards/{board_id}/items/{item_id} — rename or move to a different table. */
  async updateItem(board_id: number, item_id: number, payload: UpdateBoardItemPayload): Promise<BoardItemDto> {
    const response = await apiClient.patch<{ item: BoardItemDto }>(
      `/api/boards/${board_id}/items/${item_id}`,
      payload
    );
    return response.item;
  },

  /**
   * PATCH /api/boards/{board_id}/items/{item_id}/parent, row menu's "Convert to
   * subitem" / "Convert to item" and a subitem's "Move to item". The response
   * carries the row's new `parent_id`, `group_id`, `position` and re-keyed
   * `values`, but none of the rollup counts (only `getItems` returns those).
   */
  async updateItemParent(board_id: number, item_id: number, payload: UpdateBoardItemParentPayload): Promise<BoardItemDto> {
    const response = await apiClient.patch<{ item: BoardItemDto }>(
      `/api/boards/${board_id}/items/${item_id}/parent`,
      payload
    );
    return response.item;
  },

  /** PATCH /api/boards/{board_id}/items/{item_id}/values — inline cell edits. */
  async updateItemValues(
    board_id: number,
    item_id: number,
    values: Record<string, BoardItemValue>
  ): Promise<BoardItemDto> {
    const response = await apiClient.patch<{ item: BoardItemDto }>(
      `/api/boards/${board_id}/items/${item_id}/values`,
      { values }
    );
    return response.item;
  },

  /**
   * PATCH /api/boards/{board_id}/items/{item_id}/values, also returning the
   * other items whose dates moved because they depend on this one.
   */
  async updateItemValuesWithMoves(
    board_id: number,
    item_id: number,
    values: Record<string, BoardItemValue>
  ): Promise<{ item: BoardItemDto; moved_items: BoardItemDto[] }> {
    const response = await apiClient.patch<{ item: BoardItemDto; moved_items?: BoardItemDto[] }>(
      `/api/boards/${board_id}/items/${item_id}/values`,
      { values }
    );
    return { item: response.item, moved_items: response.moved_items ?? [] };
  },

  /** PUT /api/boards/{board_id}/items/{item_id}/dependencies/{column_id}: replaces a Dependency cell's links and returns every item whose date moved. */
  async updateItemDependencies(
    board_id: number,
    item_id: number,
    column_id: number,
    links: { predecessor_id: number; type?: DependencyLinkType; lag_days?: number | null }[]
  ): Promise<{ item: BoardItemDto; moved_items: BoardItemDto[] }> {
    const response = await apiClient.put<{ item: BoardItemDto; moved_items?: BoardItemDto[] }>(
      `/api/boards/${board_id}/items/${item_id}/dependencies/${column_id}`,
      { links }
    );
    return { item: response.item, moved_items: response.moved_items ?? [] };
  },

  /** GET /api/boards/{board_id}/items/{item_id}/time-tracking/{column_id}/sessions: a Time Tracking cell's Time Tracking Log. */
  async getTimeSessions(board_id: number, item_id: number, column_id: number): Promise<BoardTimeTrackingLogDto> {
    return apiClient.get<BoardTimeTrackingLogDto>(timeSessionsPath(board_id, item_id, column_id));
  },

  /** POST .../time-tracking/{column_id}/sessions: "Add session manually". */
  async addTimeSession(board_id: number, item_id: number, column_id: number, payload: BoardTimeSessionPayload): Promise<BoardTimeTrackingLogDto> {
    return apiClient.post<BoardTimeTrackingLogDto>(timeSessionsPath(board_id, item_id, column_id), payload);
  },

  /** PATCH .../time-tracking/{column_id}/sessions/{session_id}: new start and end, the duration is recounted. */
  async updateTimeSession(board_id: number, item_id: number, column_id: number, session_id: number, payload: BoardTimeSessionPayload): Promise<BoardTimeTrackingLogDto> {
    return apiClient.patch<BoardTimeTrackingLogDto>(`${timeSessionsPath(board_id, item_id, column_id)}/${session_id}`, payload);
  },

  /** DELETE .../time-tracking/{column_id}/sessions/{session_id}: removes one session. */
  async deleteTimeSession(board_id: number, item_id: number, column_id: number, session_id: number): Promise<BoardTimeTrackingLogDto> {
    return apiClient.delete<BoardTimeTrackingLogDto>(`${timeSessionsPath(board_id, item_id, column_id)}/${session_id}`);
  },

  /** DELETE .../time-tracking/{column_id}/sessions: the log's "Clear". */
  async clearTimeSessions(board_id: number, item_id: number, column_id: number): Promise<BoardTimeTrackingLogDto> {
    return apiClient.delete<BoardTimeTrackingLogDto>(timeSessionsPath(board_id, item_id, column_id));
  },

  /** GET .../time-tracking/{column_id}/sessions/export: the log as an .xlsx workbook, times in `timezone`. */
  async exportTimeSessions(board_id: number, item_id: number, column_id: number, timezone: string): Promise<Blob> {
    const params = new URLSearchParams({ timezone });
    return apiClient.get<Blob>(`${timeSessionsPath(board_id, item_id, column_id)}/export?${params.toString()}`, { responseType: "blob" });
  },

  /** DELETE /api/boards/{board_id}/items/{item_id} */
  async deleteItem(board_id: number, item_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/items/${item_id}`);
  },

  /** PATCH /api/boards/{board_id}/items/{item_id}/recurrence — Row menu's "Set recurring..." popover. */
  async setItemRecurrence(
    board_id: number,
    item_id: number,
    payload: { frequency: "daily" | "weekly" | "monthly"; interval_count: number }
  ): Promise<{ frequency: "daily" | "weekly" | "monthly"; interval_count: number }> {
    const response = await apiClient.patch<{ recurrence: { frequency: "daily" | "weekly" | "monthly"; interval_count: number } }>(
      `/api/boards/${board_id}/items/${item_id}/recurrence`,
      payload
    );
    return response.recurrence;
  },

  /** DELETE /api/boards/{board_id}/items/{item_id}/recurrence — Row menu's "Stop recurring" action. */
  async clearItemRecurrence(board_id: number, item_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/items/${item_id}/recurrence`);
  },

  /** POST /api/boards/{board_id}/items/{item_id}/checklist-items — adds a subtask line, appended to the end. */
  async createChecklistItem(
    board_id: number,
    item_id: number,
    payload: CreateChecklistItemPayload
  ): Promise<BoardItemChecklistItemDto> {
    const response = await apiClient.post<{ checklist_item: BoardItemChecklistItemDto }>(
      `/api/boards/${board_id}/items/${item_id}/checklist-items`,
      payload
    );
    return response.checklist_item;
  },

  /** PATCH /api/boards/{board_id}/items/{item_id}/checklist-items/{checklist_item_id} — renames and/or toggles a subtask. */
  async updateChecklistItem(
    board_id: number,
    item_id: number,
    checklist_item_id: number,
    payload: UpdateChecklistItemPayload
  ): Promise<BoardItemChecklistItemDto> {
    const response = await apiClient.patch<{ checklist_item: BoardItemChecklistItemDto }>(
      `/api/boards/${board_id}/items/${item_id}/checklist-items/${checklist_item_id}`,
      payload
    );
    return response.checklist_item;
  },

  /** DELETE /api/boards/{board_id}/items/{item_id}/checklist-items/{checklist_item_id} */
  async deleteChecklistItem(board_id: number, item_id: number, checklist_item_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/items/${item_id}/checklist-items/${checklist_item_id}`);
  },

  /**
   * POST /api/boards/{board_id}/items/duplicate, the selection action bar's
   * "Duplicate" and the row menu's own single-item "Duplicate" (item or
   * subitem). `with_subitems` defaults to true and `with_updates` to false,
   * like monday.com. Each call sends its own `request_key`, so a retried
   * request returns the copies already made instead of making new ones.
   */
  async duplicateItems(board_id: number, item_ids: number[], options: DuplicateItemsOptions = {}): Promise<BoardItemDto[]> {
    const response = await apiClient.post<{ items: BoardItemDto[] }>(`/api/boards/${board_id}/items/duplicate`, {
      item_ids,
      with_subitems: options.with_subitems ?? true,
      with_updates: options.with_updates ?? false,
      request_key: createRequestKey(),
    });
    return response.items;
  },

  /** PATCH /api/boards/{board_id}/items/move — selection action bar's "Move to". */
  async moveItems(board_id: number, item_ids: number[], group_id: number): Promise<BoardItemDto[]> {
    const response = await apiClient.patch<{ items: BoardItemDto[] }>(`/api/boards/${board_id}/items/move`, {
      item_ids,
      group_id,
    });
    return response.items;
  },

  /** GET /api/boards/{board_id}/move-targets, the other boards (with their tables) an item can be moved into from its drawer. */
  async getItemMoveTargets(board_id: number): Promise<BoardItemMoveTargetDto[]> {
    const response = await apiClient.get<{ data: BoardItemMoveTargetDto[] }>(`/api/boards/${board_id}/move-targets`);
    return response.data;
  },

  /** PATCH /api/boards/{board_id}/items/{item_id}/board, item drawer's "Move to" > "Move to board". Moves the item, with its subitems, into a table of another board. */
  async moveItemToBoard(board_id: number, item_id: number, payload: MoveBoardItemToBoardPayload): Promise<void> {
    await apiClient.patch(`/api/boards/${board_id}/items/${item_id}/board`, payload);
  },

  /**
   * PATCH /api/boards/{board_id}/items/values, a cell changed on a row checked together with other rows
   * lands on every checked row (monday.com). `{ value }` writes the same value to each one, `{ added, removed }`
   * merges the entries into each row's own list (People, Dropdown, Tags, Connect boards).
   */
  async bulkSetColumnValue(
    board_id: number,
    item_ids: number[],
    column_id: number,
    change: { value: BoardItemValue } | { added: unknown[]; removed: unknown[] }
  ): Promise<{ items: BoardItemDto[]; moved_items: BoardItemDto[] }> {
    const response = await apiClient.patch<{ items: BoardItemDto[]; moved_items?: BoardItemDto[] }>(`/api/boards/${board_id}/items/values`, {
      item_ids,
      column_id,
      ...change,
    });
    return { items: response.items, moved_items: response.moved_items ?? [] };
  },

  /**
   * PATCH /api/boards/{board_id}/items/reorder — drag-and-drop reordering
   * (same-table, cross-table, or within a subitem list), resequenced
   * server-side in one transaction.
   */
  async reorderItems(board_id: number, payload: ReorderBoardItemsPayload): Promise<BoardItemDto[]> {
    const response = await apiClient.patch<{ items: BoardItemDto[] }>(`/api/boards/${board_id}/items/reorder`, payload);
    return response.items;
  },

  /** PATCH /api/boards/{board_id}/items/archive — selection action bar's "Archive". */
  async archiveItems(board_id: number, item_ids: number[]): Promise<void> {
    await apiClient.patch(`/api/boards/${board_id}/items/archive`, { item_ids });
  },

  /** DELETE /api/boards/{board_id}/items — selection action bar's "Delete", the bulk counterpart of {@link deleteItem}. */
  async deleteItems(board_id: number, item_ids: number[]): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/items`, { item_ids });
  },

  /**
   * PATCH /api/boards/{board_id}/items/parent, selection action bar's "Convert"
   * and a subitem selection's "Move to". `parent_id` places every row under
   * that item, null turns subitems into items (in `group_id`, or in each
   * parent's own table when omitted). Same response shape as {@link updateItemParent}.
   */
  async updateItemsParent(board_id: number, item_ids: number[], payload: UpdateBoardItemParentPayload): Promise<BoardItemDto[]> {
    const response = await apiClient.patch<{ items: BoardItemDto[] }>(`/api/boards/${board_id}/items/parent`, {
      item_ids,
      ...payload,
    });
    return response.items;
  },

  /** PATCH /api/boards/{board_id}/items/restore, the Undo of the selection action bar's "Archive" and "Delete". */
  async restoreItems(board_id: number, item_ids: number[]): Promise<void> {
    await apiClient.patch(`/api/boards/${board_id}/items/restore`, { item_ids });
  },

  /** GET /api/boards/{board_id}/views, the board's tabs plus the viewer's own tab order, hidden tabs and default tab. */
  async getViews(board_id: number): Promise<BoardViewsIndexDto> {
    const response = await apiClient.get<{
      data: BoardViewDto[];
      personal_order: number[] | null;
      personal_hidden_view_ids?: number[] | null;
      personal_default_view_id?: number | null;
      personal_states?: Record<string, BoardViewPersonalStateDto> | BoardViewPersonalStateDto[];
    }>(`/api/boards/${board_id}/views`);
    // An empty PHP map json-encodes as a list.
    const personal_states = !response.personal_states || Array.isArray(response.personal_states) ? {} : response.personal_states;
    return {
      views: response.data,
      personal_order: response.personal_order,
      personal_hidden_view_ids: response.personal_hidden_view_ids ?? [],
      personal_default_view_id: response.personal_default_view_id ?? null,
      personal_states,
    };
  },

  /** PUT /api/boards/{board_id}/views/{view_id}/visit, remembers the open tab so the Home card can preview it. */
  async recordViewVisit(board_id: number, view_id: number): Promise<void> {
    await apiClient.put(`/api/boards/${board_id}/views/${view_id}/visit`, {});
  },

  /** PUT /api/boards/{board_id}/views/{view_id}/personal-state, remembers the viewer's unsaved toolbar changes to a view. */
  async savePersonalViewState(board_id: number, view_id: number, payload: BoardViewPersonalStateDto): Promise<BoardViewPersonalStateDto> {
    const response = await apiClient.put<{ personal_state: BoardViewPersonalStateDto }>(
      `/api/boards/${board_id}/views/${view_id}/personal-state`,
      payload
    );
    return response.personal_state;
  },

  /** DELETE /api/boards/{board_id}/views/{view_id}/personal-state, forgets them, so the view shows as saved again. */
  async deletePersonalViewState(board_id: number, view_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/views/${view_id}/personal-state`);
  },

  /** GET /api/boards/{board_id}/saved-filters, the viewer's own named filters for the board. */
  async getSavedFilters(board_id: number): Promise<BoardSavedFilterDto[]> {
    const response = await apiClient.get<{ data: BoardSavedFilterDto[] }>(`/api/boards/${board_id}/saved-filters`);
    return response.data;
  },

  /** POST /api/boards/{board_id}/saved-filters */
  async createSavedFilter(board_id: number, payload: { name: string; filter_state: BoardFilterState }): Promise<BoardSavedFilterDto> {
    const response = await apiClient.post<{ saved_filter: BoardSavedFilterDto }>(`/api/boards/${board_id}/saved-filters`, payload);
    return response.saved_filter;
  },

  /** PATCH /api/boards/{board_id}/saved-filters/{saved_filter_id} */
  async updateSavedFilter(board_id: number, saved_filter_id: number, payload: { name: string }): Promise<BoardSavedFilterDto> {
    const response = await apiClient.patch<{ saved_filter: BoardSavedFilterDto }>(
      `/api/boards/${board_id}/saved-filters/${saved_filter_id}`,
      payload
    );
    return response.saved_filter;
  },

  /** DELETE /api/boards/{board_id}/saved-filters/{saved_filter_id} */
  async deleteSavedFilter(board_id: number, saved_filter_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/saved-filters/${saved_filter_id}`);
  },

  /**
   * GET /api/boards/{board_id}/items/update-matches, the ids of the root items
   * whose updates or replies (on the item or one of its subitems) contain the
   * query. Powers the Search box's "Updates and replies" option.
   */
  async getUpdateMatchItemIds(board_id: number, query: string, view_id?: number | null): Promise<number[]> {
    const params = new URLSearchParams({ q: query });
    if (view_id) params.set("view_id", String(view_id));
    const response = await apiClient.get<{ data: number[] }>(`/api/boards/${board_id}/items/update-matches?${params.toString()}`);
    return response.data;
  },

  /** POST /api/boards/{board_id}/views — add a new tab. */
  async createView(board_id: number, payload: SaveBoardViewPayload): Promise<BoardViewDto> {
    const response = await apiClient.post<{ view: BoardViewDto }>(`/api/boards/${board_id}/views`, payload);
    return response.view;
  },

  /**
   * PATCH /api/boards/{board_id}/views/{view_id} — the "save filters for this
   * board view" action. Called with just the subset of state that changed.
   */
  async saveView(board_id: number, view_id: number, payload: SaveBoardViewPayload): Promise<BoardViewDto> {
    const response = await apiClient.patch<{ view: BoardViewDto }>(
      `/api/boards/${board_id}/views/${view_id}`,
      payload
    );
    return response.view;
  },

  /** DELETE /api/boards/{board_id}/views/{view_id} */
  async deleteView(board_id: number, view_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/views/${view_id}`);
  },

  /** POST /api/boards/{board_id}/views/{view_id}/duplicate — clone a tab's label + saved config. */
  async duplicateView(board_id: number, view_id: number, payload?: DuplicateBoardViewPayload): Promise<BoardViewDto> {
    const response = await apiClient.post<{ view: BoardViewDto }>(`/api/boards/${board_id}/views/${view_id}/duplicate`, payload ?? {});
    return response.view;
  },

  /** POST /api/boards/{board_id}/views/{view_id}/pin — toggles whether the tab is pinned. */
  async togglePinView(board_id: number, view_id: number): Promise<BoardViewDto> {
    const response = await apiClient.post<{ view: BoardViewDto }>(`/api/boards/${board_id}/views/${view_id}/pin`);
    return response.view;
  },

  /** POST /api/boards/{board_id}/views/{view_id}/lock — toggles whether the tab is locked to restrict edits. */
  async toggleLockView(board_id: number, view_id: number): Promise<BoardViewDto> {
    const response = await apiClient.post<{ view: BoardViewDto }>(`/api/boards/${board_id}/views/${view_id}/lock`);
    return response.view;
  },

  /** PUT /api/boards/{board_id}/views/order — saves the viewer's own "Reorder (for you only)" tab order. */
  async updatePersonalViewOrder(board_id: number, view_ids: Array<number | string>): Promise<number[]> {
    const response = await apiClient.put<{ personal_order: number[] }>(`/api/boards/${board_id}/views/order`, {
      view_ids,
    });
    return response.personal_order;
  },

  /** DELETE /api/boards/{board_id}/views/order, "Reset to default order": forgets the viewer's own tab order. */
  async resetPersonalViewOrder(board_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/views/order`);
  },

  /** PUT /api/boards/{board_id}/views/preferences, saves the viewer's hidden tabs and/or default tab. */
  async updatePersonalViewPreferences(
    board_id: number,
    payload: { hidden_view_ids?: number[]; default_view_id?: number | null }
  ): Promise<BoardViewPreferencesDto> {
    const response = await apiClient.put<BoardViewPreferencesDto>(`/api/boards/${board_id}/views/preferences`, payload);
    return {
      personal_hidden_view_ids: response.personal_hidden_view_ids ?? [],
      personal_default_view_id: response.personal_default_view_id ?? null,
    };
  },
};

function timeSessionsPath(board_id: number, item_id: number, column_id: number): string {
  return `/api/boards/${board_id}/items/${item_id}/time-tracking/${column_id}/sessions`;
}
