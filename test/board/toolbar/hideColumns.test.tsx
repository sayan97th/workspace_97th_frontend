import React from "react";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import HideColumnsControl from "@/components/board/toolbar/HideColumnsControl";
import { useBoardToolbar } from "@/components/board/toolbar/useBoardToolbar";
import type { BoardToolbarConfig } from "@/components/board/toolbar/types";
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

const Harness: React.FC<{ config: BoardToolbarConfig<Row>; onHidden?: (ids: string[]) => void }> = ({ config, onHidden }) => {
  const toolbar = useBoardToolbar(config);
  onHidden?.(toolbar.hidden_column_ids);
  return <HideColumnsControl toolbar={toolbar} />;
};

const openPanel = (config = buildConfig()) => {
  const state = { hidden: [] as string[] };
  render(<Harness config={config} onHidden={(ids) => (state.hidden = ids)} />);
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
