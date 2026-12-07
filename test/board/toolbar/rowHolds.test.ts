import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { deriveBoardRows, type BoardDerivationState } from "@/components/board/toolbar/deriveBoardRows";
import type { BoardFilterField, BoardRowHold, BoardToolbarConfig } from "@/components/board/toolbar/types";
import { buildQuickFilterFacets } from "@/components/board/toolbar/filterEngine";
import { ROW_HOLD_CREATED_MS, ROW_HOLD_EDITED_MS, ROW_HOLD_RESUME_MIN_MS, useRowHolds } from "@/components/board/row-hold/useRowHolds";
import { buildFilterPrefillValues, type FilterPrefillState } from "@/components/workspace-nav/filterPrefillValues";
import type { BoardColumnDto } from "@/types/board-content";

type Row = { id: string; name: string; owners: string[]; due: string | null; status: string };

const ROWS: Row[] = [
  { id: "a", name: "Alpha", owners: ["7"], due: "2026-12-01", status: "done" },
  { id: "b", name: "Bravo", owners: ["7"], due: "2026-12-03", status: "working" },
  { id: "c", name: "Charlie", owners: ["8"], due: "2026-12-05", status: "working" },
  { id: "d", name: "Delta", owners: ["7"], due: "2026-12-07", status: "done" },
];

const FIELDS: BoardFilterField<Row>[] = [
  { id: "status", label: "Status", kind: "option", getText: (row) => row.status, getOptionIds: (row) => [row.status] },
];

const buildConfig = (rows: Row[], row_holds?: Map<string, BoardRowHold>): BoardToolbarConfig<Row> => ({
  columns: [],
  default_groups: [{ id: "g1", name: "Group", accent_color: "#000", rows }],
  getRowId: (row) => row.id,
  getColumnText: (row) => row.name,
  persons: [],
  getPersonIds: (row) => row.owners,
  current_person_id: "7",
  sort_options: [{ id: "due", label: "Due", getValue: (row) => row.due }],
  group_by_options: [
    { id: "default", label: "Default tables" },
    { id: "status", label: "Status", getGroupKey: (row) => row.status, getGroupLabel: (key) => key },
  ],
  filter_fields: FIELDS,
  row_holds,
});

const BASE_STATE: BoardDerivationState = {
  search_query: "",
  search_column_ids: [],
  selected_person_ids: [],
  quick_filter_selections: {},
  quick_filter_exclusions: {},
  include_subitems: false,
  person_column_ids: null,
  selected_team_ids: [],
  search_include_subitems: false,
  search_include_updates: false,
  advanced_filter_rows: [],
  advanced_filter_groups: [],
  advanced_filter_operator: "and",
  sort_rules: [],
  hidden_column_ids: [],
  group_by_option_id: "default",
  group_order_direction: "asc",
  show_empty_groups: false,
  conditional_color_rules: [],
};

const INPUTS = {
  quick_filter_facets: buildQuickFilterFacets(FIELDS, []),
  fields_by_id: new Map(FIELDS.map((field) => [field.id, field])),
  filter_context: { today: "2026-12-07", current_person_id: "7" },
};

const derive = (rows: Row[], patch: Partial<BoardDerivationState>, holds?: Record<string, BoardRowHold>) =>
  deriveBoardRows(buildConfig(rows, holds ? new Map(Object.entries(holds)) : undefined), { ...BASE_STATE, ...patch }, INPUTS);

const NEW_ROW_SLOT: BoardRowHold = { group_key: null, index: null };

const SORTED_BY_DUE: Partial<BoardDerivationState> = {
  sort_rules: [{ id: "s1", sort_option_id: "due", direction: "asc", join_operator: "and" }],
};

describe("deriveBoardRows row holds", () => {
  const new_row: Row = { id: "n", name: "New item", owners: [], due: null, status: "working" };

  test("a held new row stays visible on a Person filtered board and is reported as filtered out", () => {
    const filtered = { selected_person_ids: ["7"] };
    expect(derive([...ROWS, new_row], filtered).groups[0].rows.map((row) => row.id)).toEqual(["a", "b", "d"]);

    const held = derive([...ROWS, new_row], filtered, { n: NEW_ROW_SLOT });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["a", "b", "d", "n"]);
    expect(held.held_rows).toEqual({ n: "filter" });
  });

  test("a held row that matches the filters is not reported", () => {
    const assigned = { ...new_row, owners: ["7"] };
    const held = derive([...ROWS, assigned], { selected_person_ids: ["7"] }, { n: NEW_ROW_SLOT });
    expect(held.groups[0].rows.map((row) => row.id)).toContain("n");
    expect(held.held_rows).toEqual({});
  });

  test("an edited row keeps its sorted slot while held, and is reported as moving", () => {
        // "a" moved from the first date to the last one.
    const edited = ROWS.map((row) => (row.id === "a" ? { ...row, due: "2026-12-31" } : row));
    expect(derive(edited, SORTED_BY_DUE).groups[0].rows.map((row) => row.id)).toEqual(["b", "c", "d", "a"]);

    const held = derive(edited, SORTED_BY_DUE, { a: { group_key: "g1", index: 0 } });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
    expect(held.held_rows).toEqual({ a: "move" });
  });

  test("a held row whose sorted slot did not change is not reported", () => {
        const edited = ROWS.map((row) => (row.id === "b" ? { ...row, due: "2026-12-04" } : row));
    const held = derive(edited, SORTED_BY_DUE, { b: { group_key: "g1", index: 1 } });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
    expect(held.held_rows).toEqual({});
  });

  test("a new row keeps the slot it was inserted at under a sort", () => {
        // Inserted at the top, an empty date would sort it last.
    const held = derive([new_row, ...ROWS], SORTED_BY_DUE, { n: NEW_ROW_SLOT });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["n", "a", "b", "c", "d"]);
    expect(held.held_rows).toEqual({ n: "move" });
  });

  test("a held row stays in its Group by bucket", () => {
    const grouped = { group_by_option_id: "status" };
    const edited = ROWS.map((row) => (row.id === "b" ? { ...row, status: "done" } : row));
    const held = derive(edited, grouped, { b: { group_key: "working", index: 0 } });
    const working = held.groups.find((group) => group.id === "working")!;
    expect(working.rows.map((row) => row.id)).toEqual(["b", "c"]);
    expect(held.held_rows).toEqual({ b: "move" });
  });
});

describe("useRowHolds", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test("a hold ends after its time and reports how it started", () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useRowHolds({ onExpire }));
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    expect(result.current.row_holds.has("1")).toBe(true);

    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS - 100));
    expect(result.current.row_holds.has("1")).toBe(true);
    act(() => vi.advanceTimersByTime(200));
    expect(result.current.row_holds.has("1")).toBe(false);
    expect(onExpire).toHaveBeenCalledWith("1", expect.objectContaining({ reason: "created" }));
  });

  test("another edit restarts the countdown but keeps the first slot", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "edited", { group_key: "g1", index: 3 }));
    act(() => vi.advanceTimersByTime(ROW_HOLD_EDITED_MS - 500));
    act(() => result.current.holdRow("1", "edited", { group_key: "g1", index: 0 }));
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.row_holds.get("1")).toEqual({ group_key: "g1", index: 3 });
  });

  test("a paused hold never ends, and resumes with time to spare", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "edited", NEW_ROW_SLOT));
    const slots_before = result.current.row_holds;
    act(() => result.current.pauseRow("1"));
    // Pausing never rebuilds the slots, so the board's rows are not derived again.
    expect(result.current.row_holds).toBe(slots_before);
    act(() => vi.advanceTimersByTime(ROW_HOLD_EDITED_MS * 5));
    expect(result.current.row_holds.has("1")).toBe(true);

    act(() => result.current.resumeRow("1"));
    act(() => vi.advanceTimersByTime(ROW_HOLD_RESUME_MIN_MS - 100));
    expect(result.current.row_holds.has("1")).toBe(true);
    act(() => vi.advanceTimersByTime(ROW_HOLD_EDITED_MS));
    expect(result.current.row_holds.has("1")).toBe(false);
  });
});

describe("buildFilterPrefillValues", () => {
  const column = (id: number, type: BoardColumnDto["type"], extra: Partial<BoardColumnDto> = {}): BoardColumnDto =>
    ({ id, type, label: `Column ${id}`, scope: "item", config: null, can_edit_values: true, ...extra }) as BoardColumnDto;

  const COLUMNS = [
    column(10, "people", { config: { auto_assign_creator: true } }),
    column(11, "people"),
    column(12, "status"),
    column(13, "dropdown"),
    column(14, "people", { can_edit_values: false }),
  ];

  const STATE: FilterPrefillState = {
    selected_person_ids: [],
    person_column_ids: null,
    quick_filter_selections: {},
    advanced_filter_rows: [],
    advanced_filter_groups: [],
    advanced_filter_operator: "and",
  };

  test("the Person filter assigns the viewer to the first People column that doesn't start with the creator", () => {
    expect(buildFilterPrefillValues({ ...STATE, selected_person_ids: ["9", "7"] }, COLUMNS, "7")).toEqual({ "11": ["7"] });
  });

  test("the Person filter fills the People columns it reads, when picked", () => {
    expect(buildFilterPrefillValues({ ...STATE, selected_person_ids: ["9"], person_column_ids: ["10", "14"] }, COLUMNS, "7")).toEqual({ "10": ["9"] });
  });

  test("several people without the viewer assign nobody", () => {
    expect(buildFilterPrefillValues({ ...STATE, selected_person_ids: ["8", "9"] }, COLUMNS, "7")).toEqual({});
  });

  test("single Quick filter picks fill Status and Dropdown, blanks and several picks are skipped", () => {
    const state = { ...STATE, quick_filter_selections: { "12": ["working"], "13": ["a", "b"], "11": ["__blank__"] } };
    expect(buildFilterPrefillValues(state, COLUMNS, "7")).toEqual({ "12": "working" });
    expect(buildFilterPrefillValues({ ...STATE, quick_filter_selections: { "13": ["a"] } }, COLUMNS, "7")).toEqual({ "13": ["a"] });
  });

  test("Advanced \"Is me\" rules fill People, Or joined rules fill nothing", () => {
    const me_rule = { id: "r1", column_id: "11", condition: "is" as const, value: "", values: ["__me__"] };
    const status_rule = { id: "r2", column_id: "12", condition: "is" as const, value: "", values: ["done"] };
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [me_rule, status_rule] }, COLUMNS, "7")).toEqual({
      "11": ["7"],
      "12": "done",
    });
    expect(
      buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [me_rule, status_rule], advanced_filter_operator: "or" }, COLUMNS, "7")
    ).toEqual({});
  });

  test("paused rules and columns the viewer may not edit are skipped", () => {
    const paused = { id: "r1", column_id: "12", condition: "is" as const, value: "", values: ["done"], is_disabled: true };
    const locked = { id: "r2", column_id: "14", condition: "is" as const, value: "", values: ["7"] };
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [paused, locked] }, COLUMNS, "7")).toEqual({});
  });
});
