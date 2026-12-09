"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBoardTable, type ColumnScope, type UseBoardTableConfig } from "./useBoardTable";
import type { ColumnAutomationShortcut, ColumnDef, ColumnKind, DuplicateNodeOptions } from "./types";
import { STATUS_PALETTE } from "./constants";
import { computeNameColWidth, fitNameColWidth, mainMinWidth } from "./layoutUtils";
import { StickyColumnsContext } from "./stickyColumns";
import { ActiveRowContext, OpenRowContext } from "./activeRow";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { PHONE_QUERY } from "@/lib/breakpoints";
import { boardTreeFontClassName } from "../board-tree-font";
import TableHeader from "./toolbar/TableHeader";
import TableToolbar from "./toolbar/TableToolbar";
import GroupSection from "./group/GroupSection";
import SortableGroupList from "./group/SortableGroupList";
import ColumnMoveAnimator from "./ColumnMoveAnimator";
import RowMoveAnimator from "./RowMoveAnimator";
import { useRowDragSession } from "./useRowDragSession";
import { columnMoveKey, columnOrderKey } from "./columnMove";
import { COLUMN_REVEAL_TIMEOUT_MS, findColumnCell, revealColumnCell, type ColumnRevealRequest } from "./revealColumn";
import { findNode } from "./treeUtils";
import { collectSelection, type BoardTableSelection } from "./selectionUtils";
import CollapsedGroupSummaryRow from "./rows/CollapsedGroupSummaryRow";
import LabelEditorModal from "./menus/LabelEditorModal";
import TagManagerModal from "./menus/TagManagerModal";
import ConfigEditorModal from "./menus/ConfigEditorModal";
import DependencySetupDialog, { type DependencyDateColumn } from "./menus/DependencySetupDialog";
import LinkedItemDialog from "./menus/LinkedItemDialog";
import FormulaEditorModal, { type FormulaPreviewRow } from "./menus/FormulaEditorModal";
import CellFilterContextMenu, { type CellFilterContextMenuTarget } from "./menus/CellFilterContextMenu";
import "../monday-palette.css";
import "./table-board.css";
import "./bulk-cell-edit.scss";

/** How many rows the Formula dialog collects to preview against, before it trims to what fits on screen. */
const FORMULA_PREVIEW_SCAN_LIMIT = 20;
/** Width of the Timeline column "Set up dependencies between items" can create, the same as the "+" gallery's. */
const TIMELINE_COLUMN_WIDTH = 196;

export interface BoardTableProps {
  board_title?: string;
  /**
   * Renders just the group/row grid, with no `TableHeader`/`TableToolbar` of
   * its own and no full-page height/scroll wrapper — for use as a real
   * board's "Main table" tab body, nested inside `BoardShell` (which already
   * supplies the real header, tabs and toolbar, and owns the page's one
   * scroll container). Defaults to false, rendering the full standalone demo
   * shell instead.
   */
  embedded?: boolean;
  /** Bridges to real, API-backed data — see `UseBoardTableConfig`'s own doc comment. Omitted, BoardTable renders the standalone mock demo. */
  config?: UseBoardTableConfig;
  /**
   * Creating a row is a two-step handshake with a real board: the caller
   * persists it first and resolves with its real id, and only then does
   * `BoardTable` add it locally under that id — so every subsequent action
   * on the row (rename, cell edits) is already addressable against the real
   * backend, with no local-id-to-real-id reconciliation step. Omitted,
   * creation stays local-only (the standalone demo behavior).
   */
  onCreateItem?: (group_key: string) => Promise<string>;
  onCreateSubitem?: (item_id: string) => Promise<string>;
  /**
   * `after_group_key` is the group whose "..." menu the "Add group" row was
   * clicked from (see `GroupMenuButton`) — the new table should be persisted
   * and rendered directly below it, not appended to the end. Omitted (the
   * toolbar's own "Add new group" button, below the last table), the caller
   * should append as before.
   */
  onCreateGroup?: (after_group_key?: string) => Promise<{ key: string; title: string }>;
  /**
   * Group menu's "Duplicate this group" — clones the group (and, when
   * `with_items` is true, its whole item/subitem subtree) server-side, so
   * — like `onDuplicateColumn` below — this awaits the real API call and
   * lets the caller's own `groups`/`items` state (and so `initial_groups`)
   * bring the copies in under their real ids, rather than mutating
   * `BoardTable`'s local state with fabricated ones that later 404 on edit.
   * Omitted, `duplicateGroup` stays local-only (the standalone demo behavior).
   */
  onDuplicateGroup?: (group_key: string, with_items: boolean) => Promise<void>;
  /**
   * Row menu's own single-item "Duplicate" (an item or a subitem, with or
   * without its own subitems and updates, see `DuplicateNodeOptions`) — like `onDuplicateGroup`, this awaits the
   * real API call and lets the caller's own `items` state bring the copy in
   * under its real id, rather than mutating `BoardTable`'s local state with
   * a fabricated one that later 404s on edit. Omitted, `duplicateNode` stays
   * local-only (the standalone demo behavior).
   */
  onDuplicateNode?: (node_id: string, options: DuplicateNodeOptions) => Promise<void>;
  /**
   * Row menu's "Create new item/subitem below", like `onCreateItem`, the
   * caller persists the row first (as the next sibling of `node_id`) and
   * resolves with its real id, and only then does `BoardTable` open it for
   * naming under that id. Resolves with null when the row couldn't be created,
   * then nothing is added. Omitted, the row is only created locally.
   */
  onCreateBelow?: (node_id: string) => Promise<string | null>;
  /** Row menu's "Move to group" for a root item. Resolves once persisted, the caller's own `items` state then feeds the new placement back in through `initial_groups`. Omitted, the move stays local-only. */
  onMoveItemToGroup?: (item_id: string, group_key: string) => Promise<void>;
  /**
   * Row menu's "Convert to subitem" (`parent_id` is the item it now hangs
   * under), "Convert to item" (`parent_id` is null) and a subitem's "Move to
   * item" (`parent_id` is the new parent). Same "await, then let
   * `initial_groups` bring the result in" contract as `onMoveItemToGroup`.
   */
  onChangeNodeParent?: (node_id: string, parent_id: string | null) => Promise<void>;
  /** Row menu's "Archive", hides the row without deleting it. Same contract as `onMoveItemToGroup`. */
  onArchiveNode?: (node_id: string) => Promise<void>;
  /**
   * Persists a column picked from the "+" gallery (`ColumnPicker`, main-table
   * or subitem header). Once the caller's real create call resolves and its
   * own column list updates, the new column reaches `BoardTable` again as
   * part of `config.initial_groups` (`base_columns`) — `useBoardTable`'s
   * resync effect picks it up automatically, so no local-id handshake is
   * needed here (unlike `onCreateItem`/`onCreateSubitem`/`onCreateGroup`).
   * Omitted, `addColumn` stays local-only (the standalone demo behavior,
   * adding into `custom_columns` instead).
   *
   * Resolves with the created column's real id (like `onCreateItem`) so a
   * freshly added Formula/Connect-board/Mirror column can have its settings
   * modal opened immediately — see `openConfigEditorForKind`.
   */
  onAddColumn?: (group_key: string, scope: ColumnScope, kind: ColumnKind, label: string, default_width: number) => Promise<string | void>;
  /**
   * Column-header menu — "Duplicate column"/"Add column to the right" both
   * create a *new* column id, so they follow this same handshake (skip local
   * mutation, let the resync effect off `config.initial_groups` bring the new
   * column in once the caller's own list re-renders) rather than the
   * config-callback-inside-hook pattern `onRenameColumn`/`onDeleteColumn`/
   * `onUpdateColumnSettings`/`onChangeColumnKind` use (see `UseBoardTableConfig`).
   */
  /** `with_values` is the "Column and cell values" option, which also copies every cell. */
  onDuplicateColumn?: (group_key: string, scope: ColumnScope, column_id: string, with_values: boolean) => Promise<void>;
  /**
   * Column-header menu's "Duplicate to another board" — copies the
   * column's structure onto a different board, never its cell values (that
   * board's items are a different set of rows). Same handshake as
   * `onDuplicateColumn`: awaits the real API call and lets the caller's own
   * data bring the copy in on whichever board it actually landed on, rather
   * than mutating this board's local state with it. Omitted,
   * `duplicateColumnToBoard` stays local-only (the standalone demo behavior).
   */
  onDuplicateColumnToBoard?: (group_key: string, scope: ColumnScope, column_id: string, target_board_id: string) => Promise<void>;
  /** Same "resolves with the real id" contract as `onAddColumn` above — see its own doc comment. */
  onAddColumnRight?: (
    group_key: string,
    scope: ColumnScope,
    after_column_id: string,
    kind: ColumnKind,
    label: string,
    default_width: number
  ) => Promise<string | void>;
  /** Column menu's "Filter"/"Group by" rows — bridges to the board's toolbar (a sibling of `BoardTable`, not a descendant), which owns Filter/Sort/GroupBy state. Omitted, those rows still render but are no-ops. */
  onRequestColumnFilter?: (column_id: string) => void;
  /** Opens the column permissions dialog for a column, only passed for board owners. */
  onRequestColumnPermissions?: (column_id: string) => void;
  /** "Automate" in each column's header menu, omitted where automations are not offered. */
  column_automation?: ColumnAutomationShortcut;
  onRequestGroupByColumn?: (column_id: string) => void;
  /** Column menu's "Hide column": adds the column to the view's hidden columns, the same list the toolbar's Hide panel edits. */
  onHideColumn?: (column_id: string) => void;
  /**
   * Right-click a root item's cell > "Filter by this value"/"Exclude this value",
   * bridged to the board's toolbar like `onRequestColumnFilter`. `column_id` is
   * `"__name"` for the item-title column. Omitted, right-click keeps the browser's own menu.
   */
  onFilterByCellValue?: (item_id: string, column_id: string, exclude: boolean) => void;
  /**
   * Main-table column-header sort arrow — bridges into the same toolbar
   * (`toolbar.sort_rules` is the single source of sort truth), mirroring
   * `onRequestColumnFilter`/`onRequestGroupByColumn`. `column_id` is
   * `"__name"` for the item-title virtual column. Omitted, the main table's
   * header sort falls back to `useBoardTable`'s own local `state.sort` (the
   * standalone demo behavior) — subitem headers always use that local sort,
   * since subitem columns have no toolbar-level equivalent.
   */
  onRequestColumnSort?: (column_id: string, direction: "asc" | "desc" | null) => void;
  /** The toolbar's currently active sort column/direction, for the main table's header arrow to reflect — see `onRequestColumnSort`. Ignored (and `state.sort` used instead) when `onRequestColumnSort` is omitted. */
  active_sort_column_id?: string | null;
  active_sort_direction?: "asc" | "desc" | null;
  /**
   * Fired whenever the checked rows change, so a sibling `<SelectionActionBar />`
   * (rendered by the caller outside `BoardTable`'s own scroll container, see
   * `BoardShell`'s `selectionBar` slot) knows what is selected. Items and
   * subitems are never checked together (see `selectionUtils.ts`), so at most
   * one of the two lists is non empty and the bar shows the actions of that level.
   */
  onSelectionChange?: (selection: BoardTableSelection) => void;
  /**
   * Bumped (any new value) by the caller once a bulk action from the
   * selection bar resolves, to clear every checked row's local state. A
   * plain signal rather than a controlled `selected_ids` prop since
   * `BoardTable` otherwise owns selection entirely on its own — mirrors the
   * lightweight "tell the child to reset" convention used for one-off
   * imperative asks that don't warrant lifting the whole state up.
   */
  clear_selection_signal?: number;
  /**
   * Asks the table to open a row's name for editing, the way "+ Add item"
   * does for its own new row (blue row, name selected and ready to type).
   * Used for rows created outside the table, like the toolbar's "New item".
   * A new `nonce` is a new request. The row may arrive a render later than
   * the request, so it is kept until the row shows up in the table.
   */
  edit_item_request?: { item_id: string; nonce: number } | null;
  /**
   * Item or subitem whose item drawer is open. Its row stays highlighted
   * while the drawer shows, so the user can see where it sits in the list.
   * Null (the default) when no drawer is open.
   */
  active_row_id?: string | null;
}

/** The "Main table" board view: a Monday-style grid of groups, tree rows and subitems with rich per-column cell editing. Mirrors `BoardKanban`'s role as the generic shell for its own view kind. */
export default function BoardTable({
  board_title = "Main table",
  embedded = false,
  config,
  onCreateItem,
  onCreateSubitem,
  onCreateGroup,
  onDuplicateGroup,
  onDuplicateNode,
  onCreateBelow,
  onMoveItemToGroup,
  onChangeNodeParent,
  onArchiveNode,
  onAddColumn,
  onDuplicateColumn,
  onDuplicateColumnToBoard,
  onAddColumnRight,
  onRequestColumnFilter,
  onRequestColumnPermissions,
  column_automation,
  onRequestGroupByColumn,
  onHideColumn,
  onFilterByCellValue,
  onRequestColumnSort,
  active_sort_column_id = null,
  active_sort_direction = null,
  onSelectionChange,
  clear_selection_signal,
  edit_item_request = null,
  active_row_id = null,
}: BoardTableProps) {
  // The arrow keys start from the open item's row when no cell is active yet, see `UseBoardTableConfig.open_row_id`.
  const table_config = useMemo(() => ({ ...config, open_row_id: active_row_id }), [config, active_row_id]);
  const { state, actions: base_actions, summary_text } = useBoardTable(table_config);

  // Opening another item in the drawer brings the highlight back to it: a cell
  // still active from before would otherwise keep the highlight on its old row.
  // A cell click that moved the drawer to its own row keeps that cell active, so
  // the keyboard keeps working on it (see `useRowDrawerClicks`).
  const clearActiveCell = base_actions.clearActiveCell;
  const active_cell_row_ref = useRef<string | null>(null);
  useEffect(() => {
    active_cell_row_ref.current = state.active_cell?.node_id ?? null;
  }, [state.active_cell]);
  useEffect(() => {
    if (active_row_id && active_cell_row_ref.current !== active_row_id) clearActiveCell();
  }, [active_row_id, clearActiveCell]);

  const [cell_menu_target, setCellMenuTarget] = useState<CellFilterContextMenuTarget | null>(null);
  const closeCellFilterMenu = useCallback(() => setCellMenuTarget(null), []);
  /** Opens the "Filter by this value" menu for any cell tagged with `data-filter-cell` (see `ItemRow`). */
  const handleGridContextMenu = (event: React.MouseEvent) => {
    if (!onFilterByCellValue) return;
    const cell = (event.target as Element).closest<HTMLElement>("[data-filter-cell]");
    const item_id = cell?.dataset.itemId;
    const column_id = cell?.dataset.columnId;
    if (!item_id || !column_id) return;
    event.preventDefault();
    setCellMenuTarget({ x: event.clientX, y: event.clientY, item_id, column_id });
  };

  const selection = useMemo(() => collectSelection(state.groups, state.selected_map), [state.groups, state.selected_map]);
  const selection_key = `${selection.item_ids.join(",")}|${selection.subitem_ids.join(",")}`;

  useEffect(() => {
    onSelectionChange?.(selection);
    // Keyed by the ids, not the object, so a re-render with the same rows checked doesn't notify again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection_key]);

  const clear_selection_signal_ref = useRef(clear_selection_signal);
  useEffect(() => {
    if (clear_selection_signal === undefined || clear_selection_signal === clear_selection_signal_ref.current) return;
    clear_selection_signal_ref.current = clear_selection_signal;
    base_actions.clearSelection();
  }, [clear_selection_signal, base_actions]);

  const handled_edit_nonce_ref = useRef<number | null>(null);
  useEffect(() => {
    if (!edit_item_request || edit_item_request.nonce === handled_edit_nonce_ref.current) return;
    const group = state.groups.find((g) => findNode([g], edit_item_request.item_id));
    const node = group ? findNode([group], edit_item_request.item_id) : null;
    if (!group || !node) return;
    handled_edit_nonce_ref.current = edit_item_request.nonce;
    if (state.collapsed_groups[group.key]) base_actions.toggleGroupCollapsed(group.key);
    base_actions.startEditName(node.id, node.name, true);
  }, [edit_item_request, state.groups, state.collapsed_groups, base_actions]);

  const addItemReal = useCallback(
    (group_key: string) => {
      if (!onCreateItem) return base_actions.addItem(group_key);
      void onCreateItem(group_key).then((real_id) => base_actions.addItem(group_key, real_id));
      return "";
    },
    [onCreateItem, base_actions]
  );

  const addSubitemReal = useCallback(
    (item_id: string) => {
      if (!onCreateSubitem) return base_actions.addSubitem(item_id);
      void onCreateSubitem(item_id).then((real_id) => base_actions.addSubitem(item_id, real_id));
      return "";
    },
    [onCreateSubitem, base_actions]
  );

  const addGroupReal = useCallback(
    (after_group_key?: string) => {
      if (!onCreateGroup) return base_actions.addGroup(after_group_key);
      void onCreateGroup(after_group_key).then(({ key, title }) => base_actions.addGroup(after_group_key, key, title));
      return "";
    },
    [onCreateGroup, base_actions]
  );

  const duplicateGroupReal = useCallback(
    (group_key: string, with_items: boolean) => {
      if (!onDuplicateGroup) return base_actions.duplicateGroup(group_key, with_items);
      void onDuplicateGroup(group_key, with_items);
    },
    [onDuplicateGroup, base_actions]
  );

  const duplicateNodeReal = useCallback(
    (id: string, options: DuplicateNodeOptions) => {
      if (!onDuplicateNode) return base_actions.duplicateNode(id, options);
      void onDuplicateNode(id, options);
    },
    [onDuplicateNode, base_actions]
  );

  const createBelowReal = useCallback(
    (id: string) => {
      if (!onCreateBelow) return base_actions.createBelow(id);
      void onCreateBelow(id).then((real_id) => {
        if (real_id) base_actions.createBelow(id, real_id);
      });
    },
    [onCreateBelow, base_actions]
  );

  const moveItemToGroupReal = useCallback(
    (item_id: string, group_key: string) => {
      if (!onMoveItemToGroup) return base_actions.moveItemToGroup(item_id, group_key);
      void onMoveItemToGroup(item_id, group_key);
    },
    [onMoveItemToGroup, base_actions]
  );

  const convertItemToSubReal = useCallback(
    (item_id: string, target_item_id: string) => {
      if (!onChangeNodeParent) return base_actions.convertItemToSub(item_id, target_item_id);
      void onChangeNodeParent(item_id, target_item_id);
    },
    [onChangeNodeParent, base_actions]
  );

  const convertSubToItemReal = useCallback(
    (sub_id: string) => {
      if (!onChangeNodeParent) return base_actions.convertSubToItem(sub_id);
      void onChangeNodeParent(sub_id, null);
    },
    [onChangeNodeParent, base_actions]
  );

  const moveSubToItemReal = useCallback(
    (sub_id: string, target_item_id: string) => {
      if (!onChangeNodeParent) return base_actions.moveSubToItem(sub_id, target_item_id);
      void onChangeNodeParent(sub_id, target_item_id);
    },
    [onChangeNodeParent, base_actions]
  );

  const archiveNodeReal = useCallback(
    (id: string) => {
      if (!onArchiveNode) return base_actions.archiveNode(id);
      void onArchiveNode(id);
    },
    [onArchiveNode, base_actions]
  );

  // Formula/Connect-board/Mirror need setup (an operation + source columns, a
  // linked board, ...) before they show anything useful — monday.com opens
  // that setup dialog immediately after adding one of these, rather than
  // leaving the viewer to discover the column header's own "..." menu.
  const openConfigEditorForKind = useCallback(
    (kind: ColumnKind, column_id: string | void) => {
      if (!column_id || (kind !== "formula" && kind !== "connect_board" && kind !== "mirror" && kind !== "dependency")) return;
      base_actions.openConfigEditor(kind, column_id);
    },
    [base_actions]
  );

  // ── Reveal a newly added column ──
  // The table grows to the right, so a column added from the "+" gallery (or
  // "Add column to the right") can land past the visible edge. Like monday.com,
  // the table scrolls horizontally until the new column is in view. The request
  // waits in a ref until the column is rendered: the API path only knows the
  // id once the call resolves, and the parent's resync brings the column into
  // `state.groups` a render later.
  const table_root_ref = useRef<HTMLDivElement>(null);
  const column_reveal_ref = useRef<ColumnRevealRequest | null>(null);
  const [column_reveal_nonce, setColumnRevealNonce] = useState(0);

  const requestColumnReveal = useCallback((request: Omit<ColumnRevealRequest, "requested_at">) => {
    column_reveal_ref.current = { ...request, requested_at: Date.now() };
    setColumnRevealNonce((nonce) => nonce + 1);
  }, []);

  // Declared before the reveal effect below, so it already sees the latest groups.
  const groups_ref = useRef(state.groups);
  useEffect(() => {
    groups_ref.current = state.groups;
  }, [state.groups]);

  const scopeColumnIds = useCallback((group_key: string, scope: ColumnScope): string[] => {
    const group = groups_ref.current.find((g) => g.key === group_key);
    if (!group) return [];
    const columns = scope === "main" ? group.base_columns.concat(group.custom_columns) : group.sub_base_columns.concat(group.sub_custom_columns);
    return columns.map((c) => c.id);
  }, []);

  useEffect(() => {
    const request = column_reveal_ref.current;
    const root = table_root_ref.current;
    if (!request || !root) return;
    if (Date.now() - request.requested_at > COLUMN_REVEAL_TIMEOUT_MS) {
      column_reveal_ref.current = null;
      return;
    }
    const prior_ids = request.prior_column_ids;
    const column_id = request.column_id ?? (prior_ids ? scopeColumnIds(request.group_key, request.scope).find((id) => !prior_ids.includes(id)) : undefined);
    if (!column_id) return;
    const cell = findColumnCell(root, request.scope, column_id);
    if (!cell) return;
    column_reveal_ref.current = null;
    revealColumnCell(cell, request.scroll_to_end);
  }, [column_reveal_nonce, state.groups, scopeColumnIds]);

  const addColumnReal = useCallback(
    (group_key: string, scope: ColumnScope, kind: ColumnKind, label: string, default_width: number, after_column_id?: string) => {
      const scroll_to_end = !after_column_id;
      const onCreated = (column_id: string | void) => {
        if (column_id) requestColumnReveal({ group_key, scope, column_id, scroll_to_end });
        openConfigEditorForKind(kind, column_id);
      };
      if (after_column_id && onAddColumnRight) {
        void onAddColumnRight(group_key, scope, after_column_id, kind, label, default_width).then(onCreated);
        return;
      }
      if (!after_column_id && onAddColumn) {
        void onAddColumn(group_key, scope, kind, label, default_width).then(onCreated);
        return;
      }
      requestColumnReveal({ group_key, scope, prior_column_ids: scopeColumnIds(group_key, scope), scroll_to_end });
      return base_actions.addColumn(group_key, scope, kind, label, default_width, after_column_id);
    },
    [onAddColumn, onAddColumnRight, base_actions, openConfigEditorForKind, requestColumnReveal, scopeColumnIds]
  );

  const duplicateColumnReal = useCallback(
    (group_key: string, scope: ColumnScope, column_id: string, with_values = false) => {
      if (!onDuplicateColumn) return base_actions.duplicateColumn(group_key, scope, column_id, with_values);
      void onDuplicateColumn(group_key, scope, column_id, with_values);
    },
    [onDuplicateColumn, base_actions]
  );

  const duplicateColumnToBoardReal = useCallback(
    (group_key: string, scope: ColumnScope, column_id: string, target_board_id: string) => {
      if (!onDuplicateColumnToBoard) return base_actions.duplicateColumnToBoard(group_key, scope, column_id, target_board_id);
      void onDuplicateColumnToBoard(group_key, scope, column_id, target_board_id);
    },
    [onDuplicateColumnToBoard, base_actions]
  );

  const actions = useMemo(
    () => ({
      ...base_actions,
      addItem: addItemReal,
      addSubitem: addSubitemReal,
      addGroup: addGroupReal,
      duplicateGroup: duplicateGroupReal,
      duplicateNode: duplicateNodeReal,
      createBelow: createBelowReal,
      moveItemToGroup: moveItemToGroupReal,
      convertItemToSub: convertItemToSubReal,
      convertSubToItem: convertSubToItemReal,
      moveSubToItem: moveSubToItemReal,
      archiveNode: archiveNodeReal,
      addColumn: addColumnReal,
      duplicateColumn: duplicateColumnReal,
      duplicateColumnToBoard: duplicateColumnToBoardReal,
    }),
    [
      base_actions,
      addItemReal,
      addSubitemReal,
      addGroupReal,
      duplicateGroupReal,
      duplicateNodeReal,
      createBelowReal,
      moveItemToGroupReal,
      convertItemToSubReal,
      convertSubToItemReal,
      moveSubToItemReal,
      archiveNodeReal,
      addColumnReal,
      duplicateColumnReal,
      duplicateColumnToBoardReal,
    ]
  );

  /**
   * `state.item_column_width` is set once the user drags the Item column's own
   * resize handle (or a real board loads with one already persisted) — until
   * then this still auto-sizes from the longest item name, exactly as before.
   */
  const is_phone = useMediaQuery(PHONE_QUERY);
  const name_col_width = useMemo(() => {
    const all_names = state.groups.flatMap((g) => g.items.map((it) => it.name));
    const desktop_width = state.item_column_width ?? computeNameColWidth(all_names);
    // Phones get a narrower Item column so value columns show next to it, see `fitNameColWidth`.
    return fitNameColWidth(desktop_width, is_phone);
  }, [state.groups, state.item_column_width, is_phone]);

  /**
   * The real column the status/label editor is currently open for (see
   * `CellRenderer`'s `openLabelEditor(kind, column.id)` call) — found across
   * every group's four column lists since a column definition is the same
   * logical entity everywhere it's rendered. `options !== undefined` marks a
   * real, API-backed column (own persisted option set); a mock-demo column
   * never sets it, so the editor below falls back to the shared palette.
   */
  const label_editor_column: ColumnDef | undefined = useMemo(() => {
    const column_id = state.label_editor_column_id;
    if (!column_id) return undefined;
    for (const g of state.groups) {
      for (const list of [g.base_columns, g.custom_columns, g.sub_base_columns, g.sub_custom_columns]) {
        const found = list.find((c) => c.id === column_id);
        if (found) return found;
      }
    }
    return undefined;
  }, [state.groups, state.label_editor_column_id]);
  const is_real_label_editor_column = label_editor_column?.options !== undefined;

  /** Every distinct column across every group's four column lists, deduped by id — see `label_editor_column`'s own doc comment for why a column def is the same logical entity everywhere. Feeds the Formula/Mirror settings modals' source-column pickers. */
  const all_columns: ColumnDef[] = useMemo(() => {
    const by_id = new Map<string, ColumnDef>();
    for (const g of state.groups) {
      for (const list of [g.base_columns, g.custom_columns, g.sub_base_columns, g.sub_custom_columns]) {
        for (const c of list) by_id.set(c.id, c);
      }
    }
    return Array.from(by_id.values());
  }, [state.groups]);

  const config_editor_column: ColumnDef | undefined = useMemo(() => {
    const column_id = state.config_editor?.column_id;
    if (!column_id) return undefined;
    return all_columns.find((c) => c.id === column_id);
  }, [all_columns, state.config_editor]);

  /** Where the column being configured lives (its first group and scope), for saving its settings and adding a column next to it. */
  const config_editor_location: { group_key: string; scope: ColumnScope } | null = useMemo(() => {
    const column_id = state.config_editor?.column_id;
    if (!column_id) return null;
    for (const group of state.groups) {
      if ([...group.base_columns, ...group.custom_columns].some((c) => c.id === column_id)) return { group_key: group.key, scope: "main" };
      if ([...group.sub_base_columns, ...group.sub_custom_columns].some((c) => c.id === column_id)) return { group_key: group.key, scope: "sub" };
    }
    return null;
  }, [state.groups, state.config_editor?.column_id]);

  /** "Set up dependencies between items": "+ Create New Column" adds a Timeline right after the Dependency column. */
  const createDependencyDateColumn = useCallback(async (): Promise<DependencyDateColumn | null> => {
    const column_id = state.config_editor?.column_id;
    if (!onAddColumnRight || !config_editor_location || !column_id) return null;
    const created_id = await onAddColumnRight(config_editor_location.group_key, config_editor_location.scope, column_id, "timeline", "Timeline", TIMELINE_COLUMN_WIDTH);
    return created_id ? { id: created_id, title: "Timeline", kind: "timeline" } : null;
  }, [onAddColumnRight, config_editor_location, state.config_editor?.column_id]);

  /** The rows the Formula dialog previews its result on: the first items (or subitems, for a subitem-scope column) across the groups. */
  const formula_preview_rows: FormulaPreviewRow[] = useMemo(() => {
    if (state.config_editor?.kind !== "formula" || !config_editor_column) return [];
    const rows: FormulaPreviewRow[] = [];
    for (const group of state.groups) {
      const is_subitem_column = [...group.sub_base_columns, ...group.sub_custom_columns].some((c) => c.id === config_editor_column.id);
      for (const item of group.items) {
        for (const node of is_subitem_column ? item.subs : [item]) {
          rows.push({ id: node.id, name: node.name, values: node.values });
          if (rows.length >= FORMULA_PREVIEW_SCAN_LIMIT) return rows;
        }
      }
    }
    return rows;
  }, [state.groups, state.config_editor?.kind, config_editor_column]);

  const column_order_key = useMemo(() => columnOrderKey(state.groups), [state.groups]);
  // Row drag and drop, inside a table and across tables: the window side of the
  // drag (drop, cancel, auto scroll) and the slide/landing animations.
  const row_move_root_ref = useRef<HTMLDivElement>(null);
  const is_row_dragging = !!state.drag;
  useRowDragSession(row_move_root_ref, is_row_dragging, actions.onDragEnd);
  const dragging_column_key = state.column_drag ? columnMoveKey(state.column_drag.scope, state.column_drag.column_id) : null;

  // While the drawer is open the whole row is highlighted, like monday.com: the
  // drawer's row at first, then the row of the active cell as the arrow keys
  // move it. The drawer keeps its item on arrows, see `OpenRowContext`, while a
  // click on another row moves the drawer there (`useRowDrawerClicks`).
  const highlighted_row_id = active_row_id ? (state.active_cell?.node_id ?? active_row_id) : null;

  // Phones turn the frozen columns off (checkbox, Item, comment icon, pinned columns), so the whole
  // row scrolls sideways instead of a fixed Item column covering most of the screen. Larger screens
  // keep them exactly as before. See `stickyColumns.ts`.
  const grid = (
    <StickyColumnsContext.Provider value={!is_phone}>
    <OpenRowContext.Provider value={active_row_id}>
    <ActiveRowContext.Provider value={highlighted_row_id}>
    <ColumnMoveAnimator order_key={column_order_key} dragging_key={dragging_column_key}>
    <RowMoveAnimator groups={state.groups} is_dragging={is_row_dragging} landing={state.last_row_drop} root_ref={row_move_root_ref}>
      {!embedded && <div className="h-[26px]" />}
      <SortableGroupList
        state={state}
        actions={actions}
        renderGroup={(group, index, view_state, is_reordering) => (
          <GroupSection
            group={group}
            group_index={index}
            name_col_width={name_col_width}
            state={view_state}
            actions={actions}
            onRequestColumnFilter={onRequestColumnFilter}
            onRequestColumnPermissions={onRequestColumnPermissions}
            column_automation={column_automation}
            onRequestGroupByColumn={onRequestGroupByColumn}
            onHideColumn={onHideColumn}
            onRequestColumnSort={onRequestColumnSort}
            active_sort_column_id={active_sort_column_id}
            active_sort_direction={active_sort_direction}
            is_reordering={is_reordering}
          />
        )}
        renderPreview={(group, view_state) => (
          <CollapsedGroupSummaryRow
            group={group}
            name_col_width={name_col_width}
            min_width={mainMinWidth(name_col_width, group.base_columns, group.custom_columns)}
            state={view_state}
            actions={actions}
          />
        )}
      />
      {!state.read_only && state.can_edit_structure && state.can_create_items && (
        <button
          type="button"
          data-row-flip-key="add-group"
          onClick={(e) => { e.stopPropagation(); actions.addGroup(); }}
          className="mt-4 flex items-center gap-2 rounded-[6px] px-2 py-2 text-[13.5px] font-medium text-boardtree-text-muted hover:bg-boardtree-hover hover:text-boardtree-accent"
        >
          <svg viewBox="0 0 14 14" width="13" height="13"><path d="M7 2.6 V11.4 M2.6 7 H11.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
          Add new group
        </button>
      )}
    </RowMoveAnimator>
    </ColumnMoveAnimator>
    </ActiveRowContext.Provider>
    </OpenRowContext.Provider>
    </StickyColumnsContext.Provider>
  );

  const modals = (
    <>
      {cell_menu_target && onFilterByCellValue && (
        <CellFilterContextMenu
          target={cell_menu_target}
          onFilter={(exclude) => onFilterByCellValue(cell_menu_target.item_id, cell_menu_target.column_id, exclude)}
          onClose={closeCellFilterMenu}
        />
      )}
      {state.label_editor_kind === "status" && (is_real_label_editor_column ? (
        <LabelEditorModal
          title="Edit status labels"
          defs={label_editor_column!.options!}
          onRename={(id, label) => actions.renameColumnOption(label_editor_column!.id, id, label)}
          onColor={(id, color) => actions.recolorColumnOption(label_editor_column!.id, id, color)}
          onDelete={(id) => actions.deleteColumnOption(label_editor_column!.id, id)}
          onAdd={() =>
            actions.addColumnOption(label_editor_column!.id, {
              label: "New status",
              color: STATUS_PALETTE[label_editor_column!.options!.length % STATUS_PALETTE.length],
            })
          }
          onClose={actions.closeLabelEditor}
        />
      ) : (
        <LabelEditorModal
          title="Edit status labels"
          defs={state.status_defs}
          onRename={actions.renameStatusDef}
          onColor={actions.setStatusDefColor}
          onDelete={actions.deleteStatusDef}
          onAdd={actions.addStatusDef}
          onClose={actions.closeLabelEditor}
        />
      ))}
      {state.label_editor_kind === "label" && (is_real_label_editor_column ? (
        <LabelEditorModal
          title="Edit labels"
          defs={label_editor_column!.options!}
          onRename={(id, label) => actions.renameColumnOption(label_editor_column!.id, id, label)}
          onColor={(id, color) => actions.recolorColumnOption(label_editor_column!.id, id, color)}
          onDelete={(id) => actions.deleteColumnOption(label_editor_column!.id, id)}
          onAdd={() =>
            actions.addColumnOption(label_editor_column!.id, {
              label: "New label",
              color: STATUS_PALETTE[label_editor_column!.options!.length % STATUS_PALETTE.length],
            })
          }
          onClose={actions.closeLabelEditor}
        />
      ) : (
        <LabelEditorModal
          title="Edit labels"
          defs={state.label_defs}
          onRename={actions.renameLabelDef}
          onColor={actions.setLabelDefColor}
          onDelete={actions.deleteLabelDef}
          onAdd={actions.addLabelDef}
          onClose={actions.closeLabelEditor}
        />
      ))}
      {state.tag_editor_open && (
        <TagManagerModal
          tag_defs={state.tag_defs}
          onColor={actions.setTagDefColor}
          onRename={actions.renameTagDef}
          onDelete={actions.deleteTagDef}
          onAdd={actions.addTagDef}
          onClose={actions.closeTagEditor}
        />
      )}
      {state.linked_item && <LinkedItemDialog item_ref={state.linked_item} people={state.people} actions={actions} />}
      {state.config_editor && config_editor_column &&
        (state.config_editor.kind === "formula" ? (
          <FormulaEditorModal column={config_editor_column} preview_rows={formula_preview_rows} actions={actions} onClose={actions.closeConfigEditor} />
        ) : state.config_editor.kind === "dependency" ? (
          <DependencySetupDialog
            column={config_editor_column}
            can_create_column={Boolean(onAddColumnRight && config_editor_location) && state.can_edit_structure && !state.read_only}
            onCreateColumn={createDependencyDateColumn}
            onSave={(dependency) => {
              if (config_editor_location) actions.updateColumnSettings(config_editor_location.group_key, config_editor_location.scope, config_editor_column.id, { dependency });
            }}
            onClose={actions.closeConfigEditor}
          />
        ) : (
          <ConfigEditorModal
            kind={state.config_editor.kind}
            column={config_editor_column}
            sibling_columns={all_columns}
            actions={actions}
            onClose={actions.closeConfigEditor}
          />
        ))}
    </>
  );

  if (embedded) {
    return (
      <div className={`table-board-view board-table-theme ${boardTreeFontClassName}`}>
        {/*
          `isolate` gives the grid its own stacking context. `GroupHeaderBar`/
          `GroupColumnHeaderRow` deliberately spike their z-index up to 200
          while one of their own popovers is open, so that row wins against
          every OTHER group's sticky header within this same table (see
          `GroupColumnHeaderRow`'s own doc comment). Without a stacking
          context here, that z-index escapes this table entirely and competes
          against the app shell itself (the mobile sidebar, its backdrop,
          ...), which sit outside `BoardShell` at a lower z-index and have no
          business ever losing to a table header. `isolate` caps that
          competition to this subtree, so the table's own headers only ever
          out-rank content inside the table, never the shell around it.
        */}
        <div ref={table_root_ref} className="isolate" onContextMenu={handleGridContextMenu}>{grid}</div>
        {modals}
      </div>
    );
  }

  return (
    <div className={`table-board-view table-board-root board-table-theme flex h-screen flex-col overflow-hidden bg-boardtree-bg text-boardtree-text ${boardTreeFontClassName}`}>
      <TableHeader board_title={board_title} />
      <TableToolbar summary_text={summary_text} onNewItem={() => state.groups[0] && actions.addItem(state.groups[0].key)} />

      <div className="min-h-0 flex-1">
        {/* Horizontal padding sits on this inner wrapper, not the `overflow-auto`
            element, for the same reason as `BoardShell`'s own scroll wrapper:
            padding on the scrolling ancestor itself breaks the sticky Item/
            checkbox columns, leaving a gap once horizontal scroll sticks them. */}
        <div className="table-board-scroll h-full overflow-auto pb-[60px]">
          {/* See the `embedded` branch above for why this needs `isolate`. */}
          <div ref={table_root_ref} className="table-board-grid isolate px-7" onContextMenu={handleGridContextMenu}>{grid}</div>
        </div>
      </div>

      {modals}
    </div>
  );
}
