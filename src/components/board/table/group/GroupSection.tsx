"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from "react";
import type { BoardTableActions, BoardTableState } from "../useBoardTable";
import type { BoardTableGroup, ColumnAutomationShortcut, RowDropEdge } from "../types";
import { canPreviewRowInGroup, itemGroupKey } from "../rowDragUtils";
import { HEADER_HEIGHT_PX, PHONE_SUB_NAME_COL_WIDTH, ROW_HEIGHT_PX, computeSubNameColWidth, fitNameColWidth, mainMinWidth, subMinWidth } from "../layoutUtils";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { PHONE_QUERY } from "@/lib/breakpoints";
import { applySort } from "../sortUtils";
import { findScrollRoot } from "../scrollRoot";
import ItemRow from "../rows/ItemRow";
import SubitemHeaderRow from "../rows/SubitemHeaderRow";
import SubitemRow from "../rows/SubitemRow";
import AddSubitemRow from "../rows/AddSubitemRow";
import AddItemRow from "../rows/AddItemRow";
import GroupSummaryRow from "../rows/GroupSummaryRow";
import CollapsedGroupSummaryRow from "../rows/CollapsedGroupSummaryRow";
import GroupSkeletonRows from "../rows/GroupSkeletonRows";
import TreeBar from "../rows/TreeBar";
import GroupHeaderBar from "./GroupHeaderBar";
import GroupColumnHeaderRow from "./GroupColumnHeaderRow";
import RowWindowChunk from "./RowWindowChunk";
import { observeRowWindow, watchHiddenBlock } from "../rowWindow";
import { liveRowMatcher } from "../rows/rowMemo";
import type { BoardTableItem } from "../types";
import { COLLAPSED_GROUP_GAP, EXPANDED_GROUP_GAP } from "../constants";

/**
 * Whether a sticky header strip is pinned (its table scrolled up under it)
 * rather than sitting at its natural place at the top of the table.
 * The section's own top, past its gap, is where the header rests when not
 * stuck; the column header row rests one header bar (40px) below that.
 */
function isStuckHeader(header: Element, section: HTMLElement, section_gap: number): boolean {
  const natural_top = section.getBoundingClientRect().top + section_gap;
  const resting_offset = header.hasAttribute("data-group-anchor") ? 0 : 40;
  return header.getBoundingClientRect().top - (natural_top + resting_offset) > 2;
}

/**
 * How many of a loaded table's rows get mounted into the DOM per reveal —
 * see the `visible_count` state below. A table like a "Done" bucket can
 * hold 1,000+ items; mounting every `ItemRow` (each a grid of cells, drag
 * handlers, hover state, ...) the instant its data loads is what actually
 * freezes the page — separate from, and downstream of, `is_items_loaded`'s
 * own network-level lazy loading.
 */
const RENDER_CHUNK_SIZE = 50;

/**
 * Group windowing, like monday.com's virtualized boards: a table far from the visible area keeps
 * only its header bar, and its column header, rows and footer become one empty box of the same
 * height. A board with dozens of groups used to mount every group's column header (hundreds of
 * elements each with many columns) and rows at once, most of them far out of sight.
 * The first few tables render right away, the rest start as boxes until they come near.
 */
const INITIAL_MOUNTED_GROUPS = 4;
/** Add item row plus summary row, for a table whose height was never measured. */
const GROUP_FOOTER_ESTIMATE_PX = 73;
/** The grid line under each row and around the column header. */
const GRID_BORDER_PX = 1;

/** A table body set aside: its measured height, or null while only an estimate is known. */
type FarBody = { height: number | null; row_count: number };

interface GroupSectionProps {
  group: BoardTableGroup;
  group_index: number;
  name_col_width: number;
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
  onRequestColumnSort?: (column_id: string, direction: "asc" | "desc" | null) => void;
  active_sort_column_id?: string | null;
  active_sort_direction?: "asc" | "desc" | null;
  /** True while a group is being dragged (see `SortableGroupList`), the gap above moves to the sortable wrapper's margin. */
  is_reordering?: boolean;
}

export default function GroupSection({
  group,
  group_index,
  name_col_width,
  state,
  actions,
  onRequestColumnFilter,
  onRequestColumnPermissions,
  column_automation,
  onRequestGroupByColumn,
  onHideColumn,
  onRequestColumnSort,
  active_sort_column_id = null,
  active_sort_direction = null,
  is_reordering = false,
}: GroupSectionProps) {
  const is_collapsed = !!state.collapsed_groups[group.key];
  const is_phone = useMediaQuery(PHONE_QUERY);
  const min_width =mainMinWidth(name_col_width, group.base_columns, group.custom_columns);
  // Sorting a big table is the costliest step of a render, so it only runs when the rows or the sort change.
  const sorted_items = useMemo(
    () => applySort(group.items, state.sort, `main:${group.key}`, group.base_columns.concat(group.custom_columns)),
    [group.items, state.sort, group.key, group.base_columns, group.custom_columns]
  );
  const is_items_loaded = group.is_items_loaded !== false;
  const has_more_items = is_items_loaded && !!group.has_more_items;

  // Lazily requests this table's real rows (`actions.requestGroupItems`)
  // the moment it scrolls near the viewport, instead of every table in the
  // tab fetching its items up front — see `GroupSkeletonRows` for what
  // renders in the meantime. A generous `rootMargin` prefetches ahead of
  // the actual scroll position so tables are usually already loaded by the
  // time they're visible. No-ops (and never observes) once loaded, and for
  // every non-lazy caller (the standalone demo, Kanban/Calendar/Gantt's own
  // eager-loaded tabs) whose groups never set `is_items_loaded` at all.
  const section_ref = useRef<HTMLDivElement>(null);
  const has_requested_ref = useRef(false);

  // Group windowing, see `INITIAL_MOUNTED_GROUPS`. `body_ref` measures the body before it is set aside.
  const body_ref = useRef<HTMLDivElement>(null);
  const shown_row_count_ref = useRef(0);
  const [far_body, setFarBody] = useState<FarBody | null>(() =>
    group_index >= INITIAL_MOUNTED_GROUPS && typeof IntersectionObserver !== "undefined" ? { height: null, row_count: 0 } : null
  );
  useEffect(() => {
    const node = section_ref.current;
    if (!node) return;
    return observeRowWindow(
      node,
      () => setFarBody(null),
      () => {
        const body = body_ref.current;
        const height = body ? Math.round(body.getBoundingClientRect().height) : 0;
        if (height <= 0) return;
        setFarBody((current) => current ?? { height, row_count: shown_row_count_ref.current });
      }
    );
  }, []);
  // Safety net while the body is set aside: comes back as soon as the table scrolls near, even if the observer missed it.
  const is_far = far_body !== null;
  useEffect(() => {
    const node = section_ref.current;
    if (!is_far || !node) return;
    return watchHiddenBlock(node, () => setFarBody(null));
  }, [is_far]);
  useEffect(() => {
    // Loaded rows can go stale (a dashboard's search or filter changed what the table shows):
    // a table that turns back to "not loaded" asks again.
    if (is_items_loaded) {
      has_requested_ref.current = false;
      return;
    }
    if (has_requested_ref.current) return;
    const node = section_ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || has_requested_ref.current) return;
        has_requested_ref.current = true;
        actions.requestGroupItems(group.key);
        observer.disconnect();
      },
      { root: findScrollRoot(node), rootMargin: "800px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [is_items_loaded, group.key, actions]);

  // Mounts a loaded table's rows in chunks rather than all at once — the
  // same "reveal more as the viewer scrolls near it" idea as the fetch
  // trigger above, one level deeper (DOM rendering instead of network
  // fetching). `load_more_ref`'s sentinel sits right after the currently
  // mounted rows, so as it scrolls near the viewport this fires again with
  // the next chunk, and the sentinel itself moves further down — repeating
  // until every row is mounted. Rebuilt per `visible_count` change (cheap:
  // just a fresh `IntersectionObserver` on the same or a moved sentinel)
  // rather than reused, so it always reflects the current reveal state
  // instead of risking a stale observer on a since-unmounted sentinel.
  //
  // A big table that is only partly loaded (`has_more_items`) keeps the sentinel after its
  // last loaded row: once every loaded row is mounted, reaching it fetches the next page.
  // `sorted_items.length` is a dependency so the observer re-arms when that page lands.
  const [visible_count, setVisibleCount] = useState(RENDER_CHUNK_SIZE);
  const has_unmounted_rows = visible_count < sorted_items.length;
  const has_more_rows = has_unmounted_rows || has_more_items;
  const load_more_ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!is_items_loaded || !has_more_rows) return;
    const node = load_more_ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        if (has_unmounted_rows) setVisibleCount((count) => count + RENDER_CHUNK_SIZE);
        else actions.requestMoreGroupItems(group.key);
      },
      { root: findScrollRoot(node), rootMargin: "1000px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [is_items_loaded, has_more_rows, has_unmounted_rows, visible_count, sorted_items.length, actions, group.key]);

  // What reads the whole table can't work on its first pages: its folded summary row and a
  // sort on one of its columns ask for every remaining row at once.
  const is_sorted_here = state.sort?.scope_key === `main:${group.key}`;
  useEffect(() => {
    if (has_more_items && (is_collapsed || is_sorted_here)) actions.requestRemainingGroupItems(group.key);
  }, [has_more_items, is_collapsed, is_sorted_here, actions, group.key]);

  // Row drag and drop across tables, see `useBoardTable`'s `onDragOverGroup`.
  // Rows handle their own hover. Here the header strips (`data-row-drop-edge="start"`)
  // and the footer (`"end"`) of an open table take the row to its top or bottom,
  // and anywhere on a collapsed or not yet loaded table marks it as the drop target.
  const drag = state.drag;
  const is_root_drag = !!drag && drag.parent_id === "ROOT";
  const can_preview_row = canPreviewRowInGroup(group, state.collapsed_groups);
  const handleRowDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!is_root_drag) return;
    if (!can_preview_row) {
      actions.onDragOverGroup(group.key, "start");
      return;
    }
    const edge_el = (event.target as Element).closest?.("[data-row-drop-edge]");
    if (!edge_el || !event.currentTarget.contains(edge_el)) return;
    // A header pinned at the top while its rows scroll under it isn't the table's top:
    // passing over it must not throw the row to the start of the list.
    if (edge_el.getAttribute("data-row-drop-edge") === "start" && isStuckHeader(edge_el, event.currentTarget, section_gap)) return;
    actions.onDragOverGroup(group.key, edge_el.getAttribute("data-row-drop-edge") as RowDropEdge);
  };

  // "live": the dragged row already shows inside this table, coming from another one.
  // "deferred": this collapsed/unloaded table is where the row goes on drop.
  const row_drop_target = !is_root_drag
    ? undefined
    : drag.target_group_key === group.key
      ? "deferred"
      : !drag.target_group_key && drag.origin_group_key !== group.key && itemGroupKey(state.groups, drag.node_id) === group.key
        ? "live"
        : undefined;
  const section_gap = group_index === 0 || is_reordering ? 0 : is_collapsed ? COLLAPSED_GROUP_GAP : EXPANDED_GROUP_GAP;

  // One block per item with its open subitems. Rows are grouped in blocks of RENDER_CHUNK_SIZE
  // (`RowWindowChunk`): a block far from the visible area is swapped for a spacer of its height.
  const row_height_px = ROW_HEIGHT_PX[state.row_height];
  const isLiveRow = liveRowMatcher(state);

  // A far table stays whole while something in it is in use (a dragged row counts, see `liveRowMatcher`).
  // Rows not loaded yet are counted as they will show once loaded (the first chunk), so the box keeps its size when they arrive.
  const shown_row_count = is_items_loaded ? Math.min(visible_count, sorted_items.length) : Math.min(RENDER_CHUNK_SIZE, Math.max(1, group.item_count ?? 3));
  shown_row_count_ref.current = shown_row_count;
  const is_body_set_aside =
    !!far_body &&
    !is_collapsed &&
    state.editing_group_key !== group.key &&
    state.open_group_menu_key !== group.key &&
    state.editing_column?.group_key !== group.key &&
    !(isLiveRow && group.items.some((item) => isLiveRow(item.id) || item.subs.some((sub) => isLiveRow(sub.id))));
  const far_body_height =
    far_body && far_body.height !== null && far_body.row_count === shown_row_count
      ? far_body.height
      : HEADER_HEIGHT_PX[state.header_height] + GRID_BORDER_PX * 2 + shown_row_count * (row_height_px + GRID_BORDER_PX) + GROUP_FOOTER_ESTIMATE_PX;
  const renderItemBlock = (item: BoardTableItem) => {
    const is_open = !!state.open_map[item.id];
    // `state.sub_column_width` is set once the user drags the Subitem column's
    // own resize handle (or a real board loads with one already persisted) —
    // until then this still auto-sizes per item from its own longest subitem
    // name, exactly as before (see `BoardTable`'s `name_col_width` for the
    // Item column's identical fallback).
    const sub_name_col_width = fitNameColWidth(
      state.sub_column_width ?? computeSubNameColWidth(item.subs.map((s) => s.name)),
      is_phone,
      PHONE_SUB_NAME_COL_WIDTH
    );
    const sub_min_width = subMinWidth(min_width, sub_name_col_width, group.sub_base_columns, group.sub_custom_columns);
    const sorted_subs = applySort(item.subs, state.sort, `sub:${item.id}`, group.sub_base_columns.concat(group.sub_custom_columns));
    // Like monday.com, the arrow opens the subitems table even with no subitems yet, so the
    // "Add subitem" row is right there. Read only boards have nothing to add, so an empty one stays shut.
    const has_subs = item.subs.length > 0;
    const is_subitems_shown = is_open && (has_subs || !state.read_only);

    return (
      // One block per item with its open subitems, so they slide together (see `RowMoveAnimator`).
      <div key={item.id} data-row-flip-key={item.id}>
        <ItemRow item={item} group={group} name_col_width={name_col_width} min_width={min_width} state={state} actions={actions} />

        {is_subitems_shown && (
          <div className="subitems-section" data-empty={!has_subs || undefined}>
            <SubitemHeaderRow
              item={item}
              group={group}
              name_col_width={sub_name_col_width}
              min_width={sub_min_width}
              state={state}
              actions={actions}
              onRequestColumnFilter={onRequestColumnFilter}
              onRequestColumnPermissions={onRequestColumnPermissions}
              column_automation={column_automation}
              onRequestGroupByColumn={onRequestGroupByColumn}
              onHideColumn={onHideColumn}
            />
            {sorted_subs.map((sub) => (
              <SubitemRow key={sub.id} sub={sub} item={item} group={group} name_col_width={sub_name_col_width} min_width={sub_min_width} state={state} actions={actions} />
            ))}
            {!state.read_only && (
              <AddSubitemRow min_width={sub_min_width} color={group.color} tint={group.tint} is_first={!has_subs} onAdd={() => actions.addSubitem(item.id)} />
            )}
            <div className="flex items-stretch" style={{ minWidth: sub_min_width, height: 16 }}>
              <TreeBar variant="gap" color={group.color} tint={group.tint} />
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    // `paddingTop`, not `marginTop`. A sticky child (`GroupHeaderBar`) can only stay pinned
    // to `top: 0` while some part of ITS OWN containing block (this very div) is still on
    // screen. Margin sits outside that box, so a margin-based gap between groups is a dead
    // zone no sticky header can occupy, the previous group's header un-sticks the instant its
    // box scrolls past, but the next group's box (and its `top: 0` claim) hasn't arrived yet,
    // and the raw page background flashes through for the width of that gap. Padding is part
    // of the box itself, so the same spacing here keeps the handoff between one group's
    // sticky header and the next completely contiguous while looking identical at rest.
    <div
      ref={section_ref}
      className="board-group-section"
      data-row-drop-target={row_drop_target}
      data-row-drop-label={row_drop_target === "deferred" ? `Drop to move to ${group.title}` : undefined}
      style={{ paddingTop: section_gap, "--row-drop-gap": `${section_gap}px`, "--row-group-color": group.color } as CSSProperties}
      onDragOver={handleRowDragOver}
    >
      {is_collapsed ? (
        <CollapsedGroupSummaryRow group={group} name_col_width={name_col_width} min_width={min_width} state={state} actions={actions} />
      ) : (
        <GroupHeaderBar group={group} min_width={min_width} state={state} actions={actions} />
      )}

      {!is_collapsed && is_body_set_aside && (
        <div className="board-group-section__far-body" aria-hidden="true" style={{ height: far_body_height, minWidth: min_width }} />
      )}

      {!is_collapsed && !is_body_set_aside && (
        <div ref={body_ref}>
          <GroupColumnHeaderRow
            group={group}
            name_col_width={name_col_width}
            min_width={min_width}
            state={state}
            actions={actions}
            onRequestColumnFilter={onRequestColumnFilter}
            onRequestColumnPermissions={onRequestColumnPermissions}
            column_automation={column_automation}
            onRequestGroupByColumn={onRequestGroupByColumn}
            onHideColumn={onHideColumn}
            onRequestColumnSort={onRequestColumnSort}
            active_sort_column_id={active_sort_column_id}
            active_sort_direction={active_sort_direction}
          />

          {!is_items_loaded ? (
            <div data-row-flip-key={`skeleton:${group.key}`}>
            <GroupSkeletonRows
              name_col_width={name_col_width}
              min_width={min_width}
              base_columns={group.base_columns}
              custom_columns={group.custom_columns}
              color={group.color}
              row_height={state.row_height}
              item_count={group.item_count}
              pinned_column_count={state.pinned_column_count}
            />
            </div>
          ) : (
            <>
              {chunkRanges(Math.min(visible_count, sorted_items.length)).map(([start, end], chunk_index) => {
                const chunk_items = sorted_items.slice(start, end);
                return (
                  <RowWindowChunk
                    key={chunk_index}
                    row_count={chunk_items.length}
                    row_height_px={row_height_px}
                    is_pinned={!!isLiveRow && chunk_items.some((item) => isLiveRow(item.id) || item.subs.some((sub) => isLiveRow(sub.id)))}
                    renderRows={() => chunk_items.map(renderItemBlock)}
                  />
                );
              })}

              {has_more_rows && (
                <div ref={load_more_ref}>
                  <GroupSkeletonRows
                    name_col_width={name_col_width}
                    min_width={min_width}
                    base_columns={group.base_columns}
                    custom_columns={group.custom_columns}
                    color={group.color}
                    row_height={state.row_height}
                    item_count={2}
                    pinned_column_count={state.pinned_column_count}
                  />
                </div>
              )}

              {/* The footer takes a dragged row to the bottom of this table, unless some rows aren't mounted yet (it would land out of sight).
               *  A partly loaded table has no footer yet: its summary would count only the loaded rows,
               *  and the viewer reaches it only after scrolling through, which loads every page. */}
              {!has_more_items && (
                <div data-row-flip-key={`tail:${group.key}`} data-row-drop-edge={has_more_rows ? undefined : "end"}>
                  {!state.read_only && state.can_create_items && (
                    <AddItemRow min_width={min_width} color={group.color} onAdd={() => actions.addItem(group.key)} />
                  )}

                  <GroupSummaryRow group={group} name_col_width={name_col_width} min_width={min_width} state={state} />
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** [start, end) index pairs splitting the first `count` rows into blocks of RENDER_CHUNK_SIZE. */
function chunkRanges(count: number): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (let start = 0; start < count; start += RENDER_CHUNK_SIZE) ranges.push([start, Math.min(count, start + RENDER_CHUNK_SIZE)]);
  return ranges;
}
