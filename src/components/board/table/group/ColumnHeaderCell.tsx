"use client";

import { useRef, useState } from "react";
import ColumnMenu, { type ColumnMenuColumn } from "../menus/ColumnMenu";
import ColumnResizeHandle from "./ColumnResizeHandle";
import ColumnInfoButton, { hasColumnInfo } from "./ColumnInfoButton";
import ColumnDescriptionModal from "../menus/ColumnDescriptionModal";
import EmojiInsertButton from "../../EmojiInsertButton";
import type { ColumnKind, ColumnSettingsPatch } from "../types";
import { DEPENDENCY_MODE_OPTIONS } from "../menus/DependencySetupDialog";
import { columnDragSide, setColumnDragImage } from "../columnMove";
import type { ColumnDragSide } from "../useBoardTable";
import { stickyCellStyle, useStickyColumns } from "../stickyColumns";

/** What a Dependency column's (i) says: its mode and the column it schedules. */
function describeDependencySetup(column: ColumnMenuColumn): string {
  const mode = column.dependency?.mode ?? "none";
  const mode_label = DEPENDENCY_MODE_OPTIONS.find((option) => option.mode === mode)?.label ?? "No action";
  const date_column = column.dependency_date_columns?.find((candidate) => candidate.id === column.dependency?.date_column_id);
  if (!date_column) return `${mode_label} mode. No Date or Timeline column is picked yet, so the links do not move any date.`;
  const days = column.dependency?.use_working_days ? " Days between items count working days only." : "";
  return `${mode_label} mode, scheduling the "${date_column.title}" column.${days}`;
}

interface ColumnHeaderCellProps {
  scoped_key: string;
  title: string;
  height: number;
  /** Lines the title may wrap onto ("Header height" preset). Defaults to 1, a single truncated line. */
  title_lines?: number;
  /** Undefined for the item-title/sub-title virtual columns — those get the reduced menu (rename + sort + collapse only). */
  column?: ColumnMenuColumn;
  can_delete: boolean;
  sort_dir: "asc" | "desc" | null;
  is_group_by_eligible?: boolean;
  is_menu_open: boolean;
  is_hovered: boolean;
  /** Whether this cell's title is currently the one being inline-edited (click-to-rename). */
  is_editing: boolean;
  /** The in-progress title text while `is_editing` — owned by the caller (see `useBoardTable`'s `column_draft`). */
  draft: string;
  onEnter: () => void;
  onLeave: () => void;
  onOpenMenu: () => void;
  onCloseMenu: () => void;
  /** Click on the title turns it into an editable input. */
  onStartRename: () => void;
  onDraftChange: (value: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onSort: (dir: "asc" | "desc" | null) => void;
  onUpdateSettings?: (patch: ColumnSettingsPatch) => void;
  /** Local-only width preview fired on every pointer move of a resize drag — see `ColumnResizeHandle`. Omitted for the sub-title virtual column, which isn't resizable. */
  onResizePreview?: (width: number) => void;
  /**
   * Current width for the item-title virtual column's own resize handle —
   * that column has no `column` prop (see above), so it can't read its width
   * off one the way a real column does. Omitted for every other header cell.
   */
  resizable_width?: number;
  /** Fired once on the item-title column's resize-drag end, with the final width — the virtual-column analogue of `onUpdateSettings`'s `width` patch. */
  onResizeEnd?: (width: number) => void;
  onEditLabels?: () => void;
  /** Formula columns only: opens the operation/source-columns settings modal. */
  onEditFormula?: () => void;
  /** Mirror columns only: opens the linked-column settings modal. */
  onEditMirror?: () => void;
  /** Connect-board columns only: opens the linked-board settings modal. */
  onEditConnectBoard?: () => void;
  /** Dependency columns only: opens "Set up dependencies between items". */
  onEditDependency?: () => void;
  onRequestFilter?: () => void;
  onRequestGroupBy?: () => void;
  /** See `ColumnMenu`'s `onRequestPermissions`. */
  onRequestPermissions?: () => void;
  /** See `ColumnMenu`'s `automation`. */
  automation?: { count: number; onOpen: () => void };
  /** Shows a lock next to the title, see `ColumnDef.is_restricted`. */
  is_restricted?: boolean;
  onCollapseAll: () => void;
  /** `with_values` is the menu's "Column and cell values", false its "Column only". */
  onDuplicate: (with_values: boolean) => void;
  /** Undefined for the item-title/sub-title virtual columns, which have no real column to copy onto another board. */
  onDuplicateToBoard?: (target_board_id: string) => void;
  onAddColumnRight?: (kind: ColumnKind, label: string, default_width: number) => void;
  onChangeType?: (kind: ColumnKind, default_width: number) => void;
  /** Date columns only: the menu's "Fill empty cells with creation date". */
  onFillEmptyCells?: () => void;
  /** See `ColumnMenu`'s `onHide`. */
  onHide?: () => void;
  onDelete: () => void;
  className?: string;
  /** Whether this cell can be picked up and dragged to reorder columns — omitted for the item-title/sub-title virtual columns, which stay pinned first. */
  is_draggable?: boolean;
  /** `columnMoveKey` of this column, so `ColumnMoveAnimator` slides this header with its cells. Omitted for the virtual title columns, which never move. */
  move_key?: string;
  onColumnDragStart?: () => void;
  /** `drag_side` is the half of this header the pointer is over, see `onColumnDragOver`'s midpoint rule. */
  onColumnDragOver?: (drag_side: ColumnDragSide) => void;
  onColumnDragEnd?: () => void;
  /** Freezes this header cell in place (the Item/Subitem title cell, or a pinned column) while the row scrolls horizontally, see `layoutUtils.mainStickyOffsets`. Omitted for every other header cell. */
  sticky?: { left: number; background: string };
}

export default function ColumnHeaderCell({
  title, height, title_lines = 1, column, can_delete, sort_dir, is_group_by_eligible, is_menu_open, is_hovered, is_editing, draft,
  onEnter, onLeave, onOpenMenu, onCloseMenu, onStartRename, onDraftChange, onCommitRename, onCancelRename,
  onSort, onUpdateSettings, onResizePreview, resizable_width, onResizeEnd, onEditLabels, onEditFormula, onEditMirror, onEditConnectBoard, onEditDependency,
  onRequestFilter, onRequestGroupBy, onRequestPermissions, automation, is_restricted, onCollapseAll, onDuplicate, onDuplicateToBoard, onAddColumnRight, onChangeType, onFillEmptyCells, onHide, onDelete, className,
  is_draggable, move_key, onColumnDragStart, onColumnDragOver, onColumnDragEnd, sticky,
}: ColumnHeaderCellProps) {
  const is_sticky_columns = useStickyColumns();
  const show_sort_badge = is_hovered || is_menu_open || !!sort_dir;
  const title_input_ref = useRef<HTMLInputElement>(null);
  // Picking an emoji blurs the title input (the picker's grid is a portaled
  // element outside it), which would otherwise reach `onBlur` before the
  // pick's own text update lands and commit the rename out from under it.
  const is_emoji_palette_open_ref = useRef(false);
  const [is_description_open, setIsDescriptionOpen] = useState(false);
  const dependency_summary = column?.kind === "dependency" ? describeDependencySetup(column) : undefined;
  return (
    <div
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      data-column-move={move_key}
      draggable={is_draggable && !is_editing}
      onDragStart={is_draggable ? (e) => { setColumnDragImage(e, title); onColumnDragStart?.(); } : undefined}
      onDragOver={is_draggable ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; onColumnDragOver?.(columnDragSide(e)); } : undefined}
      onDrop={is_draggable ? (e) => e.preventDefault() : undefined}
      onDragEnd={is_draggable ? onColumnDragEnd : undefined}
      className={`relative flex items-center justify-center gap-[3px] border-r border-boardtree-grid ${className || ""}`}
      style={{
        height,
        ...(sticky ? { ...stickyCellStyle(is_sticky_columns, sticky.left), zIndex: 16, background: sticky.background } : {}),
      }}
    >
      {is_draggable && (
        <span
          title="Drag to reorder column"
          className="flex w-3 flex-none cursor-grab items-center justify-center text-boardtree-text-faint"
          style={{ opacity: is_hovered || is_menu_open ? 1 : 0 }}
        >
          <svg viewBox="0 0 6 14" width="6" height="12"><circle cx="1.5" cy="3" r="1.1" fill="currentColor" /><circle cx="4.5" cy="3" r="1.1" fill="currentColor" /><circle cx="1.5" cy="7" r="1.1" fill="currentColor" /><circle cx="4.5" cy="7" r="1.1" fill="currentColor" /><circle cx="1.5" cy="11" r="1.1" fill="currentColor" /><circle cx="4.5" cy="11" r="1.1" fill="currentColor" /></svg>
        </span>
      )}
      {show_sort_badge && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onSort(sort_dir ? null : "asc"); }}
          className="absolute -top-2.5 left-1/2 z-[90] flex h-[19px] w-[19px] -translate-x-1/2 items-center justify-center rounded-full bg-boardtree-accent text-white shadow-[0_2px_6px_rgba(30,34,55,0.30)] hover:bg-boardtree-accent-hover"
        >
          {!sort_dir && <svg viewBox="0 0 14 14" width="11" height="11"><path d="M7 2 L10.2 5.6 H3.8 Z" fill="currentColor" /><path d="M7 12 L10.2 8.4 H3.8 Z" fill="currentColor" /></svg>}
          {sort_dir === "asc" && <svg viewBox="0 0 14 14" width="11" height="11"><path d="M7 2.6 L11.2 8 H2.8 Z" fill="currentColor" /></svg>}
          {sort_dir === "desc" && <svg viewBox="0 0 14 14" width="11" height="11"><path d="M7 11.4 L11.2 6 H2.8 Z" fill="currentColor" /></svg>}
        </button>
      )}
      {is_editing ? (
        <span className="relative flex min-w-0 flex-1 items-center">
          <input
            ref={title_input_ref}
            autoFocus
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={() => { if (!is_emoji_palette_open_ref.current) onCommitRename(); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") onCancelRename();
            }}
            className="min-w-0 flex-1 rounded-[5px] border border-boardtree-accent bg-boardtree-surface py-0.5 pl-1.5 pr-6 text-board-cell text-boardtree-text outline-none"
          />
          <EmojiInsertButton
            input_ref={title_input_ref}
            value={draft}
            onChange={onDraftChange}
            onOpenChange={(is_open) => { is_emoji_palette_open_ref.current = is_open; }}
            size={12}
            className="absolute right-1 top-1/2 -translate-y-1/2"
          />
        </span>
      ) : (
        <button
          type="button"
          onClick={onStartRename}
          title="Click to rename"
          className={`max-w-full rounded-[4px] px-1.5 py-0.5 text-board-cell text-boardtree-text hover:bg-boardtree-hover ${
            title_lines > 1 ? "overflow-hidden whitespace-normal break-words text-center" : "truncate"
          }`}
          style={title_lines > 1 ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: title_lines } : undefined}
        >
          {title}
        </button>
      )}
      {column && !is_editing && hasColumnInfo(column.linkage, column.description, dependency_summary) && (
        <ColumnInfoButton title={title} linkage={column.linkage} description={column.description} dependency_summary={dependency_summary} />
      )}
      {is_restricted && (
        <span className="flex flex-none text-boardtree-text-faint" title="This column has restricted permissions" aria-label="Restricted column">
          <svg viewBox="0 0 16 16" width="11" height="11"><rect x="3.2" y="7" width="9.6" height="6.8" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M5.4 7 V5.2 a2.6 2.6 0 0 1 5.2 0 V7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        </span>
      )}
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label={`${title} column options`}
        aria-haspopup="menu"
        aria-expanded={is_menu_open}
        className="flex h-5 w-5 flex-none items-center justify-center rounded-[4px] text-boardtree-text-muted hover:bg-boardtree-hover-strong hover:text-boardtree-accent"
        style={{ opacity: is_hovered || is_menu_open ? 1 : 0 }}
      >
        <svg viewBox="0 0 16 16" width="14" height="14"><circle cx="4" cy="8" r="1.3" fill="currentColor" /><circle cx="8" cy="8" r="1.3" fill="currentColor" /><circle cx="12" cy="8" r="1.3" fill="currentColor" /></svg>
      </button>
      {is_menu_open && (
        <ColumnMenu
          title={title}
          column={column}
          can_delete={can_delete}
          sort_dir={sort_dir}
          is_group_by_eligible={!!is_group_by_eligible}
          onStartRename={onStartRename}
          onSort={onSort}
          onUpdateSettings={onUpdateSettings ?? (() => {})}
          onEditLabels={onEditLabels}
          onEditFormula={onEditFormula}
          onEditMirror={onEditMirror}
          onEditConnectBoard={onEditConnectBoard}
          onEditDependency={onEditDependency}
          has_description={Boolean(column?.description)}
          onEditDescription={column && onUpdateSettings ? () => setIsDescriptionOpen(true) : undefined}
          onRequestFilter={onRequestFilter ?? (() => {})}
          onRequestGroupBy={onRequestGroupBy ?? (() => {})}
          onCollapseAll={onCollapseAll}
          onDuplicate={onDuplicate}
          onDuplicateToBoard={onDuplicateToBoard}
          onAddColumnRight={onAddColumnRight ?? (() => {})}
          onChangeType={onChangeType ?? (() => {})}
          onFillEmptyCells={onFillEmptyCells}
          onHide={onHide}
          onDelete={onDelete}
          onClose={onCloseMenu}
          onRequestPermissions={onRequestPermissions}
          automation={automation}
        />
      )}
      {is_description_open && column && onUpdateSettings && (
        <ColumnDescriptionModal
          title={title}
          description={column.description ?? ""}
          onSave={(description) => onUpdateSettings({ description })}
          onClose={() => setIsDescriptionOpen(false)}
        />
      )}
      {((column && onUpdateSettings) || (resizable_width !== undefined && onResizeEnd)) && (
        <ColumnResizeHandle
          width={column ? column.width : resizable_width!}
          onResize={(width) => onResizePreview?.(width)}
          onResizeEnd={(width) => (column ? onUpdateSettings!({ width }) : onResizeEnd!(width))}
        />
      )}
    </div>
  );
}
