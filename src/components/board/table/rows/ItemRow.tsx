"use client";

import { memo, useEffect, useMemo, useRef, type CSSProperties } from "react";
import type { BoardTableActions, BoardTableState } from "../useBoardTable";
import type { BoardTableGroup, BoardTableItem } from "../types";
import { ROW_HEIGHT_PX, mainGridTemplate, mainStickyOffsets } from "../layoutUtils";
import CellRenderer from "../cells/CellRenderer";
import RowMenu, { type RowMenuTarget } from "../menus/RowMenu";
import { getConvertBlockedReason } from "../menus/rowMenuRules";
import TreeBar from "./TreeBar";
import ItemCommentsButton from "./ItemCommentsButton";
import { conditionalColorFill } from "../colorUtils";
import { isValueInvalid } from "../validationUtils";
import EmojiInsertButton from "../../EmojiInsertButton";
import { highlightSearchMatches } from "../searchHighlight";
import { columnMoveKey } from "../columnMove";
import { useTextEntryDragLock } from "./useTextEntryDragLock";
import { startRowDrag } from "../rowDragImage";
import { rowDragPlacement } from "../rowDragUtils";
import ExpandingCellEditor from "../cells/ExpandingCellEditor";
import ItemNameLabel from "./ItemNameLabel";
import { ITEM_NAME_MAX_LENGTH } from "../constants";
import "./item-name-cell.scss";
import { frozenCellFill, stickyCellStyle, useStickyColumns } from "../stickyColumns";
import { useActiveRowHighlight } from "./useActiveRowHighlight";
import { useIsOpenRowMarker } from "../activeRow";
import "./active-row.scss";
import { useRowDrawerClicks } from "./useRowDrawerClicks";
import { useRowHoldBadge, useRowHoldControls } from "../../row-hold/RowHoldContext";
import { RowHoldBadge, RowHoldTimerLine } from "../../row-hold/RowHoldBadge";
import { PendingMoveBadge, PendingMoveTimerLine, usePendingMove } from "../../automations/pending-move/PendingMoveBadge";
import { areRowPropsEqual } from "./rowMemo";

const NO_TARGETS: RowMenuTarget[] = [];

/** Wraps the (case-insensitive) first occurrence of `query` inside `text` in a `<mark>`, for the item-title span's Ctrl/Cmd+F active-match highlight. Returns `text` unchanged when there's no match. */
interface ItemRowProps {
  item: BoardTableItem;
  group: BoardTableGroup;
  name_col_width: number;
  min_width: number;
  state: BoardTableState;
  actions: BoardTableActions;
}

function ItemRow({ item, group, name_col_width, min_width, state, actions }: ItemRowProps) {
  const is_sticky_columns = useStickyColumns();
  const is_open = !!state.open_map[item.id];
  const is_selected = !!state.selected_map[item.id];
  const is_editing = state.editing_id === item.id;
  const is_hovered = state.hover_row_id === item.id;
  const is_row_menu_open = state.open_row_menu_id === item.id;
  const is_dragging = state.drag?.node_id === item.id;
  const row_h = ROW_HEIGHT_PX[state.row_height];
  const row_color = state.row_colors[item.id];
  const name_cell_ref = useRef<HTMLDivElement>(null);
  // The item open in the drawer stays highlighted, like monday.com.
  const is_active = useActiveRowHighlight(item.id, name_cell_ref);
  // The drawer's own row, once the arrow keys moved the highlight elsewhere.
  const is_open_marker = useIsOpenRowMarker(item.id);
  // Created or just edited on a filtered or sorted board: the row waits a moment before it hides or moves.
  const hold = useRowHoldBadge(item.id);
  const hold_controls = useRowHoldControls();
  // An automation is about to move this item to another group ("wait 3 seconds, move to Completed").
  const pending_move = usePendingMove(item.id);
  // Clicks that open this item in the drawer, or move an open drawer here, like monday.com.
  const drawer_clicks = useRowDrawerClicks({
    node_id: item.id,
    is_editing,
    openItem: actions.openItem,
    startEditName: () => actions.startEditName(item.id, item.name),
  });
  // Editing the name highlights the whole row, like monday.com.
  const row_bg = is_editing
    ? "var(--color-boardtree-selected)"
    : is_active
      ? is_hovered ? "var(--color-boardtree-active-hover)" : "var(--color-boardtree-active)"
    : is_open_marker
      ? "var(--color-boardtree-open, var(--color-boardtree-active))"
    : is_selected
      ? "var(--color-boardtree-selected)"
    : row_color
      ? conditionalColorFill(row_color, is_hovered)
      : is_hovered
        ? "var(--color-boardtree-hover)"
        : "var(--color-boardtree-surface)";
  const has_subs = item.subs.length > 0;
  const is_active_match = state.active_search_match?.node_id === item.id;
  const is_active_name_match = is_active_match && state.active_search_match?.column_id === "__name";
  // The Item column (checkbox + name + comment icon) always freezes; any
  // extra leading value columns freeze too once pinned from the toolbar's
  // "Choose columns to pin" control, see `mainStickyOffsets`'s own comment.
  const pinned_columns = is_sticky_columns ? group.base_columns.slice(0, state.pinned_column_count) : [];
  const sticky_offsets = mainStickyOffsets(name_col_width, pinned_columns);

  // Built only while this row's menu is open: "Convert to subitem of" lists every item on the board,
  // and building it on each render of each row cost rows x items on a big board.
  const move_targets = useMemo<RowMenuTarget[]>(
    () => (is_row_menu_open ? state.groups.map((g) => ({ id: g.key, label: g.title, current: g.key === group.key, color: g.color })) : NO_TARGETS),
    [is_row_menu_open, state.groups, group.key]
  );
  const convert_targets = useMemo<RowMenuTarget[]>(
    () => (is_row_menu_open ? state.groups.flatMap((g) => g.items.filter((it) => it.id !== item.id).map((it) => ({ id: it.id, label: it.name }))) : NO_TARGETS),
    [is_row_menu_open, state.groups, item.id]
  );

  const row_apps = actions.getRowApps();
  const main_tpl = mainGridTemplate(name_col_width, group.base_columns, group.custom_columns);
  const menu_btn_ref = useRef<HTMLButtonElement>(null);
  const name_input_ref = useRef<HTMLTextAreaElement>(null);
  const name_box_ref = useRef<HTMLDivElement>(null);
  // Picking an emoji blurs the name input (the picker's grid is a portaled
  // element outside it), which would otherwise reach `onBlur` before the
  // pick's own text update lands and commit the edit out from under it.
  const is_emoji_palette_open_ref = useRef(false);
  // A native `dragstart` event's own `target` is always the row (the
  // `draggable` element itself), never the fill handle the gesture actually
  // began on — so the row's `onDragStart` can't tell the two apart just by
  // inspecting the event. This ref is set synchronously by the handle's own
  // `onMouseDown` (which always fires first) and read once by the very next
  // `onDragStart`, letting the row cancel its own native drag when that's
  // where the gesture really came from.
  const fill_handle_mousedown_ref = useRef(false);
  // A fill-drag ends on a plain `mouseup` (no native `dragend` ever fires,
  // since `dragstart` was cancelled) — this is what clears the ref again for
  // the row's next, ordinary drag-to-reorder gesture.
  useEffect(() => {
    const clear = () => { fill_handle_mousedown_ref.current = false; };
    window.addEventListener("mouseup", clear);
    return () => window.removeEventListener("mouseup", clear);
  }, []);

  const row_ref = useRef<HTMLDivElement>(null);
  const { is_text_entry_focused, shouldCancelDrag, lock_handlers } = useTextEntryDragLock(row_ref);
  const is_cell_menu_open = !!state.open_cell_menu_key?.startsWith(`${item.id}:`);
  // The countdown pauses while the row is being worked on (renaming, typing in a cell, a picker or the row menu open,
  // the item open in the drawer), and while the pointer rests on a row about to be hidden.
  const should_pause_hold =
    !!hold && (is_editing || is_text_entry_focused || is_cell_menu_open || is_row_menu_open || is_active || (hold.kind === "filter" && is_hovered));
  const has_hold = !!hold;
  const is_hold_pinned = !!hold?.entry.is_pinned;
  useEffect(() => {
    if (!hold_controls || !has_hold || is_hold_pinned) return;
    if (should_pause_hold) hold_controls.pauseRow(item.id);
    else hold_controls.resumeRow(item.id);
  }, [hold_controls, has_hold, is_hold_pinned, should_pause_hold, item.id]);
  // A freshly created row opens with its placeholder name selected (`select_all` on the editor), so typing replaces it.
  // Ctrl/Cmd+F "N of M" jump navigation — scrolls the newly active match's
  // row into view, mirroring a browser's own in-page find.
  useEffect(() => {
    if (is_active_match) row_ref.current?.scrollIntoView({ block: "nearest" });
  }, [is_active_match]);

  return (
    <div
      ref={row_ref}
      className="relative flex items-stretch"
      data-row-node-id={item.id}
      data-row-active={is_active || undefined}
      aria-current={is_active || undefined}
      data-row-dragging={is_dragging ? "true" : undefined}
      style={{
        minWidth: min_width,
        background: row_bg,
        outline: is_active_match ? "2px solid #fdab3d" : undefined,
        outlineOffset: is_active_match ? "-2px" : undefined,
        "--row-group-color": group.color,
      } as CSSProperties}
      // Not draggable while the name or any text field in the row is being
      // edited, so mouse drags select text instead of moving the item.
      draggable={!state.read_only && !is_editing && !is_text_entry_focused}
      {...lock_handlers}
      onDragStart={(e) => {
        if (shouldCancelDrag(e)) return;
        // See `fill_handle_mousedown_ref`'s own doc comment, a fill-handle
        // drag starts inside this same `draggable` row, and must cancel the
        // row's own native drag instead of reordering it.
        if (fill_handle_mousedown_ref.current) {
          e.preventDefault();
          return;
        }
        startRowDrag(e, {
          node_id: item.id,
          name: item.name,
          color: group.color,
          meta: has_subs ? `${item.subs.length} ${item.subs.length === 1 ? "subitem" : "subitems"}` : undefined,
        });
        actions.onDragStart(item.id, "ROOT");
      }}
      // Which half of this row the pointer is over (on its real position, not mid slide, see
      // `rowDragPlacement`) decides when the dragged row takes its slot.
      // The drag itself is finished by `useRowDragSession`, since this row may remount in another table mid drag.
      onDragOver={(e) => {
        e.preventDefault();
        actions.onDragOver(item.id, "ROOT", rowDragPlacement(e));
      }}
      onMouseEnter={() => actions.setHoverRow(item.id)}
      onMouseLeave={() => actions.setHoverRow(null)}
    >
      {!state.read_only && (
        <div className="absolute -left-[27px] top-2 z-[120]">
          <button
            ref={menu_btn_ref}
            type="button"
            onClick={(e) => { e.stopPropagation(); actions.openRowMenu(item.id); }}
            aria-label="Item options"
            aria-haspopup="menu"
            aria-expanded={is_row_menu_open}
            className="flex h-6 w-6 items-center justify-center rounded-[5px] text-boardtree-text-muted hover:bg-boardtree-hover-strong hover:text-boardtree-accent"
            style={{ background: is_row_menu_open ? "var(--color-boardtree-hover-strong)" : "transparent", opacity: is_hovered || is_row_menu_open ? 1 : 0, pointerEvents: is_hovered || is_row_menu_open ? "auto" : "none" }}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="4" cy="8" r="1.3" fill="currentColor" /><circle cx="8" cy="8" r="1.3" fill="currentColor" /><circle cx="12" cy="8" r="1.3" fill="currentColor" /></svg>
          </button>
          {is_row_menu_open && (
            <RowMenu
              is_sub={false}
              anchor_el={menu_btn_ref.current}
              move_targets={move_targets}
              convert_targets={convert_targets}
              convert_blocked_reason={getConvertBlockedReason(item.subs.length)}
              copied={state.copied_row_id === item.id}
              onOpen={() => actions.openItem(item.id)}
              onOpenInNewTab={() => actions.openRowInNewTab(item.id)}
              is_priority={!!item.is_priority}
              recurrence={item.recurrence}
              onCopyLink={() => actions.copyRowLink(item.id)}
              onCreateBelow={() => actions.createBelow(item.id)}
              onAddSubitem={() => actions.addSubitem(item.id)}
              duplicate_counts={{
                subitem_count: item.subs.length,
                update_count: item.comment_count ?? 0,
                subitem_update_count: item.subs.reduce((total, sub) => total + (sub.comment_count ?? 0), 0),
              }}
              onDuplicate={(options) => actions.duplicateNode(item.id, options)}
              onMoveTo={(target_id) => actions.moveItemToGroup(item.id, target_id)}
              onConvertToItem={() => {}}
              onConvertToSubOf={(target_id) => actions.convertItemToSub(item.id, target_id)}
              onTogglePriority={() => actions.toggleNodePriority(item.id)}
              onSetRecurrence={(frequency, interval_count) => actions.setItemRecurrence(item.id, { frequency, interval_count })}
              onClearRecurrence={() => actions.clearItemRecurrence(item.id)}
              onOpenIntegrations={row_apps.has_integrations ? () => actions.openRowApp("integrations") : undefined}
              onOpenAutomations={row_apps.has_automations ? () => actions.openRowApp("automations") : undefined}
              onArchive={() => actions.archiveNode(item.id)}
              onDelete={() => actions.deleteNode(item.id)}
              onClose={actions.closeRowMenu}
            />
          )}
        </div>
      )}

      <TreeBar variant="gutter" color={group.color} is_active={is_hovered || is_selected || is_active || is_open_marker} />

      <div className="relative flex-1 border-b border-boardtree-grid" style={{ display: "grid", gridTemplateColumns: main_tpl }}>
        {is_active && <div className="board-row-active-frame" aria-hidden="true" />}
        {hold ? <RowHoldTimerLine hold={hold} /> : pending_move && <PendingMoveTimerLine move={pending_move} />}
        <div className="flex items-center justify-center" style={{ height: row_h, ...stickyCellStyle(is_sticky_columns, sticky_offsets[0]), zIndex: 15, ...frozenCellFill(row_bg) }}>
          {/* Inside the frozen checkbox cell, so it stays put while the row scrolls sideways. */}
          {is_open_marker && <div className="board-row-open-marker" aria-hidden="true" />}
          <button
            type="button"
            role="checkbox"
            aria-checked={is_selected}
            aria-label={`Select item ${item.name}`}
            onMouseDown={(e) => { if (e.shiftKey) e.preventDefault(); }}
            onClick={(e) => actions.toggleSelected(item.id, { is_range: e.shiftKey })}
            className="flex items-center justify-center"
          >
            {is_selected ? (
              <span className="flex h-4 w-4 items-center justify-center rounded-[4px] bg-boardtree-accent">
                <svg viewBox="0 0 14 14" width="10" height="10"><path d="M2 7.4 L5.4 10.8 L12 3.4" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" /></svg>
              </span>
            ) : (
              <span className="h-4 w-4 rounded-[4px] border border-boardtree-control-border bg-boardtree-surface hover:border-boardtree-accent" />
            )}
          </button>
        </div>

        {/* The whole name cell is the drag handle, like monday.com, see `item-name-cell.scss`. */}
        <div
          ref={name_cell_ref}
          className="item-name-cell flex items-center gap-0.5 pl-1 pr-1.5"
          data-draggable={!state.read_only && !is_editing}
          data-opens-item={!is_editing && !drawer_clicks.is_open_row}
          onClick={drawer_clicks.onNameCellClick}
          style={{
            height: row_h,
            ...stickyCellStyle(is_sticky_columns, sticky_offsets[1]),
            zIndex: is_editing ? 16 : 15,
            // While editing, the whole cell reads as the field, like monday.com: white fill here,
            // and `ExpandingCellEditor` draws the blue frame on the cell's own rect.
            ...frozenCellFill(is_editing ? "var(--color-boardtree-surface)" : row_bg),
          }}
        >
          {/* The expand arrow always shows for items with subitems or an open subitems table, and on hover for the rest,
              like monday.com. It opens the subitems table even when it is empty, so the first one can be added there. */}
          <button
            type="button"
            onClick={() => actions.toggleItemOpen(item.id)}
            aria-label={is_open ? "Hide subitems" : "Show subitems"}
            aria-expanded={is_open}
            data-shown={has_subs || is_open || (is_hovered && !is_editing) || undefined}
            className="item-expand-toggle flex h-5 w-5 flex-none items-center justify-center rounded-[4px] text-boardtree-text hover:bg-boardtree-hover-strong"
          >
            <svg className="item-expand-toggle__icon" viewBox="0 0 12 12" width="11" height="11"><path d="M4.5 3 L8 6 L4.5 9" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
          </button>
          {/* `data-filter-cell` feeds the table's right-click "Filter by this value" menu (see `BoardTable`). */}
          {/* While renaming, `ExpandingCellEditor` turns the whole cell into the field, with the text starting at this box, and grows to show the whole name, like Google Sheets. */}
          <div ref={name_box_ref} className="flex min-w-0 flex-1 items-center self-stretch" data-filter-cell="true" data-item-id={item.id} data-column-id="__name">
            <ItemNameLabel
              name={item.name}
              onStartEdit={drawer_clicks.onNameLabelClick}
              className={`item-name-cell__label max-w-full px-1.5 py-0.5 text-board-cell text-boardtree-text ${is_editing ? "invisible" : ""} ${
                state.row_height === "quad"
                  ? "line-clamp-4 whitespace-pre-line"
                  : state.row_height === "triple"
                    ? "line-clamp-3 whitespace-pre-line"
                    : state.row_height === "double"
                      ? "line-clamp-2 whitespace-pre-line"
                      : "truncate"
              }`}
            >
              {highlightSearchMatches(item.name, state.search_query, is_active_name_match)}
            </ItemNameLabel>
            {is_editing && (
              <ExpandingCellEditor
                anchor_ref={name_cell_ref}
                text_start_ref={name_box_ref}
                text_padding_x={6}
                textarea_ref={name_input_ref}
                value={state.edit_draft}
                onChange={actions.updateEditDraft}
                onCommit={actions.commitEditName}
                onCancel={actions.cancelEditName}
                select_all={state.edit_select_all}
                is_blur_suspended_ref={is_emoji_palette_open_ref}
                aria_label="Item name"
                allow_line_breaks
                max_length={ITEM_NAME_MAX_LENGTH}
                trailing={
                  <EmojiInsertButton
                    input_ref={name_input_ref}
                    value={state.edit_draft}
                    onChange={actions.updateEditDraft}
                    onOpenChange={(is_open) => {
                      is_emoji_palette_open_ref.current = is_open;
                      // Closing the palette without a pick leaves focus outside, so the edit settles like a click out.
                      if (!is_open) requestAnimationFrame(() => name_input_ref.current?.focus());
                    }}
                    size={13}
                  />
                }
              />
            )}
          </div>
          {/* The hover icons step aside while editing so the field spans the whole cell, like monday.com.
              They are only mounted while they show, so a resting row gives the name the full cell width
              instead of reserving blank space for invisible icons. The comment icon opens the drawer. */}
          {!is_editing && (
            <>
              {(is_hovered || item.is_priority) && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); actions.toggleNodePriority(item.id); }}
                  title={item.is_priority ? "Unmark as priority" : "Mark as priority, this task sorts above the rest"}
                  className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[5px] hover:bg-boardtree-hover-strong"
                  style={{ color: item.is_priority ? "#e29703" : "var(--color-boardtree-text-faint)" }}
                >
                  <svg viewBox="0 0 16 16" width="13" height="13">
                    <path
                      d="M8 1.7 l1.8 3.9 4.3 .5 -3.2 2.9 .9 4.2 -3.8 -2.2 -3.8 2.2 .9 -4.2 -3.2 -2.9 4.3 -.5z"
                      fill={item.is_priority ? "currentColor" : "none"}
                      stroke={item.is_priority ? "none" : "currentColor"}
                      strokeWidth={item.is_priority ? undefined : "1.2"}
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              )}
              {item.recurrence && (
                <span
                  title={`Recurs every ${item.recurrence.interval_count} ${item.recurrence.frequency === "daily" ? "day(s)" : item.recurrence.frequency === "weekly" ? "week(s)" : "month(s)"}`}
                  className="flex h-[18px] w-[18px] flex-none items-center justify-center text-boardtree-accent"
                >
                  <svg viewBox="0 0 16 16" width="13" height="13"><path d="M3 8 a5 5 0 0 1 8.5 -3.5 M13 4.6 V7.4 H10.2 M13 8 a5 5 0 0 1 -8.5 3.5 M3 11.4 V8.6 H5.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </span>
              )}
              {hold && <RowHoldBadge row_id={item.id} hold={hold} />}
              {pending_move && <PendingMoveBadge move={pending_move} />}
              {has_subs && (
                <button type="button" onClick={() => actions.toggleItemOpen(item.id)} className="flex-none rounded-[4px] bg-boardtree-border-soft px-1.5 text-board-caption text-boardtree-text">
                  {item.subs.length}
                </button>
              )}
              {is_hovered && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); actions.addSubitem(item.id); }}
                  title="Add subitem"
                  className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full text-boardtree-text-faint hover:bg-boardtree-hover-strong hover:text-boardtree-accent"
                >
                  <svg viewBox="0 0 14 14" width="13" height="13"><circle cx="7" cy="7" r="5.4" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M7 4.6 V9.4 M4.6 7 H9.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-center border-r border-boardtree-grid" style={{ height: row_h, ...stickyCellStyle(is_sticky_columns, sticky_offsets[2]), zIndex: 15, ...frozenCellFill(row_bg) }}>
          <ItemCommentsButton
            item_id={item.id}
            comment_count={item.comment_count}
            is_mentioned={item.has_viewer_mention}
            onOpen={actions.openComments}
          />
        </div>

        {group.base_columns.concat(group.custom_columns).map((col, col_index) => {
          const is_active = state.active_cell?.node_id === item.id && state.active_cell?.column_id === col.id;
          const is_fill_target =
            !!state.fill_drag &&
            state.fill_drag.column_id === col.id &&
            state.fill_drag.hovered_node_id === item.id &&
            state.fill_drag.anchor_node_id !== item.id;
          const is_pinned = col_index < pinned_columns.length;
          const is_invalid = !is_active && !is_fill_target && isValueInvalid(col, item.values[col.id]);
          const is_search_match = is_active_match && state.active_search_match?.column_id === col.id;
          const cell_color = state.cell_colors[item.id]?.[col.id];
          // A solid Status cell paints its own label color edge to edge, which would hide a plain background, so a
          // Cell rule on it draws a frame in the rule's color instead.
          const is_self_filled = col.kind === "status";
          return (
            <div
              key={col.id}
              data-column-move={columnMoveKey("main", col.id)}
              data-filter-cell="true"
              data-item-id={item.id}
              data-column-id={col.id}
              className="board-cell relative flex min-w-0 items-stretch border-r border-boardtree-grid"
              title={is_invalid ? "This column requires a valid value" : undefined}
              style={{
                height: row_h,
                // Pinned cells are frozen too, so their fill stays opaque like the Item column's.
                ...(cell_color && !is_self_filled
                  ? (is_pinned ? frozenCellFill(conditionalColorFill(cell_color, is_hovered)) : { backgroundColor: conditionalColorFill(cell_color, is_hovered) })
                  : is_pinned ? frozenCellFill(row_bg) : {}),
                position: is_pinned ? "sticky" : undefined,
                left: is_pinned ? sticky_offsets[3 + col_index] : undefined,
                // `outline` (not `box-shadow`) so the ring still shows on top
                // of a cell whose own content paints an opaque, edge-to-edge
                // background (Status/Label/Progress/Timeline pills) — an
                // inset box-shadow on this wrapper would otherwise be
                // completely covered by that child's fill.
                outline: is_active
                  ? "2px solid var(--color-boardtree-accent)"
                  : is_fill_target
                    ? "1.5px dashed var(--color-boardtree-accent)"
                    : is_search_match
                      ? "2px solid #fdab3d"
                      : is_invalid
                        ? "1.5px solid #e2445c"
                        : undefined,
                outlineOffset: is_active || is_fill_target || is_search_match || is_invalid ? "-2px" : undefined,
                zIndex: is_pinned ? 15 : is_active ? 5 : undefined,
              }}
              onMouseDown={() => actions.setActiveCell(item.id, col.id)}
              onClickCapture={drawer_clicks.onValueCellClickCapture}
              onMouseEnter={() => {
                if (state.fill_drag?.column_id === col.id) actions.updateFillDragHover(item.id);
              }}
            >
              <CellRenderer node_id={item.id} column={col} values={item.values} node_name={item.name} state={state} actions={actions} group_color={group.color} />
              {cell_color && is_self_filled && (
                <div aria-hidden className="pointer-events-none absolute inset-0" style={{ boxShadow: `inset 0 0 0 3px ${cell_color}` }} />
              )}
              {is_active && (
                <div
                  data-fill-handle="true"
                  draggable={false}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    fill_handle_mousedown_ref.current = true;
                    actions.startFillDrag(item.id, col.id);
                  }}
                  className="absolute -bottom-[4px] -right-[4px] z-10 h-[9px] w-[9px] cursor-crosshair rounded-[1.5px] border border-white bg-boardtree-accent"
                />
              )}
            </div>
          );
        })}

        <div style={{ height: row_h }} />
        <div style={{ height: row_h }} />
      </div>
    </div>
  );
}

/** Re-renders only when something this row shows changed, see `rowMemo.ts`. */
export default memo(ItemRow, areRowPropsEqual<ItemRowProps>((props) => props.item.id));
