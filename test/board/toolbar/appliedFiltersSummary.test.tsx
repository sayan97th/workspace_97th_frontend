import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import BoardToolbar from "@/components/board/BoardToolbar";
import { useBoardToolbar } from "@/components/board/toolbar/useBoardToolbar";
import type { BoardToolbarApi, BoardToolbarConfig } from "@/components/board/toolbar/types";

/*
 * The client asked to drop the applied filters strip under the toolbar
 * ("Designer is Me", "Showing 317 of 505 items", "Clear filters", "Hide
 * details"): the Filter button already shows filters are on. These tests pin
 * that the strip stays gone while filters keep working and stay reachable
 * from the Filter button and its panel.
 */

type Row = { id: string; name: string; owner_id: string; status: "done" | "working" };

const ROWS: Row[] = [
  { id: "r1", name: "Launch plan", owner_id: "p1", status: "done" },
  { id: "r2", name: "Budget", owner_id: "p2", status: "working" },
  { id: "r3", name: "Hiring", owner_id: "p1", status: "working" },
];

const config: BoardToolbarConfig<Row> = {
  columns: [{ id: "name", label: "Item", width: 280, hideable: false }],
  default_groups: [{ id: "g1", name: "Q1", accent_color: "#000", rows: ROWS }],
  getRowId: (row) => row.id,
  getColumnText: (row) => row.name,
  persons: [
    { id: "p1", name: "Ana", initials: "AN", avatar_seed: 1 },
    { id: "p2", name: "Ben", initials: "BE", avatar_seed: 2 },
  ],
  getPersonIds: (row) => [row.owner_id],
  current_person_id: null,
  sort_options: [],
  group_by_options: [{ id: "default", label: "Default tables" }],
  filter_fields: [
    {
      id: "status",
      label: "Status",
      kind: "option",
      options: [
        { id: "done", label: "Done" },
        { id: "working", label: "Working on it" },
      ],
      getText: (row) => row.status,
      getOptionIds: (row) => [row.status],
    },
  ],
};

/** Picks "Done" in the Status quick filter, which leaves one of the three rows. */
const pickDoneStatus = (toolbar: BoardToolbarApi<Row>) => act(() => toolbar.toggleQuickFilterOption("status", "done"));

const renderToolbar = () => {
  const state = { toolbar: null as BoardToolbarApi<Row> | null };
  const Harness = () => {
    const toolbar = useBoardToolbar(config);
    state.toolbar = toolbar;
    return <BoardToolbar toolbar={toolbar} />;
  };
  render(<Harness />);
  return state;
};

const expectNoSummaryStrip = () => {
  expect(screen.queryByRole("list", { name: "Applied filters" })).not.toBeInTheDocument();
  expect(screen.queryByText(/^Showing \d+ of \d+/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^(Hide|Show) details$/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/settings? applied/)).not.toBeInTheDocument();
};

describe("applied filters summary", () => {
  test("nothing is shown under the toolbar while no filter is on", () => {
    renderToolbar();
    expectNoSummaryStrip();
  });

  test("a person filter narrows the rows without adding chips under the toolbar", () => {
    const state = renderToolbar();

    act(() => state.toolbar!.togglePersonId("p1"));

    expect(state.toolbar!.visible_row_count).toBe(2);
    expect(state.toolbar!.total_row_count).toBe(3);
    expect(screen.queryByText("Person is Ana")).not.toBeInTheDocument();
    expectNoSummaryStrip();
  });

  test("a search narrows the rows without a Search chip under the toolbar", () => {
    const state = renderToolbar();

    act(() => state.toolbar!.setSearchQuery("budget"));

    expect(state.toolbar!.visible_row_count).toBe(1);
    expectNoSummaryStrip();
  });

  test("the Filter button marks active filters with its count", () => {
    const state = renderToolbar();
    const filter_button = screen.getByRole("button", { name: /^Filter/ });
    expect(filter_button.querySelector(".board-toolbar__count")).toBeNull();

    pickDoneStatus(state.toolbar!);

    expect(state.toolbar!.active_filter_count).toBe(1);
    expect(state.toolbar!.visible_row_count).toBe(1);
    expect(screen.getByRole("button", { name: /^Filter/ }).querySelector(".board-toolbar__count")?.textContent).toBe(`/ ${state.toolbar!.active_filter_count}`);
    expectNoSummaryStrip();
  });

  test("the Filter panel still shows the count and clears every filter", () => {
    const state = renderToolbar();
    pickDoneStatus(state.toolbar!);
    const narrowed_count = state.toolbar!.visible_row_count;

    fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
    const panel = screen.getByRole("dialog", { name: "Quick filters" });
    expect(within(panel).getByText(`Showing ${narrowed_count} of 3 items`)).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "Clear all" }));

    expect(state.toolbar!.active_filter_count).toBe(0);
    expect(state.toolbar!.visible_row_count).toBe(3);
  });

  test("hovering the Filter button lists the active filters, so they can be reviewed without the strip", () => {
    vi.useFakeTimers();
    try {
      const state = renderToolbar();
      pickDoneStatus(state.toolbar!);

      const filter_button = screen.getByRole("button", { name: /^Filter/ });
      fireEvent.mouseEnter(filter_button.closest("span.flex:not(.board-toolbar__filter)")!);
      act(() => vi.advanceTimersByTime(400));

      const summary = screen.getAllByRole("tooltip").find((tooltip) => tooltip.textContent?.includes("Showing"))!;
      expect(summary).toHaveTextContent("Showing 1 of 3 items");
      expect(within(summary).getAllByRole("listitem")).toHaveLength(1);
      expect(within(summary).getByRole("listitem")).toHaveTextContent(/Status/);
    } finally {
      vi.useRealTimers();
    }
  });
});
