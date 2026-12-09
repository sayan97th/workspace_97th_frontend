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

  test("a kept row never ends, resume does not restart it, unpin starts a full countdown", () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useRowHolds({ onExpire }));
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    act(() => result.current.pinRow("1"));
    expect(result.current.entries["1"].is_pinned).toBe(true);

    act(() => result.current.resumeRow("1"));
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS * 10));
    expect(result.current.row_holds.has("1")).toBe(true);
    expect(onExpire).not.toHaveBeenCalled();

    act(() => result.current.unpinRow("1"));
    expect(result.current.entries["1"].is_pinned).toBe(false);
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS - 100));
    expect(result.current.row_holds.has("1")).toBe(true);
    act(() => vi.advanceTimersByTime(200));
    expect(result.current.row_holds.has("1")).toBe(false);
    expect(onExpire).toHaveBeenCalledTimes(1);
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

describe("deriveBoardRows row holds, edge cases", () => {
  const new_row: Row = { id: "n", name: "New item", owners: [], due: null, status: "working" };

  test("no holds leaves the result exactly as before, with nothing reported", () => {
    const result = derive(ROWS, { selected_person_ids: ["7"], ...SORTED_BY_DUE });
    expect(result.groups[0].rows.map((row) => row.id)).toEqual(["a", "b", "d"]);
    expect(result.held_rows).toEqual({});
  });

  test("a held row counts as visible while it is shown", () => {
    const held = derive([...ROWS, new_row], { selected_person_ids: ["7"] }, { n: NEW_ROW_SLOT });
    expect(held.visible_row_count).toBe(4);
    expect(held.total_row_count).toBe(5);
  });

  test("a hold for a row that is not on the board changes nothing", () => {
    const held = derive(ROWS, { selected_person_ids: ["7"] }, { ghost: NEW_ROW_SLOT });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["a", "b", "d"]);
    expect(held.held_rows).toEqual({});
  });

  test("a row both filtered out and out of its sorted slot is reported as filtered out", () => {
    const filtered_sorted = { selected_person_ids: ["7"], ...SORTED_BY_DUE };
    const held = derive([new_row, ...ROWS], filtered_sorted, { n: NEW_ROW_SLOT });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["n", "a", "b", "d"]);
    expect(held.held_rows).toEqual({ n: "filter" });
  });

  test("two held rows each keep their own slot, and a neighbor shifting never flags the other", () => {
    // "a" moved to the end, "d" kept its place among the others.
    const edited = ROWS.map((row) => (row.id === "a" ? { ...row, due: "2026-12-31" } : row.id === "d" ? { ...row, due: "2026-12-06" } : row));
    const held = derive(edited, SORTED_BY_DUE, { a: { group_key: "g1", index: 0 }, d: { group_key: "g1", index: 3 } });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
    expect(held.held_rows).toEqual({ a: "move" });
  });

  test("a slot from another table is ignored, the row keeps its place in the unsorted list", () => {
    const edited = ROWS.map((row) => (row.id === "a" ? { ...row, due: "2026-12-31" } : row));
    const held = derive(edited, SORTED_BY_DUE, { a: { group_key: "other-group", index: 3 } });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
  });

  test("a slot past the end of the table is clamped to the last place", () => {
    const edited = ROWS.map((row) => (row.id === "a" ? { ...row, due: "2026-12-31" } : row));
    const held = derive(edited, SORTED_BY_DUE, { a: { group_key: "g1", index: 99 } });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["b", "c", "d", "a"]);
    expect(held.held_rows).toEqual({});
  });

  test("descending sorts keep held slots too", () => {
    const desc = { sort_rules: [{ id: "s1", sort_option_id: "due", direction: "desc" as const, join_operator: "and" as const }] };
    const edited = ROWS.map((row) => (row.id === "d" ? { ...row, due: "2026-11-01" } : row));
    expect(derive(edited, desc).groups[0].rows.map((row) => row.id)).toEqual(["c", "b", "a", "d"]);
    const held = derive(edited, desc, { d: { group_key: "g1", index: 0 } });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["d", "c", "b", "a"]);
    expect(held.held_rows).toEqual({ d: "move" });
  });

  test("a Group by bucket that no longer exists falls back to the row's own bucket", () => {
    const grouped = { group_by_option_id: "status" };
    const held = derive(ROWS, grouped, { b: { group_key: "stuck", index: 0 } });
    expect(held.groups.map((group) => group.id).sort()).toEqual(["done", "working"]);
    expect(held.groups.find((group) => group.id === "working")!.rows.map((row) => row.id)).toEqual(["b", "c"]);
    expect(held.held_rows).toEqual({});
  });

  test("a held row filtered out under Group by stays in its bucket and is reported as filtered out", () => {
    const grouped = { group_by_option_id: "status", selected_person_ids: ["7"] };
    const edited = ROWS.map((row) => (row.id === "b" ? { ...row, owners: [] } : row));
    const held = derive(edited, grouped, { b: { group_key: "working", index: 0 } });
    expect(held.groups.find((group) => group.id === "working")!.rows.map((row) => row.id)).toEqual(["b"]);
    expect(held.held_rows).toEqual({ b: "filter" });
  });

  test("a search hides nothing on hold", () => {
    const held = derive([...ROWS, new_row], { search_query: "alpha", search_column_ids: ["name"] }, { n: NEW_ROW_SLOT });
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["a", "n"]);
    expect(held.held_rows).toEqual({ n: "filter" });
  });
});

describe("deriveBoardRows row holds with subitem filters", () => {
  type TreeRow = Row & { subs: TreeRow[] };
  const sub_status: BoardFilterField<TreeRow> = {
    id: "sub_status",
    label: "Subitem status",
    kind: "option",
    scope: "subitem",
    getText: (row) => row.status,
    getOptionIds: (row) => [row.status],
  };
  const tree: TreeRow[] = [
    { ...ROWS[0], subs: [{ ...ROWS[0], id: "a1", status: "done", subs: [] }] },
    { ...ROWS[1], subs: [{ ...ROWS[1], id: "b1", status: "stuck", subs: [] }, { ...ROWS[1], id: "b2", status: "working", subs: [] }] },
  ];
  const fields = [...(FIELDS as unknown as BoardFilterField<TreeRow>[]), sub_status];
  const config = (holds?: Record<string, BoardRowHold>): BoardToolbarConfig<TreeRow> => ({
    ...(buildConfig([]) as unknown as BoardToolbarConfig<TreeRow>),
    default_groups: [{ id: "g1", name: "Group", accent_color: "#000", rows: tree }],
    filter_fields: fields,
    getSubRows: (row) => row.subs,
    row_holds: holds ? new Map(Object.entries(holds)) : undefined,
  });
  const inputs = {
    quick_filter_facets: buildQuickFilterFacets(fields, []),
    fields_by_id: new Map(fields.map((field) => [field.id, field])),
    filter_context: INPUTS.filter_context,
  };
  const state = { ...BASE_STATE, include_subitems: true, quick_filter_selections: { sub_status: ["done"] } };

  test("a held parent with no matching subitem stays, with all of its subitems", () => {
    expect(deriveBoardRows(config(), state, inputs).groups[0].rows.map((row) => row.id)).toEqual(["a"]);

    const held = deriveBoardRows(config({ b: { group_key: "g1", index: 1 } }), state, inputs);
    expect(held.groups[0].rows.map((row) => row.id)).toEqual(["a", "b"]);
    expect(held.visible_subitem_ids).toEqual({ a: ["a1"] });
    expect(held.held_rows).toEqual({ b: "filter" });
  });
});

describe("useRowHolds, more cases", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test("releasing a row ends its hold right away without reporting it as expired", () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useRowHolds({ onExpire }));
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    act(() => result.current.releaseRow("1"));
    expect(result.current.row_holds.size).toBe(0);
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS * 2));
    expect(onExpire).not.toHaveBeenCalled();
  });

  test("holds expire one by one, each on its own time", () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useRowHolds({ onExpire }));
    act(() => {
      result.current.holdRow("created", "created", NEW_ROW_SLOT);
      result.current.holdRow("edited", "edited", { group_key: "g1", index: 0 });
    });
    act(() => vi.advanceTimersByTime(ROW_HOLD_EDITED_MS + 50));
    expect([...result.current.row_holds.keys()]).toEqual(["created"]);
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(onExpire).toHaveBeenLastCalledWith("edited", expect.objectContaining({ reason: "edited" }));
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS));
    expect(result.current.row_holds.size).toBe(0);
    expect(onExpire).toHaveBeenLastCalledWith("created", expect.objectContaining({ reason: "created" }));
  });

  test("an edit on a new row never shortens its creation hold", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    act(() => vi.advanceTimersByTime(1000));
    act(() => result.current.holdRow("1", "edited", { group_key: "g1", index: 2 }));
    act(() => vi.advanceTimersByTime(ROW_HOLD_EDITED_MS + 500));
    expect(result.current.row_holds.get("1")).toEqual(NEW_ROW_SLOT);
    expect(result.current.entries["1"].reason).toBe("created");
  });

  test("an edit while paused keeps the row paused, with at least the edit's time left", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "edited", NEW_ROW_SLOT));
    act(() => vi.advanceTimersByTime(1500));
    act(() => result.current.pauseRow("1"));
    act(() => result.current.holdRow("1", "edited", NEW_ROW_SLOT));
    expect(result.current.entries["1"].paused_remaining_ms).toBe(ROW_HOLD_EDITED_MS);
    act(() => vi.advanceTimersByTime(ROW_HOLD_EDITED_MS * 3));
    expect(result.current.row_holds.has("1")).toBe(true);
  });

  test("pause and resume on a row without a hold change nothing", () => {
    const { result } = renderHook(() => useRowHolds());
    const before = result.current.entries;
    act(() => {
      result.current.pauseRow("missing");
      result.current.resumeRow("missing");
    });
    expect(result.current.entries).toBe(before);
  });

  test("resuming keeps the time left when it is more than the minimum", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    act(() => result.current.pauseRow("1"));
    act(() => result.current.resumeRow("1"));
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS - 200));
    expect(result.current.row_holds.has("1")).toBe(true);
    act(() => vi.advanceTimersByTime(400));
    expect(result.current.row_holds.has("1")).toBe(false);
  });
});

describe("buildFilterPrefillValues, more cases", () => {
  const column = (id: number, type: BoardColumnDto["type"], extra: Partial<BoardColumnDto> = {}): BoardColumnDto =>
    ({ id, type, label: `Column ${id}`, scope: "item", config: null, can_edit_values: true, ...extra }) as BoardColumnDto;
  const COLUMNS = [column(11, "people"), column(12, "status"), column(15, "creation_log"), column(16, "label"), column(17, "text"), column(18, "people")];
  const STATE: FilterPrefillState = {
    selected_person_ids: [],
    person_column_ids: null,
    quick_filter_selections: {},
    advanced_filter_rows: [],
    advanced_filter_groups: [],
    advanced_filter_operator: "and",
  };
  const rule = (column_id: string, values: string[], condition: "is" | "equals" | "is_not" | "contains" = "is") => ({
    id: `${column_id}-${condition}`,
    column_id,
    condition,
    value: "",
    values,
  });

  test("no active filter fills nothing", () => {
    expect(buildFilterPrefillValues(STATE, COLUMNS, "7")).toEqual({});
  });

  test("a board without People columns ignores the Person filter", () => {
    expect(buildFilterPrefillValues({ ...STATE, selected_person_ids: ["7"] }, [column(12, "status")], "7")).toEqual({});
  });

  test("the Person filter reading only Creation log fills the first People column instead", () => {
    expect(buildFilterPrefillValues({ ...STATE, selected_person_ids: ["7"], person_column_ids: ["15"] }, COLUMNS, "7")).toEqual({ "11": ["7"] });
  });

  test("the Person filter never fills a People column for a signed out viewer picking me", () => {
    const state = { ...STATE, advanced_filter_rows: [rule("11", ["__me__"])] };
    expect(buildFilterPrefillValues(state, COLUMNS, null)).toEqual({});
  });

  test("the Person filter wins over a Quick filter pick on the same column", () => {
    const state = { ...STATE, selected_person_ids: ["7"], quick_filter_selections: { "11": ["9"] } };
    expect(buildFilterPrefillValues(state, COLUMNS, "7")).toEqual({ "11": ["7"] });
  });

  test("a Quick filter pick wins over an Advanced rule on the same column", () => {
    const state = { ...STATE, quick_filter_selections: { "12": ["working"] }, advanced_filter_rows: [rule("12", ["done"])] };
    expect(buildFilterPrefillValues(state, COLUMNS, "7")).toEqual({ "12": "working" });
  });

  test("Label columns take a single pick like Status", () => {
    expect(buildFilterPrefillValues({ ...STATE, quick_filter_selections: { "16": ["urgent"] } }, COLUMNS, "7")).toEqual({ "16": "urgent" });
  });

  test("conditions other than Is, text columns and facets that are not columns fill nothing", () => {
    const state = {
      ...STATE,
      quick_filter_selections: { __group__: ["1"], "17": ["has_value"] },
      advanced_filter_rows: [rule("12", ["done"], "is_not"), rule("11", ["7"], "contains")],
    };
    expect(buildFilterPrefillValues(state, COLUMNS, "7")).toEqual({});
  });

  test("the legacy equals condition counts as Is", () => {
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("12", ["done"], "equals")] }, COLUMNS, "7")).toEqual({ "12": "done" });
  });

  test("rules inside an And group fill, rules inside an Or group with several rules do not", () => {
    const and_group = { id: "g1", join_operator: "and" as const, rules: [rule("12", ["done"]), rule("18", ["9"])] };
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_groups: [and_group] }, COLUMNS, "7")).toEqual({ "12": "done", "18": ["9"] });

    const or_group = { ...and_group, join_operator: "or" as const };
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_groups: [or_group] }, COLUMNS, "7")).toEqual({});

    const single_or_group = { ...or_group, rules: [rule("12", ["done"])] };
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_groups: [single_or_group] }, COLUMNS, "7")).toEqual({ "12": "done" });
  });

  test("a single top level rule fills even when the join is Or", () => {
    expect(
      buildFilterPrefillValues({ ...STATE, advanced_filter_operator: "or", advanced_filter_rows: [rule("12", ["done"])] }, COLUMNS, "7")
    ).toEqual({ "12": "done" });
  });

  test("a rule saved before typed conditions (free text, no ids) fills only when the text names an option", () => {
    const legacy = { id: "r", column_id: "12", condition: "is" as const, value: "Done", values: [] };
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [legacy] }, COLUMNS, "7")).toEqual({});

    const status_with_options = column(12, "status", { config: { options: [{ id: "done", label: "Done", color: "#00c875" }] } });
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [legacy] }, [status_with_options], "7")).toEqual({ "12": "done" });
  });
});

describe("buildFilterPrefillValues, client filter views", () => {
  const column = (id: number, type: BoardColumnDto["type"], extra: Partial<BoardColumnDto> = {}): BoardColumnDto =>
    ({ id, type, label: `Column ${id}`, scope: "item", config: null, can_edit_values: true, ...extra }) as BoardColumnDto;
  const COLUMNS = [
    column(20, "tags"),
    column(21, "text"),
    column(22, "number"),
    column(23, "checkbox"),
    column(24, "date"),
    column(25, "location"),
    column(26, "tags", { can_edit_values: false }),
  ];
  const TAGS = [
    { id: 301, board_id: 1, label: "Princess Cruises", color: "#c4c4c4", position: 0 },
    { id: 302, board_id: 1, label: "Autumn", color: "#579bfc", position: 1 },
  ];
  const STATE: FilterPrefillState = {
    selected_person_ids: [],
    person_column_ids: null,
    quick_filter_selections: {},
    advanced_filter_rows: [],
    advanced_filter_groups: [],
    advanced_filter_operator: "and",
  };
  const rule = (column_id: string, patch: { condition?: "is" | "equals" | "is_checked" | "contains"; value?: string; values?: string[] }) => ({
    id: `r-${column_id}`,
    column_id,
    condition: patch.condition ?? "is",
    value: patch.value ?? "",
    values: patch.values ?? [],
  });

  test("\"Client is Princess Cruises\" on a Tags column tags the new item", () => {
    const state = { ...STATE, advanced_filter_rows: [rule("20", { values: ["301"] })] };
    expect(buildFilterPrefillValues(state, COLUMNS, "7", TAGS)).toEqual({ "20": ["301"] });
  });

  test("a single Tags Quick pick tags the new item, several picks do not", () => {
    expect(buildFilterPrefillValues({ ...STATE, quick_filter_selections: { "20": ["301"] } }, COLUMNS, "7", TAGS)).toEqual({ "20": ["301"] });
    expect(buildFilterPrefillValues({ ...STATE, quick_filter_selections: { "20": ["301", "302"] } }, COLUMNS, "7", TAGS)).toEqual({});
  });

  test("a legacy Tags rule with the tag's name resolves to its id, ignoring case", () => {
    const state = { ...STATE, advanced_filter_rows: [rule("20", { value: " princess cruises " })] };
    expect(buildFilterPrefillValues(state, COLUMNS, "7", TAGS)).toEqual({ "20": ["301"] });
    expect(buildFilterPrefillValues(state, COLUMNS, "7", [])).toEqual({});
  });

  test("text Is, number equals, checked and an exact date fill their columns", () => {
    const state = {
      ...STATE,
      advanced_filter_rows: [
        rule("21", { value: "Princess Cruises" }),
        rule("22", { condition: "equals", value: "3" }),
        rule("23", { condition: "is_checked" }),
        rule("24", { value: "2026-12-09" }),
      ],
    };
    expect(buildFilterPrefillValues(state, COLUMNS, "7", TAGS)).toEqual({ "21": "Princess Cruises", "22": 3, "23": true, "24": "2026-12-09" });
  });

  test("relative dates, Contains, structured columns and locked columns fill nothing", () => {
    const state = {
      ...STATE,
      advanced_filter_rows: [
        rule("21", { condition: "contains", value: "Princess" }),
        rule("22", { condition: "equals", value: "abc" }),
        rule("24", { value: "this_week" }),
        rule("25", { value: "Miami" }),
        rule("26", { values: ["301"] }),
      ],
    };
    expect(buildFilterPrefillValues(state, COLUMNS, "7", TAGS)).toEqual({});
  });

  test("Quick picks fill checkbox, number and exact date columns", () => {
    const state = { ...STATE, quick_filter_selections: { "23": ["checked"], "22": ["5"], "24": ["2026-12-01"] } };
    expect(buildFilterPrefillValues(state, COLUMNS, "7", TAGS)).toEqual({ "23": true, "22": 5, "24": "2026-12-01" });
    expect(buildFilterPrefillValues({ ...STATE, quick_filter_selections: { "23": ["unchecked"] } }, COLUMNS, "7", TAGS)).toEqual({});
  });
});

describe("useRowHolds, Keep pin", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test("a new row gets 15 seconds, an edited one 2 seconds", () => {
    expect(ROW_HOLD_CREATED_MS).toBe(15000);
    expect(ROW_HOLD_EDITED_MS).toBe(2000);
  });

  test("a new hold starts unpinned and running", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    expect(result.current.entries["1"]).toMatchObject({ is_pinned: false, paused_remaining_ms: null, duration_ms: ROW_HOLD_CREATED_MS });
  });

  test("pin and unpin on a row without a hold change nothing", () => {
    const { result } = renderHook(() => useRowHolds());
    const before = result.current.entries;
    act(() => {
      result.current.pinRow("missing");
      result.current.unpinRow("missing");
    });
    expect(result.current.entries).toBe(before);
  });

  test("pinning twice, or unpinning a running row, keeps the same state", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    const running = result.current.entries;
    act(() => result.current.unpinRow("1"));
    expect(result.current.entries).toBe(running);

    act(() => result.current.pinRow("1"));
    const pinned = result.current.entries;
    act(() => result.current.pinRow("1"));
    expect(result.current.entries).toBe(pinned);
  });

  test("a pinned row keeps the time it had left frozen", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    act(() => vi.advanceTimersByTime(5000));
    act(() => result.current.pinRow("1"));
    expect(result.current.entries["1"].paused_remaining_ms).toBe(ROW_HOLD_CREATED_MS - 5000);
  });

  test("pausing a pinned row does nothing, and resuming never starts its countdown", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    act(() => result.current.pinRow("1"));
    const pinned = result.current.entries;
    act(() => result.current.pauseRow("1"));
    act(() => result.current.resumeRow("1"));
    expect(result.current.entries).toBe(pinned);
  });

  test("another edit on a pinned row keeps it pinned and paused", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    act(() => result.current.pinRow("1"));
    act(() => result.current.holdRow("1", "edited", { group_key: "g2", index: 4 }));
    expect(result.current.entries["1"]).toMatchObject({ is_pinned: true, reason: "created" });
    expect(result.current.entries["1"].paused_remaining_ms).not.toBeNull();
    act(() => vi.advanceTimersByTime(ROW_HOLD_CREATED_MS * 3));
    expect(result.current.row_holds.has("1")).toBe(true);
  });

  test("releasing a pinned row removes it at once", () => {
    const onExpire = vi.fn();
    const { result } = renderHook(() => useRowHolds({ onExpire }));
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    act(() => result.current.pinRow("1"));
    act(() => result.current.releaseRow("1"));
    expect(result.current.row_holds.has("1")).toBe(false);
    expect(onExpire).not.toHaveBeenCalled();
  });

  test("unpinning an edited row restarts it with the edited length", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "edited", NEW_ROW_SLOT));
    act(() => result.current.pinRow("1"));
    act(() => result.current.unpinRow("1"));
    expect(result.current.entries["1"].duration_ms).toBe(ROW_HOLD_EDITED_MS);
    act(() => vi.advanceTimersByTime(ROW_HOLD_EDITED_MS + 100));
    expect(result.current.row_holds.has("1")).toBe(false);
  });

  test("a pinned row never blocks the others from running out", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => {
      result.current.holdRow("1", "created", NEW_ROW_SLOT);
      result.current.holdRow("2", "edited", NEW_ROW_SLOT);
    });
    act(() => result.current.pinRow("1"));
    act(() => vi.advanceTimersByTime(ROW_HOLD_EDITED_MS + 100));
    expect(result.current.row_holds.has("2")).toBe(false);
    expect(result.current.row_holds.has("1")).toBe(true);
  });

  test("pinning never rebuilds the slots, so the board's rows are not derived again", () => {
    const { result } = renderHook(() => useRowHolds());
    act(() => result.current.holdRow("1", "created", NEW_ROW_SLOT));
    const slots = result.current.row_holds;
    act(() => result.current.pinRow("1"));
    expect(result.current.row_holds).toBe(slots);
  });
});

describe("buildFilterPrefillValues, edge cases", () => {
  const column = (id: number, type: BoardColumnDto["type"], extra: Partial<BoardColumnDto> = {}): BoardColumnDto =>
    ({ id, type, label: `Column ${id}`, scope: "item", config: null, can_edit_values: true, ...extra }) as BoardColumnDto;
  const COLUMNS = [
    column(11, "people"),
    column(20, "tags"),
    column(21, "text"),
    column(22, "rating"),
    column(24, "date"),
    column(27, "dropdown", { config: { options: [{ id: "web", label: "Web", color: "#579bfc" }] } }),
    column(28, "long_text"),
    column(29, "email"),
    column(30, "timeline"),
  ];
  const STATE: FilterPrefillState = {
    selected_person_ids: [],
    person_column_ids: null,
    quick_filter_selections: {},
    advanced_filter_rows: [],
    advanced_filter_groups: [],
    advanced_filter_operator: "and",
  };
  const rule = (column_id: string, patch: { value?: string; values?: string[]; is_disabled?: boolean; condition?: "is" | "equals" } = {}) => ({
    id: `r-${column_id}`,
    column_id,
    condition: patch.condition ?? ("is" as const),
    value: patch.value ?? "",
    values: patch.values ?? [],
    is_disabled: patch.is_disabled,
  });

  afterEach(() => vi.useRealTimers());

  test("the Person filter and a Tags rule fill together, like an assigned client view", () => {
    const state = { ...STATE, selected_person_ids: ["7"], advanced_filter_rows: [rule("20", { values: ["301"] })] };
    expect(buildFilterPrefillValues(state, COLUMNS, "7")).toEqual({ "11": ["7"], "20": ["301"] });
  });

  test("a paused rule fills nothing", () => {
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("20", { values: ["301"], is_disabled: true })] }, COLUMNS, "7")).toEqual({});
  });

  test("a blank Is text, a blank Tags pick and a duplicated Tags id", () => {
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("21", { value: "   " })] }, COLUMNS, "7")).toEqual({});
    expect(buildFilterPrefillValues({ ...STATE, quick_filter_selections: { "20": ["__blank__"] } }, COLUMNS, "7")).toEqual({});
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("20", { values: ["301", "301"] })] }, COLUMNS, "7")).toEqual({ "20": ["301"] });
  });

  test("text is written trimmed, to long text and email columns too", () => {
    const state = {
      ...STATE,
      advanced_filter_rows: [rule("21", { value: "  Princess Cruises " }), rule("28", { value: "Notes" }), rule("29", { value: "a@b.co" })],
    };
    expect(buildFilterPrefillValues(state, COLUMNS, "7")).toEqual({ "21": "Princess Cruises", "28": "Notes", "29": "a@b.co" });
  });

  test("Rating takes a number, the legacy equals counts as Is", () => {
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("22", { value: "4", condition: "equals" })] }, COLUMNS, "7")).toEqual({ "22": 4 });
  });

  test("a date rule set to today fills today's date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 10, 0));
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("24", { value: "today" })] }, COLUMNS, "7")).toEqual({ "24": "2026-12-09" });
  });

  test("Timeline columns are never filled, a date range can't come from one day", () => {
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("30", { value: "2026-12-09" })] }, COLUMNS, "7")).toEqual({});
  });

  test("a legacy Dropdown rule resolves its label to a list with the option id", () => {
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("27", { value: "web" })] }, COLUMNS, "7")).toEqual({ "27": ["web"] });
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("27", { value: "Design" })] }, COLUMNS, "7")).toEqual({});
  });

  test("two And rules on the same column keep the first value", () => {
    const state = { ...STATE, advanced_filter_rows: [rule("21", { value: "First" }), { ...rule("21", { value: "Second" }), id: "r2" }] };
    expect(buildFilterPrefillValues(state, COLUMNS, "7")).toEqual({ "21": "First" });
  });

  test("Or joined rules on several columns fill nothing", () => {
    const state = {
      ...STATE,
      advanced_filter_operator: "or" as const,
      advanced_filter_rows: [rule("20", { values: ["301"] }), rule("21", { value: "Princess Cruises" })],
    };
    expect(buildFilterPrefillValues(state, COLUMNS, "7")).toEqual({});
  });

  test("a rule on a column that no longer exists fills nothing", () => {
    expect(buildFilterPrefillValues({ ...STATE, advanced_filter_rows: [rule("999", { value: "x" })] }, COLUMNS, "7")).toEqual({});
  });
});
