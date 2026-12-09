"use client";
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import type { BoardColumnDto, BoardItemValue, BoardTagDto } from "@/types/board-content";
import { BOARD_DEFAULT_GROUP_BY_ID, type BoardRowHold, type BoardToolbarApi } from "../board/toolbar/types";
import type { RowHoldEntry, RowHoldsApi } from "../board/row-hold/useRowHolds";
import type { RowHoldBadgeState, RowHoldContextValue } from "../board/row-hold/RowHoldContext";
import { buildFilterPrefillValues, type FilterPrefillState } from "./filterPrefillValues";

type HoldableItem = { id: number; name: string };

export type TableRowHoldsToolbar<TItem extends HoldableItem> = FilterPrefillState &
  Pick<
    BoardToolbarApi<TItem>,
    "active_filter_count" | "selected_team_ids" | "search_query" | "sort_rules" | "group_by_option_id" | "groups" | "held_rows"
  >;

export type UseTableRowHoldsConfig<TItem extends HoldableItem> = {
  row_holds: RowHoldsApi;
  /** The `onExpire` that `useRowHolds` was created with forwards here, since that hook runs before the toolbar. */
  expire_ref: MutableRefObject<(row_id: string, entry: RowHoldEntry) => void>;
  toolbar: TableRowHoldsToolbar<TItem>;
  /** The board's root items. */
  items: TItem[];
  item_columns: BoardColumnDto[];
  /** The board's tags, so a filter saved with a tag's name still fills a Tags column. */
  tags?: BoardTagDto[];
  current_person_id: string | null;
  /** A new item the filters still hide once its hold ends. */
  onNewItemHidden?: (item: TItem) => void;
};

export type TableRowHolds = {
  /** Whether the view is filtered, searched, sorted or grouped, the only time rows are held. */
  is_view_reshaped: boolean;
  /** A new root item stays where it was inserted, visible even when the filters would hide it. */
  holdCreatedRow: (item_id: number) => void;
  /** Edited root items wait a moment before the filters hide them or the sort moves them. Subitems never move on their own. */
  holdEditedRows: (item_ids: number[]) => void;
  /** The values a new root item starts with so it matches the filters, undefined when there are none. */
  getFilterPrefillValues: () => Record<string, BoardItemValue> | undefined;
  /** What the table's rows read through `RowHoldProvider`. */
  context: RowHoldContextValue;
};

/**
 * Row holds and filter prefill for a board view (monday.com): on a filtered, sorted or grouped board a row that was
 * just created or edited stays where it is for a moment, so a new item doesn't vanish before it is assigned and a
 * changed date doesn't jump the row away under the cursor. New items also start with the values the filters ask for
 * (the Person filter's "me" assigns the creator). Handlers read through refs, so they always see the latest render.
 */
export function useTableRowHolds<TItem extends HoldableItem>({
  row_holds,
  expire_ref,
  toolbar,
  items,
  item_columns,
  tags,
  current_person_id,
  onNewItemHidden,
}: UseTableRowHoldsConfig<TItem>): TableRowHolds {
  const is_view_reshaped =
    toolbar.active_filter_count > 0 ||
    toolbar.selected_person_ids.length > 0 ||
    toolbar.selected_team_ids.length > 0 ||
    toolbar.search_query.trim() !== "" ||
    toolbar.sort_rules.some((rule) => rule.sort_option_id) ||
    toolbar.group_by_option_id !== BOARD_DEFAULT_GROUP_BY_ID;

  const latest_ref = useRef({ is_view_reshaped, toolbar, items, item_columns, tags, current_person_id, onNewItemHidden });
  latest_ref.current = { is_view_reshaped, toolbar, items, item_columns, tags, current_person_id, onNewItemHidden };

  /** Where a row sits right now (its table or bucket and its index there), the slot a hold keeps it in. */
  const captureRowSlot = (row_id: string): BoardRowHold => {
    for (const group of latest_ref.current.toolbar.groups) {
      const index = group.rows.findIndex((row) => String(row.id) === row_id);
      if (index >= 0) return { group_key: group.id, index };
    }
    return { group_key: null, index: null };
  };

  const holdCreatedRow = (item_id: number) => {
    if (latest_ref.current.is_view_reshaped) row_holds.holdRow(String(item_id), "created", { group_key: null, index: null });
  };

  const holdEditedRows = (item_ids: number[]) => {
    if (!latest_ref.current.is_view_reshaped) return;
    const root_ids = new Set(latest_ref.current.items.map((item) => item.id));
    for (const item_id of item_ids) {
      if (root_ids.has(item_id)) row_holds.holdRow(String(item_id), "edited", captureRowSlot(String(item_id)));
    }
  };

  const getFilterPrefillValues = () => {
    const { toolbar: latest_toolbar, item_columns: columns, tags: board_tags, current_person_id: person_id } = latest_ref.current;
    const values = buildFilterPrefillValues(latest_toolbar, columns, person_id, board_tags);
    return Object.keys(values).length ? values : undefined;
  };

  expire_ref.current = (row_id, entry) => {
    const latest = latest_ref.current;
    if (entry.reason !== "created" || latest.toolbar.held_rows[row_id] !== "filter") return;
    const item = latest.items.find((candidate) => String(candidate.id) === row_id);
    if (item) latest.onNewItemHidden?.(item);
  };

  // A kept row only stays kept while the filters would hide it: once it matches (it was assigned), its countdown runs again.
  const { entries: hold_entries, unpinRow } = row_holds;
  useEffect(() => {
    for (const [row_id, entry] of Object.entries(hold_entries)) {
      if (entry.is_pinned && toolbar.held_rows[row_id] !== "filter") unpinRow(row_id);
    }
  }, [hold_entries, toolbar.held_rows, unpinRow]);

  const badges = useMemo(() => {
    const next: Record<string, RowHoldBadgeState> = {};
    for (const [row_id, kind] of Object.entries(toolbar.held_rows)) {
      const entry = row_holds.entries[row_id];
      if (entry) next[row_id] = { kind, entry };
    }
    return next;
  }, [toolbar.held_rows, row_holds.entries]);

  const context: RowHoldContextValue = useMemo(
    () => ({
      badges,
      pauseRow: row_holds.pauseRow,
      resumeRow: row_holds.resumeRow,
      pinRow: row_holds.pinRow,
      unpinRow: row_holds.unpinRow,
    }),
    [badges, row_holds.pauseRow, row_holds.resumeRow, row_holds.pinRow, row_holds.unpinRow]
  );

  return { is_view_reshaped, holdCreatedRow, holdEditedRows, getFilterPrefillValues, context };
}
