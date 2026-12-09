import type { DashboardBoardScope } from "@/components/workspace-nav/TableBoardView";
import type { DashboardDataBoard } from "@/types/dashboard";
import { columnKey, type WidgetItem } from "@/components/dashboard/widgets/widgetData";

/** "Choose which columns to show" key of the item name, see `ChartSettingsSections`. */
export const NAME_COLUMN_KEY = "__name__";

/**
 * Board column ids of the columns picked in "Choose which columns to show". Null shows every
 * column: nothing picked, or picks that match nothing on this board (another level, a removed
 * column). Only the name picked hides every other column, the item column always stays.
 */
const visibleColumnIds = (board: DashboardDataBoard | undefined, picked: string[] | undefined): string[] | null => {
  if (!picked || picked.length === 0) return null;
  const picked_keys = new Set(picked.filter((key) => key !== NAME_COLUMN_KEY));
  if (picked_keys.size === 0) return [];
  const visible = (board?.columns ?? []).filter((column) => picked_keys.has(columnKey(column))).map((column) => String(column.id));
  return visible.length > 0 ? visible : null;
};

/**
 * The board tables under a chart, narrowed to `items` (the chart's items, or the segment that
 * was clicked), one scope per board that holds any of them. Subitems point at their parent row.
 */
export const buildBoardScopes = (items: WidgetItem[], boards: DashboardDataBoard[], picked: string[] | undefined): Record<number, DashboardBoardScope> => {
  const rows = new Map<number, { item_ids: Set<number>; group_ids: Set<number> }>();
  items.forEach((item) => {
    const entry = rows.get(item.board.id) ?? { item_ids: new Set<number>(), group_ids: new Set<number>() };
    rows.set(item.board.id, entry);
    entry.item_ids.add("parent_id" in item && typeof item.parent_id === "number" ? item.parent_id : item.id);
    entry.group_ids.add(item.group_id);
  });

  const scopes: Record<number, DashboardBoardScope> = {};
  rows.forEach((entry, board_id) => {
    scopes[board_id] = {
      item_ids: [...entry.item_ids],
      group_ids: [...entry.group_ids],
      visible_column_ids: visibleColumnIds(boards.find((board) => board.id === board_id), picked),
    };
  });
  return scopes;
};

/** Every row of `boards`, only the picked columns narrowed. Null when nothing is picked either. */
export const buildColumnScopes = (boards: DashboardDataBoard[], picked: string[] | undefined): Record<number, DashboardBoardScope> | null => {
  if (!picked || picked.length === 0) return null;
  return Object.fromEntries(boards.map((board) => [board.id, { item_ids: null, group_ids: [], visible_column_ids: visibleColumnIds(board, picked) }]));
};
