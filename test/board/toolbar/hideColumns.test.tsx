import React from "react";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import HideColumnsControl from "@/components/board/toolbar/HideColumnsControl";
import { useBoardToolbar } from "@/components/board/toolbar/useBoardToolbar";
import type { BoardToolbarApi, BoardToolbarConfig, BoardToolbarViewActions } from "@/components/board/toolbar/types";
import { deriveBoardRows, type BoardDerivationState } from "@/components/board/toolbar/deriveBoardRows";
import { buildQuickFilterFacets } from "@/components/board/toolbar/filterEngine";
import type { BoardColumn } from "@/components/board/types";

type Row = { id: string; name: string };

const ITEM_COLUMNS: BoardColumn[] = [
  { id: "name", label: "Item", width: 280, hideable: false },
  { id: "1", label: "Person", width: 140 },
  { id: "2", label: "Timeline", width: 140 },
  { id: "3", label: "Status", width: 140 },
];

const SUBITEM_COLUMNS: BoardColumn[] = [
  { id: "11", label: "Owner", width: 140 },
  { id: "12", label: "Due date", width: 140 },
];

const buildConfig = (subitem_columns: BoardColumn[] = SUBITEM_COLUMNS): BoardToolbarConfig<Row> => ({
  columns: ITEM_COLUMNS,
  default_groups: [{ id: "g1", name: "Q1", accent_color: "#000", rows: [] }],
  getRowId: (row) => row.id,
  getColumnText: (row) => row.name,
  persons: [],
  getPersonIds: () => [],
  current_person_id: null,
  sort_options: [],
  group_by_options: [{ id: "default", label: "Default tables" }],
  filter_fields: [],
  subitem_columns,
});

type HarnessProps = {
  config: BoardToolbarConfig<Row>;
  onToolbar?: (toolbar: BoardToolbarApi<Row>) => void;
  view_actions?: BoardToolbarViewActions;
};

const Harness: React.FC<HarnessProps> = ({ config, onToolbar, view_actions }) => {
  const toolbar = useBoardToolbar(config);
  onToolbar?.(toolbar);
  return <HideColumnsControl toolbar={toolbar} view_actions={view_actions} />;
};

const openPanel = (config = buildConfig(), view_actions?: BoardToolbarViewActions) => {
  const state = { hidden: [] as string[], toolbar: null as BoardToolbarApi<Row> | null };
  render(
    <Harness
      config={config}
      view_actions={view_actions}
      onToolbar={(toolbar) => {
        state.hidden = toolbar.hidden_column_ids;
        state.toolbar = toolbar;
      }}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: /hide/i }));
  return { state, panel: screen.getByRole("dialog", { name: "Display columns" }) };
};

describe("useBoardToolbar hidden columns", () => {
  test("setColumnsHidden hides and shows a set of ids without touching the others", () => {
    const { result } = renderHook(() => useBoardToolbar(buildConfig()));

    act(() => result.current.toggleColumnHidden("1"));
    act(() => result.current.setColumnsHidden(["11", "12"], true));
    expect(result.current.hidden_column_ids).toEqual(["1", "11", "12"]);

    act(() => result.current.setColumnsHidden(["11", "12"], false));
    expect(result.current.hidden_column_ids).toEqual(["1"]);
  });

  test("hideAllColumns covers item and subitem columns but never the Item name", () => {
    const { result } = renderHook(() => useBoardToolbar(buildConfig()));

    act(() => result.current.hideAllColumns());
    expect(result.current.hidden_column_ids).toEqual(["1", "2", "3", "11", "12"]);

    act(() => result.current.showAllColumns());
    expect(result.current.hidden_column_ids).toEqual([]);
  });
});

describe("HideColumnsControl", () => {
  test("lists item and subitem columns in their own sections", () => {
    const { panel } = openPanel();

    const item_section = within(panel).getByRole("group", { name: "Item columns" });
    const subitem_section = within(panel).getByRole("group", { name: "Subitem columns" });
    expect(within(item_section).getByText("Status")).toBeTruthy();
    expect(within(item_section).queryByText("Item")).toBeNull();
    expect(within(subitem_section).getByText("Owner")).toBeTruthy();
    expect(within(panel).getByText("5 selected")).toBeTruthy();
  });

  test("the Subitem columns toggle only hides subitem columns", () => {
    const { state, panel } = openPanel();

    fireEvent.click(within(panel).getByRole("button", { name: /Subitem columns/ }));
    expect(state.hidden).toEqual(["11", "12"]);
    expect(within(panel).getByText("3 selected")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: /Subitem columns/ }));
    expect(state.hidden).toEqual([]);
  });

  test("unchecking a column hides it and the button shows the hidden count", () => {
    const { state, panel } = openPanel();

    fireEvent.click(within(panel).getByRole("button", { name: /Timeline/ }));
    expect(state.hidden).toEqual(["2"]);
    expect(within(panel).getByRole("button", { name: /Timeline/ }).getAttribute("aria-pressed")).toBe("false");
    expect(within(panel).getByText("2/3")).toBeTruthy();
  });

  test("search narrows both sections and hides the All columns row", () => {
    const { panel } = openPanel();

    fireEvent.change(within(panel).getByLabelText("Find columns to show or hide"), { target: { value: "own" } });
    expect(within(panel).queryByText("All columns")).toBeNull();
    expect(within(panel).queryByRole("group", { name: "Item columns" })).toBeNull();
    expect(within(panel).getByText("Owner")).toBeTruthy();
  });

  test("boards without subitem columns show only the Item columns section", () => {
    const { panel } = openPanel(buildConfig([]));

    expect(within(panel).getByRole("group", { name: "Item columns" })).toBeTruthy();
    expect(within(panel).queryByRole("group", { name: "Subitem columns" })).toBeNull();
  });
});

const getCheckbox = (row: HTMLElement) => row.querySelector(".filter-panel__checkbox")?.getAttribute("data-checked");

const buildViewActions = (patch: Partial<BoardToolbarViewActions> = {}): BoardToolbarViewActions => ({
  can_save: true,
  is_dirty: false,
  active_view_label: "Main table",
  saveToActiveView: vi.fn(async () => {}),
  saveAsNewView: vi.fn(async () => {}),
  ...patch,
});

describe("HideColumnsControl master rows", () => {
  test("All columns hides every column, then shows them all again", () => {
    const { state, panel } = openPanel();
    const all_row = () => within(panel).getByRole("button", { name: /All columns/ });

    fireEvent.click(all_row());
    expect(state.hidden).toEqual(["1", "2", "3", "11", "12"]);
    expect(getCheckbox(all_row())).toBe("false");
    expect(within(panel).getByText("0 selected")).toBeTruthy();

    fireEvent.click(all_row());
    expect(state.hidden).toEqual([]);
    expect(getCheckbox(all_row())).toBe("true");
  });

  test("a partly hidden board shows a dash on All columns and on the section, and one click hides the rest", () => {
    const { state, panel } = openPanel();

    fireEvent.click(within(panel).getByRole("button", { name: /Status/ }));
    expect(getCheckbox(within(panel).getByRole("button", { name: /All columns/ }))).toBe("partial");
    expect(getCheckbox(within(panel).getByRole("button", { name: /Item columns/ }))).toBe("partial");
    expect(getCheckbox(within(panel).getByRole("button", { name: /Subitem columns/ }))).toBe("true");

    fireEvent.click(within(panel).getByRole("button", { name: /Item columns/ }));
    expect([...state.hidden].sort()).toEqual(["1", "2", "3"]);
    expect(getCheckbox(within(panel).getByRole("button", { name: /Item columns/ }))).toBe("false");
  });

  test("the Item columns toggle leaves subitem columns as they are", () => {
    const { state, panel } = openPanel();

    fireEvent.click(within(panel).getByRole("button", { name: /Owner/ }));
    fireEvent.click(within(panel).getByRole("button", { name: /Item columns/ }));
    expect(state.hidden).toEqual(["11", "1", "2", "3"]);

    fireEvent.click(within(panel).getByRole("button", { name: /Item columns/ }));
    expect(state.hidden).toEqual(["11"]);
  });

  test("checking a hidden column again shows it", () => {
    const { state, panel } = openPanel();
    const row = () => within(panel).getByRole("button", { name: /Owner/ });

    fireEvent.click(row());
    expect(row().getAttribute("data-column-hidden")).toBe("true");
    fireEvent.click(row());
    expect(state.hidden).toEqual([]);
    expect(row().getAttribute("data-column-hidden")).toBeNull();
  });
});

describe("HideColumnsControl button and states", () => {
  test("the Hide button counts hidden columns and ignores ids of deleted columns", () => {
    const { state, panel } = openPanel();

    act(() => state.toolbar?.toggleColumnHidden("999"));
    expect(screen.getByRole("button", { name: /^Hide/ }).textContent).not.toMatch(/1/);

    fireEvent.click(within(panel).getByRole("button", { name: /Status/ }));
    fireEvent.click(within(panel).getByRole("button", { name: /Owner/ }));
    expect(screen.getByRole("button", { name: /^Hide/ }).textContent).toMatch(/2/);
  });

  test("a board with nothing to hide shows an empty state without a search box", () => {
    const config: BoardToolbarConfig<Row> = { ...buildConfig([]), columns: [ITEM_COLUMNS[0]] };
    const { panel } = openPanel(config);

    expect(within(panel).getByText("No columns to hide yet")).toBeTruthy();
    expect(within(panel).queryByLabelText("Find columns to show or hide")).toBeNull();
  });

  test("a search with no match says so, and clearing it brings the list back", () => {
    const { panel } = openPanel();
    const search = within(panel).getByLabelText("Find columns to show or hide");

    fireEvent.change(search, { target: { value: "budget" } });
    expect(within(panel).getByText(/No columns match/)).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Clear search" }));
    expect(within(panel).getByText("All columns")).toBeTruthy();
    expect(within(panel).getByRole("group", { name: "Subitem columns" })).toBeTruthy();
  });

  test("search ignores letter case", () => {
    const { panel } = openPanel();

    fireEvent.change(within(panel).getByLabelText("Find columns to show or hide"), { target: { value: "STAT" } });
    expect(within(panel).getByRole("button", { name: /Status/ })).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: /Person/ })).toBeNull();
  });

  test("closing the panel forgets the search", () => {
    openPanel();
    fireEvent.change(screen.getByLabelText("Find columns to show or hide"), { target: { value: "own" } });

    fireEvent.click(screen.getByRole("button", { name: /^Hide/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Hide/ }));

    expect((screen.getByLabelText("Find columns to show or hide") as HTMLInputElement).value).toBe("");
  });

  test("Save as new view is only offered once something is hidden", () => {
    const view_actions = buildViewActions();
    const { panel } = openPanel(buildConfig(), view_actions);
    const save_as_new = () => within(panel).getByRole("button", { name: "Save as new view" }) as HTMLButtonElement;

    expect(save_as_new().disabled).toBe(true);
    fireEvent.click(within(panel).getByRole("button", { name: /Timeline/ }));
    expect(save_as_new().disabled).toBe(false);

    fireEvent.click(save_as_new());
    expect(view_actions.saveAsNewView).toHaveBeenCalledTimes(1);
  });

  test("viewers who cannot save views get no save buttons", () => {
    const { panel } = openPanel(buildConfig(), buildViewActions({ can_save: false }));

    expect(within(panel).queryByRole("button", { name: "Save as new view" })).toBeNull();
  });
});

describe("deriveBoardRows visible columns", () => {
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
    quick_filter_facets: buildQuickFilterFacets([], []),
    fields_by_id: new Map(),
    filter_context: { today: "2026-12-07", current_person_id: null },
  };

  test("hidden columns drop out in table order, the Item column always stays", () => {
    const result = deriveBoardRows(buildConfig(), { ...BASE_STATE, hidden_column_ids: ["2", "name", "11"] }, INPUTS);

    expect(result.visible_columns.map((column) => column.id)).toEqual(["name", "1", "3"]);
  });

  test("hiding columns never removes rows", () => {
    const config: BoardToolbarConfig<Row> = {
      ...buildConfig(),
      default_groups: [{ id: "g1", name: "Q1", accent_color: "#000", rows: [{ id: "a", name: "Alpha" }, { id: "b", name: "Bravo" }] }],
    };
    const result = deriveBoardRows(config, { ...BASE_STATE, hidden_column_ids: ["1", "2", "3"] }, INPUTS);

    expect(result.groups[0].rows.map((row) => row.id)).toEqual(["a", "b"]);
  });
});
