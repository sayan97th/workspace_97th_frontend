import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import BoardTable from "@/components/board/table/BoardTable";
import type { UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup, ColumnDef } from "@/components/board/table/types";
import { ThemeProvider } from "@/context/ThemeContext";
import { RowHoldProvider, type RowHoldBadgeState, type RowHoldContextValue } from "@/components/board/row-hold/RowHoldContext";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// A row created or edited on a filtered or sorted board waits a moment before it hides or moves, like monday.com.
// The table shows why ("Filtered out", "Moving") and pauses the countdown while the row is being worked on.

const columns: ColumnDef[] = [
  { id: "notes", title: "Notes", kind: "text", width: 140 },
  { id: "hours", title: "Hours", kind: "number", width: 100 },
];

const pause_row = vi.fn();
const resume_row = vi.fn();
const pin_row = vi.fn();
const unpin_row = vi.fn();

const holdOf = (kind: RowHoldBadgeState["kind"], paused_remaining_ms: number | null = null): RowHoldBadgeState => ({
  kind,
  entry: { reason: "created", group_key: null, index: null, duration_ms: 8000, expires_at: Date.now() + 6000, paused_remaining_ms, is_pinned: false },
});

const renderTable = (badges: Record<string, RowHoldBadgeState> | null, active_row_id: string | null = null, on_open_item = vi.fn()) => {
  const config: UseBoardTableConfig = {
    initial_groups: [{ ...makeGroup("g1", [makeItem("a"), makeItem("b")]), base_columns: columns }] as BoardTableGroup[],
    onOpenItem: on_open_item,
  };
  const tableOf = (next_active_row_id: string | null) => (
    <ThemeProvider>
      <BoardTable embedded config={config} active_row_id={next_active_row_id} />
    </ThemeProvider>
  );
  let current_badges = badges;
  let current_active_row_id = active_row_id;
  const ui = (next_badges: Record<string, RowHoldBadgeState> | null) => {
    const table = tableOf(current_active_row_id);
    if (!next_badges) return table;
    const value: RowHoldContextValue = {
      badges: next_badges,
      pauseRow: pause_row,
      resumeRow: resume_row,
      pinRow: pin_row,
      unpinRow: unpin_row,
    };
    return <RowHoldProvider value={value}>{table}</RowHoldProvider>;
  };
  const view = render(ui(badges));
  return {
    ...view,
    setBadges: (next: Record<string, RowHoldBadgeState> | null) => {
      current_badges = next;
      view.rerender(ui(next));
    },
    setActiveRow: (next: string | null) => {
      current_active_row_id = next;
      view.rerender(ui(current_badges));
    },
  };
};

const rowOf = (node_id: string) => document.querySelector<HTMLElement>(`[data-row-node-id="${node_id}"]`)!;
const nameLabelOf = (node_id: string) =>
  document.querySelector(`[data-item-id="${node_id}"][data-column-id="__name"]`)!.closest(".item-name-cell")!.querySelector(".item-name-cell__label")!;

vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});

beforeEach(() => {
  pause_row.mockClear();
  resume_row.mockClear();
  pin_row.mockClear();
  unpin_row.mockClear();
});

describe("row holds in the table", () => {
  test("a row the filters are about to hide shows the Filtered out pill and its timer line", () => {
    renderTable({ a: holdOf("filter") });
    expect(rowOf("a").querySelector(".row-hold-badge__label")?.textContent).toBe("Filtered out");
    expect(rowOf("a").querySelector(".row-hold-timer__line")).not.toBeNull();
    expect(rowOf("a").querySelector(".row-hold-timer__veil")).not.toBeNull();
    expect(rowOf("b").querySelector(".row-hold-badge")).toBeNull();
  });

  test("a row the sort is about to move shows the Moving pill and never fades", () => {
    renderTable({ b: holdOf("move") });
    expect(rowOf("b").querySelector(".row-hold-badge")?.textContent).toBe("Moving");
    expect(rowOf("b").querySelector(".row-hold-timer__veil")).toBeNull();
  });

  test("a board that never holds rows renders no hold markup", () => {
    renderTable(null);
    expect(document.querySelector(".row-hold-badge, .row-hold-timer")).toBeNull();
  });

  test("the pill goes away once the row matches again", () => {
    const { setBadges } = renderTable({ a: holdOf("filter") });
    setBadges({});
    expect(rowOf("a").querySelector(".row-hold-badge")).toBeNull();
  });

  test("hovering a row about to be hidden pauses it, leaving resumes it", () => {
    renderTable({ a: holdOf("filter") });
    fireEvent.mouseEnter(rowOf("a"));
    expect(pause_row).toHaveBeenCalledWith("a");
    fireEvent.mouseLeave(rowOf("a"));
    expect(resume_row).toHaveBeenCalledWith("a");
  });

  test("hovering a row about to move does not pause it", () => {
    renderTable({ a: holdOf("move") });
    fireEvent.mouseEnter(rowOf("a"));
    expect(pause_row).not.toHaveBeenCalled();
  });

  test("renaming a held row pauses it, whatever the reason", () => {
    renderTable({ a: holdOf("move") });
    fireEvent.click(nameLabelOf("a"));
    expect(document.querySelector('textarea[aria-label="Item name"]')).not.toBeNull();
    expect(pause_row).toHaveBeenCalledWith("a");
  });

  test("typing in a cell of a held row pauses it, leaving the field resumes it", () => {
    renderTable({ a: holdOf("move") });
    const input = rowOf("a").querySelector<HTMLInputElement>('input[inputmode="numeric"]')!;
    act(() => input.focus());
    expect(pause_row).toHaveBeenCalledWith("a");
    act(() => input.blur());
    expect(resume_row).toHaveBeenCalledWith("a");
  });

  test("Keep on a row about to be hidden pins it without opening the item", () => {
    renderTable({ a: holdOf("filter") });
    const pin = rowOf("a").querySelector<HTMLButtonElement>(".row-hold-badge__pin")!;
    expect(pin.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(pin);
    expect(pin_row).toHaveBeenCalledWith("a");
    expect(unpin_row).not.toHaveBeenCalled();
  });

  test("a kept row reads Kept, drops its countdown and releases on a second click", () => {
    const kept = holdOf("filter", 6000);
    renderTable({ a: { ...kept, entry: { ...kept.entry, is_pinned: true } } });
    expect(rowOf("a").querySelector(".row-hold-badge__label")?.textContent).toBe("Kept");
    expect(rowOf("a").querySelector(".row-hold-badge")?.hasAttribute("data-paused")).toBe(false);
    expect(rowOf("a").querySelector(".row-hold-timer")?.hasAttribute("data-pinned")).toBe(true);
    // A kept row is already paused, hovering never pauses or resumes it.
    fireEvent.mouseEnter(rowOf("a"));
    fireEvent.mouseLeave(rowOf("a"));
    expect(pause_row).not.toHaveBeenCalled();
    expect(resume_row).not.toHaveBeenCalled();
    fireEvent.click(rowOf("a").querySelector(".row-hold-badge__pin")!);
    expect(unpin_row).toHaveBeenCalledWith("a");
  });

  test("a row about to move has no Keep pin", () => {
    renderTable({ b: holdOf("move") });
    expect(rowOf("b").querySelector(".row-hold-badge__pin")).toBeNull();
  });

  test("a paused hold marks its pill and timer as paused", () => {
    renderTable({ a: holdOf("filter", 4000) });
    expect(rowOf("a").querySelector(".row-hold-badge")?.hasAttribute("data-paused")).toBe(true);
    expect(rowOf("a").querySelector(".row-hold-timer")?.hasAttribute("data-paused")).toBe(true);
  });

  test("a held row open in the item drawer is paused, closing the drawer resumes it", () => {
    const { setActiveRow } = renderTable({ a: holdOf("move") });
    expect(pause_row).not.toHaveBeenCalled();
    setActiveRow("a");
    expect(pause_row).toHaveBeenCalledWith("a");
    setActiveRow(null);
    expect(resume_row).toHaveBeenCalledWith("a");
  });

  test("the drawer open on another row never pauses this one", () => {
    renderTable({ a: holdOf("move") }, "b");
    expect(pause_row).not.toHaveBeenCalledWith("a");
  });

  test("releasing a kept row while the pointer rests on it pauses it again", () => {
    const kept = holdOf("filter", 6000);
    const { setBadges } = renderTable({ a: { ...kept, entry: { ...kept.entry, is_pinned: true } } });
    fireEvent.mouseEnter(rowOf("a"));
    expect(pause_row).not.toHaveBeenCalled();
    // `unpinRow` restarts the countdown, the row then pauses again because it is still hovered.
    setBadges({ a: holdOf("filter") });
    expect(pause_row).toHaveBeenCalledWith("a");
  });

  test("clicking Keep never opens the item drawer, a click on the row still does", () => {
    const on_open_item = vi.fn();
    renderTable({ a: holdOf("filter") }, null, on_open_item);
    const pin = rowOf("a").querySelector<HTMLButtonElement>(".row-hold-badge__pin")!;
    fireEvent.mouseDown(pin);
    fireEvent.click(pin);
    fireEvent.doubleClick(pin);
    expect(on_open_item).not.toHaveBeenCalled();
    expect(pin_row).toHaveBeenCalledTimes(1);

    // The blank space of the same name cell still opens the item.
    fireEvent.click(document.querySelector<HTMLElement>('[data-item-id="a"][data-column-id="__name"]')!);
    expect(on_open_item).toHaveBeenCalledWith("a");
  });

  test("Keep is a labelled, keyboard reachable button", () => {
    renderTable({ a: holdOf("filter") });
    const pin = rowOf("a").querySelector<HTMLButtonElement>(".row-hold-badge__pin")!;
    expect(pin.tagName).toBe("BUTTON");
    expect(pin.getAttribute("type")).toBe("button");
    expect(pin.getAttribute("aria-label")).toBe("Keep visible");
    expect(pin.textContent).toBe("Keep");
  });
});
