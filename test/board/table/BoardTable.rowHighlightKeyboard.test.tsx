import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import BoardTable from "@/components/board/table/BoardTable";
import type { UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup, ColumnDef } from "@/components/board/table/types";
import { ThemeProvider } from "@/context/ThemeContext";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// Like monday.com, the whole row is highlighted while the item drawer is open, and the arrow keys
// move that highlight up and down the list. The drawer keeps its item, its row keeps a light marker.

const columns: ColumnDef[] = [
  { id: "notes", title: "Notes", kind: "text", width: 140 },
  { id: "extra", title: "Extra", kind: "text", width: 140 },
];

const TABLE_CONFIG: UseBoardTableConfig = {
  initial_groups: [{ ...makeGroup("g1", [makeItem("a"), makeItem("b"), makeItem("c")]), base_columns: columns }] as BoardTableGroup[],
};

const renderTable = (active_row_id: string | null) => {
  const ui = (row_id: string | null) => (
    <ThemeProvider>
      <BoardTable embedded config={TABLE_CONFIG} active_row_id={row_id} />
    </ThemeProvider>
  );
  const view = render(ui(active_row_id));
  return { ...view, setOpenRow: (row_id: string | null) => view.rerender(ui(row_id)) };
};

/** The item id of the row that holds `selector`, read from one of its cells. */
const rowIdOf = (selector: string): string | null => {
  let node = document.querySelector(selector)?.parentElement ?? null;
  while (node && !node.querySelector("[data-item-id]")) node = node.parentElement;
  return node?.querySelector<HTMLElement>("[data-item-id]")?.dataset.itemId ?? null;
};

const press = (key: string) => {
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
};

vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});

describe("row highlight with the item drawer open", () => {
  test("starts on the drawer's row", () => {
    renderTable("a");
    expect(rowIdOf(".board-row-active-frame")).toBe("a");
    expect(document.querySelector(".board-row-open-marker")).toBeNull();
  });

  test("arrow keys move the whole row highlight, the drawer row keeps a marker", () => {
    renderTable("a");
    press("ArrowDown");
    expect(rowIdOf(".board-row-active-frame")).toBe("b");
    expect(rowIdOf(".board-row-open-marker")).toBe("a");
    // The marker lives in the frozen checkbox cell, never as a loose layer over the row.
    expect(document.querySelector(".board-row-open-marker")?.parentElement?.style.zIndex).toBe("15");

    press("ArrowDown");
    expect(rowIdOf(".board-row-active-frame")).toBe("c");

    press("ArrowUp");
    press("ArrowUp");
    expect(rowIdOf(".board-row-active-frame")).toBe("a");
    expect(document.querySelector(".board-row-open-marker")).toBeNull();
  });

  test("a clicked cell moves the highlight to its row", () => {
    renderTable("a");
    fireEvent.mouseDown(document.querySelector('[data-item-id="c"][data-column-id="extra"]')!);
    expect(rowIdOf(".board-row-active-frame")).toBe("c");
    expect(rowIdOf(".board-row-open-marker")).toBe("a");
  });

  test("opening another item brings the highlight back to it", () => {
    const { setOpenRow } = renderTable("a");
    press("ArrowDown");
    press("ArrowDown");
    setOpenRow("b");
    expect(rowIdOf(".board-row-active-frame")).toBe("b");
    expect(document.querySelector(".board-row-open-marker")).toBeNull();
  });

  test("no drawer, no row highlight", () => {
    renderTable(null);
    fireEvent.mouseDown(document.querySelector('[data-item-id="b"][data-column-id="notes"]')!);
    expect(document.querySelector(".board-row-active-frame")).toBeNull();
  });
});
