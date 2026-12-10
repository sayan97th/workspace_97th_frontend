import type { BoardTableState } from "../useBoardTable";

/**
 * Memo comparison for table rows (`ItemRow`, `SubitemRow`).
 *
 * Every row gets the whole table `state`, which is a new object on any change: a hover, a keystroke
 * while renaming, a menu opening anywhere. Without this check every mounted row (and every cell in
 * it) re-renders on each of those, which is what made big boards and dashboards stutter.
 *
 * The check walks the state keys that changed:
 * - keys that only matter for one row are reduced to what they mean for THIS row (is it the hovered
 *   row, is its cell menu open...), so a change elsewhere leaves the row alone;
 * - keys no row or cell ever reads are skipped;
 * - any other key (groups, people, label sets, read only...) re-renders the row, so a field added to
 *   the state later is safe by default.
 */

type StateKey = keyof BoardTableState;
type RowProjection = (state: BoardTableState, row_id: string) => unknown;

const ownsCellMenu = (state: BoardTableState, row_id: string) => !!state.open_cell_menu_key?.startsWith(`${row_id}:`);

const ROW_PROJECTIONS: Partial<Record<StateKey, RowProjection>> = {
  hover_row_id: (state, row_id) => state.hover_row_id === row_id,
  open_map: (state, row_id) => !!state.open_map[row_id],
  selected_map: (state, row_id) => !!state.selected_map[row_id],
  editing_id: (state, row_id) => state.editing_id === row_id,
  edit_draft: (state, row_id) => (state.editing_id === row_id ? state.edit_draft : null),
  edit_select_all: (state, row_id) => (state.editing_id === row_id ? state.edit_select_all : null),
  open_row_menu_id: (state, row_id) => state.open_row_menu_id === row_id,
  copied_row_id: (state, row_id) => state.copied_row_id === row_id,
  drag: (state, row_id) => state.drag?.node_id === row_id,
  active_cell: (state, row_id) => (state.active_cell?.node_id === row_id ? state.active_cell.column_id : null),
  active_search_match: (state, row_id) => (state.active_search_match?.node_id === row_id ? state.active_search_match.column_id : null),
  // Every row reads the column on mouse enter, so a fill drag starting or ending re-renders them all.
  fill_drag: (state, row_id) =>
    state.fill_drag
      ? `${state.fill_drag.column_id}|${state.fill_drag.hovered_node_id === row_id}|${state.fill_drag.anchor_node_id === row_id}`
      : null,
  open_cell_menu_key: (state, row_id) => (ownsCellMenu(state, row_id) ? state.open_cell_menu_key : null),
  people_query: (state, row_id) => (ownsCellMenu(state, row_id) ? state.people_query : null),
  tag_query: (state, row_id) => (ownsCellMenu(state, row_id) ? state.tag_query : null),
  row_colors: (state, row_id) => state.row_colors[row_id],
  cell_colors: (state, row_id) => state.cell_colors[row_id],
};

/** State no row or cell reads (headers, group menus, column drags, undo history...). */
const ROW_IGNORED_KEYS = new Set<StateKey>([
  "hover_group_key",
  "hover_head_key",
  "editing_group_key",
  "group_draft",
  "editing_column",
  "column_draft",
  "open_group_menu_key",
  "open_column_menu_key",
  "open_owner_menu_key",
  "open_picker_key",
  "picker_query",
  "label_editor_kind",
  "label_editor_column_id",
  "config_editor",
  "tag_editor_open",
  "linked_item",
  "last_row_drop",
  "column_drag",
  "sort",
  "item_column_width",
  "sub_column_width",
  "header_height",
  "clipboard_cell",
  "history_past",
  "history_future",
  "collapsed_groups",
  "can_reorder_groups",
]);

/** Whether two table states render the row `row_id` the same way. */
export function isRowStateEqual(prev_state: BoardTableState, next_state: BoardTableState, row_id: string): boolean {
  if (prev_state === next_state) return true;
  for (const key of Object.keys(next_state) as StateKey[]) {
    if (prev_state[key] === next_state[key] || ROW_IGNORED_KEYS.has(key)) continue;
    const project = ROW_PROJECTIONS[key];
    if (!project) return false;
    if (!Object.is(project(prev_state, row_id), project(next_state, row_id))) return false;
  }
  return true;
}

/**
 * `React.memo` comparison for a row: every prop but `state` must be the same value, and `state` must
 * render this row the same way (see `isRowStateEqual`).
 */
export function areRowPropsEqual<P extends { state: BoardTableState }>(row_id_of: (props: P) => string) {
  return (prev: P, next: P): boolean => {
    for (const key of Object.keys(next) as (keyof P)[]) {
      if (key === "state") continue;
      if (!Object.is(prev[key], next[key])) return false;
    }
    if (Object.keys(prev).length !== Object.keys(next).length) return false;
    return isRowStateEqual(prev.state, next.state, row_id_of(next));
  };
}

/**
 * Tells which rows are in use right now (renamed, dragged, a menu or a cell picker open, the active
 * cell or search match, a fill drag), so the row window never sets them aside. Null when none is.
 */
export function liveRowMatcher(state: BoardTableState): ((row_id: string) => boolean) | null {
  const live_ids = new Set<string>();
  if (state.editing_id) live_ids.add(state.editing_id);
  if (state.open_row_menu_id) live_ids.add(state.open_row_menu_id);
  if (state.drag) live_ids.add(state.drag.node_id);
  if (state.active_cell) live_ids.add(state.active_cell.node_id);
  if (state.active_search_match) live_ids.add(state.active_search_match.node_id);
  if (state.fill_drag) live_ids.add(state.fill_drag.anchor_node_id).add(state.fill_drag.hovered_node_id);
  const menu_key = state.open_cell_menu_key;
  if (live_ids.size === 0 && !menu_key) return null;
  return (row_id) => live_ids.has(row_id) || (!!menu_key && menu_key.startsWith(`${row_id}:`));
}
