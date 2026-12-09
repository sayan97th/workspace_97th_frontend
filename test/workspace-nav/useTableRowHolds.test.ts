import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useRef } from "react";
import { ROW_HOLD_CREATED_MS, ROW_HOLD_EDITED_MS, useRowHolds, type RowHoldEntry } from "@/components/board/row-hold/useRowHolds";
import { useTableRowHolds, type TableRowHoldsToolbar } from "@/components/workspace-nav/useTableRowHolds";
import type { BoardRowHoldKind } from "@/components/board/toolbar/types";
import type { BoardColumnDto } from "@/types/board-content";

type Item = { id: number; name: string };

const ITEMS: Item[] = [
  { id: 1, name: "Alpha" },
  { id: 2, name: "Bravo" },
  { id: 3, name: "Charlie" },
];

const OWNER = { id: 11, type: "people", label: "Owner", scope: "item", config: null, can_edit_values: true } as BoardColumnDto;

const toolbarOf = (patch: Partial<TableRowHoldsToolbar<Item>> = {}): TableRowHoldsToolbar<Item> => ({
  selected_person_ids: [],
  person_column_ids: null,
  quick_filter_selections: {},
  advanced_filter_rows: [],
  advanced_filter_groups: [],
  advanced_filter_operator: "and",
  active_filter_count: 0,
  selected_team_ids: [],
  search_query: "",
  sort_rules: [],
  group_by_option_id: "default",
  groups: [
    { id: "10", name: "Group A", accent_color: "#000", rows: [ITEMS[0], ITEMS[1]] },
    { id: "20", name: "Group B", accent_color: "#000", rows: [ITEMS[2]] },
  ],
  held_rows: {},
  ...patch,
});

const SORTED = { sort_rules: [{ id: "s", sort_option_id: "due", direction: "asc" as const, join_operator: "and" as const }] };

/** Mounts both hooks the way `TableBoardView` does: the holds first, the wiring after the toolbar. */
const renderWiring = (initial_toolbar: TableRowHoldsToolbar<Item>, onNewItemHidden = vi.fn(), items: Item[] = ITEMS) =>
  renderHook(
    ({ toolbar }) => {
      const expire_ref = useRef<(row_id: string, entry: RowHoldEntry) => void>(() => {});
      const row_holds = useRowHolds({ onExpire: (row_id, entry) => expire_ref.current(row_id, entry) });
      const wiring = useTableRowHolds({
        row_holds,
        expire_ref,
        toolbar,
        items,
        item_columns: [OWNER],
        current_person_id: "7",
        onNewItemHidden,
      });
      return { row_holds, wiring };
    },
    { initialProps: { toolbar: initial_toolbar } }
  );

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useTableRowHolds", () => {
  test("rows are never held on a plain board", () => {
    const { result } = renderWiring(toolbarOf());
    expect(result.current.wiring.is_view_reshaped).toBe(false);
    act(() => {
      result.current.wiring.holdCreatedRow(9);
      result.current.wiring.holdEditedRows([1]);
    });
    expect(result.current.row_holds.row_holds.size).toBe(0);
  });

  test.each([
    ["a filter", { active_filter_count: 1 }],
    ["the Person filter", { selected_person_ids: ["7"] }],
    ["a team", { selected_team_ids: ["t1"] }],
    ["a search", { search_query: "alpha" }],
    ["a sort", SORTED],
    ["a Group by", { group_by_option_id: "status" }],
  ])("rows are held under %s", (_label, patch) => {
    const { result } = renderWiring(toolbarOf(patch));
    expect(result.current.wiring.is_view_reshaped).toBe(true);
  });

  test("a sort rule without a column, or a blank search, does not count", () => {
    const empty_rule = { sort_rules: [{ id: "s", sort_option_id: null, direction: "asc" as const, join_operator: "and" as const }] };
    expect(renderWiring(toolbarOf({ ...empty_rule, search_query: "   " })).result.current.wiring.is_view_reshaped).toBe(false);
  });

  test("a new item is held without a slot, it stays where it was inserted", () => {
    const { result } = renderWiring(toolbarOf(SORTED));
    act(() => result.current.wiring.holdCreatedRow(9));
    expect(result.current.row_holds.row_holds.get("9")).toEqual({ group_key: null, index: null });
    expect(result.current.row_holds.entries["9"].reason).toBe("created");
  });

  test("an edited item is held in the table and slot it shows in right now", () => {
    const { result } = renderWiring(toolbarOf(SORTED));
    act(() => result.current.wiring.holdEditedRows([2, 3]));
    expect(result.current.row_holds.row_holds.get("2")).toEqual({ group_key: "10", index: 1 });
    expect(result.current.row_holds.row_holds.get("3")).toEqual({ group_key: "20", index: 0 });
  });

  test("subitems and unknown ids are never held", () => {
    const { result } = renderWiring(toolbarOf(SORTED));
    act(() => result.current.wiring.holdEditedRows([42]));
    expect(result.current.row_holds.row_holds.size).toBe(0);
  });

  test("a root item that is not shown right now is held without a slot", () => {
    const { result } = renderWiring(toolbarOf({ ...SORTED, groups: [] }));
    act(() => result.current.wiring.holdEditedRows([1]));
    expect(result.current.row_holds.row_holds.get("1")).toEqual({ group_key: null, index: null });
  });

  test("the handlers read the latest toolbar, a filter turned on after mount is honored", () => {
    const { result, rerender } = renderWiring(toolbarOf());
    const holdCreatedRow = result.current.wiring.holdCreatedRow;
    rerender({ toolbar: toolbarOf({ selected_person_ids: ["7"] }) });
    act(() => holdCreatedRow(9));
    expect(result.current.row_holds.row_holds.has("9")).toBe(true);
  });

  test("filter prefill assigns the viewer under the Person filter, nothing otherwise", () => {
    expect(renderWiring(toolbarOf({ selected_person_ids: ["7"] })).result.current.wiring.getFilterPrefillValues()).toEqual({ "11": ["7"] });
    expect(renderWiring(toolbarOf(SORTED)).result.current.wiring.getFilterPrefillValues()).toBeUndefined();
  });

  test("only rows the filters would hide or the sort would move get a badge", () => {
    const { result, rerender } = renderWiring(toolbarOf(SORTED));
    act(() => result.current.wiring.holdEditedRows([1, 2]));
    rerender({ toolbar: toolbarOf({ ...SORTED, held_rows: { 1: "move" } as Record<string, BoardRowHoldKind> }) });
    const { badges } = result.current.wiring.context;
    expect(Object.keys(badges)).toEqual(["1"]);
    expect(badges["1"].kind).toBe("move");
    expect(badges["1"].entry.reason).toBe("edited");
  });

  test("a badge without a running hold is never shown", () => {
    const { result } = renderWiring(toolbarOf({ ...SORTED, held_rows: { 1: "filter" } }));
    expect(result.current.wiring.context.badges).toEqual({});
  });

  test("the context pauses and resumes the real holds", () => {
    const { result } = renderWiring(toolbarOf(SORTED));
    act(() => result.current.wiring.holdEditedRows([1]));
    act(() => result.current.wiring.context.pauseRow("1"));
    expect(result.current.row_holds.entries["1"].paused_remaining_ms).not.toBeNull();
    act(() => result.current.wiring.context.resumeRow("1"));
    expect(result.current.row_holds.entries["1"].paused_remaining_ms).toBeNull();
  });

  test("a new item the filters still hide when its hold ends is reported once", () => {
    const onNewItemHidden = vi.fn();
    const new_item = { id: 9, name: "New item" };
    const { result, rerender } = renderWiring(toolbarOf({ selected_person_ids: ["7"] }), onNewItemHidden, [...ITEMS, new_item]);
    act(() => result.current.wiring.holdCreatedRow(9));
    rerender({ toolbar: toolbarOf({ selected_person_ids: ["7"], held_rows: { 9: "filter" } }) });
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS + 100));
    expect(onNewItemHidden).toHaveBeenCalledTimes(1);
    expect(onNewItemHidden).toHaveBeenCalledWith(new_item);
  });

  test("a new item that matches by the end of its hold is not reported", () => {
    const onNewItemHidden = vi.fn();
    const { result } = renderWiring(toolbarOf({ selected_person_ids: ["7"] }), onNewItemHidden, [...ITEMS, { id: 9, name: "New item" }]);
    act(() => result.current.wiring.holdCreatedRow(9));
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS + 100));
    expect(onNewItemHidden).not.toHaveBeenCalled();
  });

  test("an edited item leaving the filters is never reported, only new items are", () => {
    const onNewItemHidden = vi.fn();
    const { result, rerender } = renderWiring(toolbarOf({ selected_person_ids: ["7"] }), onNewItemHidden);
    act(() => result.current.wiring.holdEditedRows([1]));
    rerender({ toolbar: toolbarOf({ selected_person_ids: ["7"], held_rows: { 1: "filter" } }) });
    act(() => vi.advanceTimersByTime(ROW_HOLD_EDITED_MS + 100));
    expect(onNewItemHidden).not.toHaveBeenCalled();
  });

  test("a kept new item stays while filtered out and its countdown runs again once it matches", () => {
    const onNewItemHidden = vi.fn();
    const new_item = { id: 9, name: "PCL test" };
    const filtered = toolbarOf({ active_filter_count: 1, held_rows: { 9: "filter" } });
    const { result, rerender } = renderWiring(toolbarOf({ active_filter_count: 1 }), onNewItemHidden, [...ITEMS, new_item]);
    act(() => result.current.wiring.holdCreatedRow(9));
    rerender({ toolbar: filtered });
    act(() => result.current.wiring.context.pinRow("9"));
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS * 4));
    expect(result.current.row_holds.entries["9"].is_pinned).toBe(true);
    expect(onNewItemHidden).not.toHaveBeenCalled();

    // Assigned to the client: it matches, so it is no longer kept and simply runs out.
    rerender({ toolbar: toolbarOf({ active_filter_count: 1 }) });
    expect(result.current.row_holds.entries["9"].is_pinned).toBe(false);
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS + 100));
    expect(result.current.row_holds.row_holds.has("9")).toBe(false);
    expect(onNewItemHidden).not.toHaveBeenCalled();
  });

  test("new items start with the tag a Tags filter names", () => {
    const client = { id: 20, type: "tags", label: "Client", scope: "item", config: null, can_edit_values: true } as BoardColumnDto;
    const toolbar = toolbarOf({ active_filter_count: 1, advanced_filter_rows: [{ id: "r", column_id: "20", condition: "is", value: "", values: ["301"] }] });
    const { result } = renderHook(() => {
      const expire_ref = useRef<(row_id: string, entry: RowHoldEntry) => void>(() => {});
      const row_holds = useRowHolds({ onExpire: (row_id, entry) => expire_ref.current(row_id, entry) });
      return useTableRowHolds({ row_holds, expire_ref, toolbar, items: ITEMS, item_columns: [OWNER, client], current_person_id: "7" });
    });
    expect(result.current.getFilterPrefillValues()).toEqual({ "20": ["301"] });
  });

  test("the table's context exposes Keep and Release", () => {
    const { result } = renderWiring(toolbarOf({ active_filter_count: 1 }));
    expect(result.current.wiring.context.pinRow).toBe(result.current.row_holds.pinRow);
    expect(result.current.wiring.context.unpinRow).toBe(result.current.row_holds.unpinRow);
  });

  test("a kept new item released while still filtered out runs a fresh countdown and is then reported", () => {
    const onNewItemHidden = vi.fn();
    const new_item = { id: 9, name: "PCL test" };
    const filtered = toolbarOf({ active_filter_count: 1, held_rows: { 9: "filter" } });
    const { result, rerender } = renderWiring(toolbarOf({ active_filter_count: 1 }), onNewItemHidden, [...ITEMS, new_item]);
    act(() => result.current.wiring.holdCreatedRow(9));
    rerender({ toolbar: filtered });
    act(() => result.current.wiring.context.pinRow("9"));
    act(() => vi.advanceTimersByTime(60_000));
    act(() => result.current.wiring.context.unpinRow("9"));
    // Still filtered out, so the effect never unpins it again on its own.
    expect(result.current.row_holds.entries["9"].is_pinned).toBe(false);
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS - 100));
    expect(onNewItemHidden).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));
    expect(onNewItemHidden).toHaveBeenCalledWith(new_item);
  });

  test("a kept row the sort would now move is released, it is no longer about to be hidden", () => {
    const { result, rerender } = renderWiring(toolbarOf({ active_filter_count: 1, ...SORTED }));
    act(() => result.current.wiring.holdCreatedRow(1));
    rerender({ toolbar: toolbarOf({ active_filter_count: 1, ...SORTED, held_rows: { 1: "filter" } }) });
    act(() => result.current.wiring.context.pinRow("1"));
    rerender({ toolbar: toolbarOf({ active_filter_count: 1, ...SORTED, held_rows: { 1: "move" } }) });
    expect(result.current.row_holds.entries["1"].is_pinned).toBe(false);
  });

  test("the pill a kept row shows carries its pinned entry", () => {
    const { result, rerender } = renderWiring(toolbarOf({ active_filter_count: 1 }));
    act(() => result.current.wiring.holdCreatedRow(1));
    rerender({ toolbar: toolbarOf({ active_filter_count: 1, held_rows: { 1: "filter" } }) });
    act(() => result.current.wiring.context.pinRow("1"));
    expect(result.current.wiring.context.badges["1"]).toMatchObject({ kind: "filter", entry: { is_pinned: true } });
  });

  test("a legacy Tags filter saved with the client's name prefills through the board's tags", () => {
    const client = { id: 20, type: "tags", label: "Client", scope: "item", config: null, can_edit_values: true } as BoardColumnDto;
    const toolbar = toolbarOf({ active_filter_count: 1, advanced_filter_rows: [{ id: "r", column_id: "20", condition: "is", value: "Princess Cruises", values: [] }] });
    const tags = [{ id: 301, board_id: 1, label: "Princess Cruises", color: "#c4c4c4", position: 0 }];
    const { result } = renderHook(() => {
      const expire_ref = useRef<(row_id: string, entry: RowHoldEntry) => void>(() => {});
      const row_holds = useRowHolds({ onExpire: (row_id, entry) => expire_ref.current(row_id, entry) });
      return useTableRowHolds({ row_holds, expire_ref, toolbar, items: ITEMS, item_columns: [OWNER, client], tags, current_person_id: "7" });
    });
    expect(result.current.getFilterPrefillValues()).toEqual({ "20": ["301"] });
  });

  test("no filter values gives undefined, so the create request sends none", () => {
    const { result } = renderWiring(toolbarOf({ active_filter_count: 1 }));
    expect(result.current.wiring.getFilterPrefillValues()).toBeUndefined();
  });
});
