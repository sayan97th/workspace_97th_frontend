"use client";

import type { BoardTableActions, BoardTableState } from "../useBoardTable";
import type { BoardTableGroup, ColumnAutomationShortcut } from "../types";
import { HEADER_HEIGHT_PX, HEADER_TITLE_LINES, mainGridTemplate, mainStickyOffsets } from "../layoutUtils";
import ColumnPicker from "../menus/ColumnPicker";
import ColumnHeaderCell from "./ColumnHeaderCell";
import { statusColumnsOf } from "../progressTracking";
import { columnMoveKey } from "../columnMove";
import { stickyCellStyle, useStickyColumns } from "../stickyColumns";

interface GroupColumnHeaderRowProps {
  group: BoardTableGroup;
  name_col_width: number;
  min_width: number;
  state: BoardTableState;
  actions: BoardTableActions;
  onRequestColumnFilter?: (column_id: string) => void;
  /** Opens the column permissions dialog for a column, only passed for board owners. */
  onRequestColumnPermissions?: (column_id: string) => void;
  /** "Automate" in each column's header menu. */
  column_automation?: ColumnAutomationShortcut;
  onRequestGroupByColumn?: (column_id: string) => void;
  /** Column menu's "Hide column": adds the column to the view's hidden columns, the same list the toolbar's Hide panel edits. */
  onHideColumn?: (column_id: string) => void;
  /** See `BoardTable`'s own doc comment — when provided, the header sort arrow reads/writes through this instead of `state.sort`/`actions.setSort`. */
  onRequestColumnSort?: (column_id: string, direction: "asc" | "desc" | null) => void;
  active_sort_column_id?: string | null;
  active_sort_direction?: "asc" | "desc" | null;
}

export default function GroupColumnHeaderRow({
  group,
  name_col_width,
  min_width,
  state,
  actions,
  onRequestColumnFilter,
  onRequestGroupByColumn,
  onHideColumn,
  onRequestColumnPermissions,
  column_automation,
  onRequestColumnSort,
  active_sort_column_id = null,
  active_sort_direction = null,
}: GroupColumnHeaderRowProps) {
  const is_sticky_columns = useStickyColumns();
  const scope_key_of = (column_id: string) => `main|${group.key}|${column_id}`;
  const item_title_key = `item-title:${group.key}`;
  const sort_scope = `main:${group.key}`;
  const main_tpl = mainGridTemplate(name_col_width, group.base_columns, group.custom_columns);
  const picker_key = `pick:main|${group.key}`;
  const pinned_columns = is_sticky_columns ? group.base_columns.slice(0, state.pinned_column_count) : [];
  const sticky_offsets = mainStickyOffsets(name_col_width, pinned_columns);
  const HEADER_BG = "var(--color-boardtree-surface)";
  // "Header height" from the toolbar's "..." menu: taller rows let long titles wrap.
  const header_px = HEADER_HEIGHT_PX[state.header_height];
  const title_lines = HEADER_TITLE_LINES[state.header_height];
  const progress_status_columns = statusColumnsOf(group.base_columns.concat(group.custom_columns)).map(({ id, title }) => ({ id, title }));
  const deadline_status_columns = statusColumnsOf(group.base_columns.concat(group.custom_columns)).map(({ id, title, options }) => ({ id, title, options: options ?? state.status_defs }));
  const is_all_selected = group.items.length > 0 && group.items.every((item) => state.selected_map[item.id]);
  // When the caller supplies `onRequestColumnSort`, the toolbar's own
  // `sort_rules` is the single source of sort truth for the main table (see
  // `BoardTable`'s own doc comment); omitted, this falls back to
  // `useBoardTable`'s local `state.sort`, matching the standalone demo.
  const use_sort_bridge = !!onRequestColumnSort;
  const sortDirFor = (column_id: string): "asc" | "desc" | null =>
    use_sort_bridge
      ? active_sort_column_id === column_id
        ? active_sort_direction
        : null
      : state.sort?.scope_key === sort_scope && state.sort.column_id === column_id
        ? state.sort.direction
        : null;
  const requestSort = (column_id: string, direction: "asc" | "desc" | null) =>
    use_sort_bridge ? onRequestColumnSort!(column_id, direction) : actions.setSort(sort_scope, column_id, direction);

  // `position: sticky` always opens its own stacking context, so at the shared base z-index
  // (70) every group's column-header row competes against every OTHER group's, and since
  // they're equal, the one later in the DOM simply paints on top. A popover opened from an
  // earlier group (the "+" add-column picker, a column's "..." menu) is confined to ITS OWN
  // row's stacking context, so it can end up hidden under a later group's row even though it
  // visually overlaps it. Bumping this row's z-index only while one of its own overlays is
  // open (mirroring `GroupHeaderBar`'s identical `is_menu_open` bump) guarantees the open
  // overlay always wins, without permanently outranking every other group's row.
  const group_prefix = `main|${group.key}|`;
  const has_open_overlay =
    state.open_picker_key === picker_key ||
    state.open_column_menu_key === item_title_key ||
    !!state.open_column_menu_key?.startsWith(group_prefix) ||
    state.editing_column?.scoped_key === item_title_key ||
    !!state.editing_column?.scoped_key?.startsWith(group_prefix);

  return (
    <div data-row-drop-edge="start" data-row-flip-key={`cols:${group.key}`} className="sticky top-10 z-[70] flex items-stretch bg-boardtree-surface" style={{ minWidth: min_width, zIndex: has_open_overlay ? 200 : 70 }}>
      <div className="w-[5px] flex-none" />

      <div className="flex-1 border-y border-boardtree-grid" style={{ display: "grid", gridTemplateColumns: main_tpl }}>
        <div className="flex items-center justify-center" style={{ height: header_px, ...stickyCellStyle(is_sticky_columns, sticky_offsets[0]), zIndex: 16, background: HEADER_BG }}>
          <button
            type="button"
            onClick={() => actions.toggleGroupSelection(group.key)}
            aria-label={is_all_selected ? "Clear selection" : "Select all items"}
            aria-pressed={is_all_selected}
            className="flex items-center justify-center"
          >
            {is_all_selected ? (
              <span className="flex h-4 w-4 items-center justify-center rounded-[4px] bg-boardtree-accent">
                <svg viewBox="0 0 14 14" width="10" height="10"><path d="M2 7.4 L5.4 10.8 L12 3.4" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /></svg>
              </span>
            ) : (
              <span className="h-4 w-4 rounded-[4px] border border-boardtree-control-border bg-boardtree-surface hover:border-boardtree-accent" />
            )}
          </button>
        </div>

        <ColumnHeaderCell
          scoped_key={item_title_key}
          title={group.item_title}
          height={header_px}
          title_lines={title_lines}
          can_delete={false}
          sticky={{ left: sticky_offsets[1], background: HEADER_BG }}
          sort_dir={sortDirFor("__name")}
          is_menu_open={state.open_column_menu_key === item_title_key}
          is_hovered={state.hover_head_key === item_title_key}
          is_editing={state.editing_column?.scoped_key === item_title_key}
          draft={state.column_draft}
          onEnter={() => actions.setHoverHead(item_title_key)}
          onLeave={() => actions.setHoverHead(null)}
          onOpenMenu={() => actions.openColumnMenu(item_title_key)}
          onCloseMenu={actions.closeColumnMenu}
          onStartRename={() => actions.startColumnRename(item_title_key, group.key, "main", null, group.item_title)}
          onDraftChange={actions.updateColumnDraft}
          onCommitRename={actions.commitColumnRename}
          onCancelRename={actions.cancelColumnRename}
          onSort={(dir) => requestSort("__name", dir)}
          onCollapseAll={actions.collapseAllGroups}
          onDuplicate={() => { }}
          onDelete={() => { }}
          resizable_width={name_col_width}
          onResizePreview={(width) => actions.resizeItemColumnPreview(width)}
          onResizeEnd={(width) => actions.commitItemColumnResize(width)}
          className="col-span-2"
        />

        {group.base_columns.concat(group.custom_columns).map((col, col_index) => (
          <ColumnHeaderCell
            key={col.id}
            scoped_key={scope_key_of(col.id)}
            title={col.title}
            height={header_px}
          title_lines={title_lines}
            column={{ id: col.id, kind: col.kind, width: col.width, options: col.options, validation: col.validation, aggregation: col.aggregation, reminder: col.reminder, date_auto_fill: col.date_auto_fill, deadline: col.deadline, auto_assign_creator: col.auto_assign_creator, date_display: col.date_display, button: col.button, dependency: col.dependency, dependency_date_columns: col.dependency_date_columns, description: col.description, linkage: col.linkage, hide_summary: col.hide_summary, rating_max: col.rating_max, rating_icon: col.rating_icon, progress_columns: col.progress_columns, progress_status_columns: col.kind === "progress_tracking" ? progress_status_columns : undefined, deadline_status_columns: col.kind === "date" || col.kind === "timeline" ? deadline_status_columns : undefined }}
            can_delete={true}
            sticky={col_index < pinned_columns.length ? { left: sticky_offsets[3 + col_index], background: HEADER_BG } : undefined}
            is_group_by_eligible={(col.kind === "status" || col.kind === "label") && !!col.options?.length}
            sort_dir={sortDirFor(col.id)}
            is_menu_open={state.open_column_menu_key === scope_key_of(col.id)}
            is_hovered={state.hover_head_key === scope_key_of(col.id)}
            is_editing={state.editing_column?.scoped_key === scope_key_of(col.id)}
            draft={state.column_draft}
            onEnter={() => actions.setHoverHead(scope_key_of(col.id))}
            onLeave={() => actions.setHoverHead(null)}
            onOpenMenu={() => actions.openColumnMenu(scope_key_of(col.id))}
            onCloseMenu={actions.closeColumnMenu}
            onStartRename={() => actions.startColumnRename(scope_key_of(col.id), group.key, "main", col.id, col.title)}
            onDraftChange={actions.updateColumnDraft}
            onCommitRename={actions.commitColumnRename}
            onCancelRename={actions.cancelColumnRename}
            onSort={(dir) => requestSort(col.id, dir)}
            onUpdateSettings={(patch) => actions.updateColumnSettings(group.key, "main", col.id, patch)}
            onResizePreview={(width) => actions.resizeColumnPreview(group.key, "main", col.id, width)}
            onEditLabels={
              col.kind === "status"
                ? () => actions.openLabelEditor("status")
                : col.kind === "label"
                ? () => actions.openLabelEditor("label")
                : col.kind === "tags"
                ? () => actions.openTagEditor()
                : undefined
              // Dropdown deliberately has no header "Edit labels" entry —
              // its options are per-column (see `ColumnDef.options`), so
              // editing/deleting them happens inline in each cell's own
              // `DropdownMenu` popover instead of a shared modal.
            }
            onEditFormula={col.kind === "formula" ? () => actions.openConfigEditor("formula", col.id) : undefined}
            onEditMirror={col.kind === "mirror" ? () => actions.openConfigEditor("mirror", col.id) : undefined}
            onEditConnectBoard={col.kind === "connect_board" ? () => actions.openConfigEditor("connect_board", col.id) : undefined}
            onEditDependency={col.kind === "dependency" ? () => actions.openConfigEditor("dependency", col.id) : undefined}
            onRequestFilter={() => onRequestColumnFilter?.(col.id)}
            onRequestGroupBy={() => onRequestGroupByColumn?.(col.id)}
            onRequestPermissions={onRequestColumnPermissions ? () => onRequestColumnPermissions(col.id) : undefined}
            automation={column_automation ? { count: column_automation.counts[col.id] ?? 0, onOpen: () => column_automation.onOpen(col.id) } : undefined}
            is_restricted={col.is_restricted}
            onCollapseAll={actions.collapseAllGroups}
            onDuplicate={(with_values) => actions.duplicateColumn(group.key, "main", col.id, with_values)}
            onAddColumnRight={(kind, label, width) => actions.addColumn(group.key, "main", kind, label, width, col.id)}
            onChangeType={(kind, width) => actions.changeColumnKind(group.key, "main", col.id, kind, width)}
            onFillEmptyCells={col.kind === "date" || col.kind === "people" ? () => actions.fillEmptyCells(group.key, "main", col.id) : undefined}
            onHide={onHideColumn && col.hideable !== false ? () => onHideColumn(col.id) : undefined}
            onDelete={() => actions.deleteColumn(group.key, "main", col.id)}
            is_draggable
            move_key={columnMoveKey("main", col.id)}
            onColumnDragStart={() => actions.onColumnDragStart(group.key, "main", col.id)}
            onColumnDragOver={(drag_side) => actions.onColumnDragOver(col.id, drag_side)}
            onColumnDragEnd={actions.onColumnDragEnd}
          />
        ))}

        <div className="relative flex items-center justify-center" style={{ height: header_px }}>
          {/* Marked as part of the gallery, so a click on it toggles the open gallery closed instead of closing and reopening it. */}
          <button
            type="button"
            data-board-menu-flyout
            aria-label={state.open_picker_key === picker_key ? "Close column types" : "Add column"}
            aria-expanded={state.open_picker_key === picker_key}
            onClick={() => actions.openPicker(picker_key)}
            hidden={!state.can_edit_structure || state.read_only}
            className={`flex h-[26px] w-[26px] items-center justify-center rounded-[5px] hover:bg-boardtree-hover hover:text-boardtree-accent ${
              state.open_picker_key === picker_key ? "bg-boardtree-accent-surface text-boardtree-accent" : "text-boardtree-text-muted"
            }`}
          >
            <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" className={`transition-transform duration-150 ${state.open_picker_key === picker_key ? "rotate-45" : ""}`}>
              <path d="M7 2.6 V11.4 M2.6 7 H11.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          {state.open_picker_key === picker_key && (
            <ColumnPicker
              query={state.picker_query}
              onQueryChange={actions.setPickerQuery}
              onPick={(type) => actions.addColumn(group.key, "main", type.kind, type.label, type.default_width)}
              onClose={actions.closePicker}
            />
          )}
        </div>
        <div style={{ height: header_px }} />
      </div>
    </div>
  );
}
