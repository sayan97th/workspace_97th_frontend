import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import BoardTable from "@/components/board/table/BoardTable";
import type { UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup, ColumnDef } from "@/components/board/table/types";
import { ThemeProvider } from "@/context/ThemeContext";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// Like monday.com, the blank space of the Item cell opens the item in the drawer, and while the
// drawer is open a click on another row (its name or any cell) moves the drawer to that row.

const columns: ColumnDef[] = [{ id: "notes", title: "Notes", kind: "text", width: 140 }];

const on_open_item = vi.fn();

const renderTable = (active_row_id: string | null) => {
  const config: UseBoardTableConfig = {
    initial_groups: [{ ...makeGroup("g1", [makeItem("a"), makeItem("b")]), base_columns: columns }] as BoardTableGroup[],
    onOpenItem: on_open_item,
  };
  const ui = (row_id: string | null) => (
    <ThemeProvider>
      <BoardTable embedded config={config} active_row_id={row_id} />
    </ThemeProvider>
  );
  const view = render(ui(active_row_id));
  return { ...view, setOpenRow: (row_id: string | null) => view.rerender(ui(row_id)) };
};

const nameCellOf = (node_id: string) => document.querySelector(`[data-item-id="${node_id}"][data-column-id="__name"]`)!.closest(".item-name-cell")!;
const nameLabelOf = (node_id: string) => nameCellOf(node_id).querySelector(".item-name-cell__label")!;
const valueCellOf = (node_id: string) => document.querySelector<HTMLElement>(`[data-item-id="${node_id}"][data-column-id="notes"]`)!;

vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});

beforeEach(() => on_open_item.mockClear());

describe("row clicks and the item drawer", () => {
  test("the blank space of the Item cell opens the item, with or without a drawer", () => {
    renderTable(null);
    fireEvent.click(nameCellOf("b"));
    expect(on_open_item).toHaveBeenCalledWith("b");
  });

  test("the blank space of the open row does not reopen it", () => {
    renderTable("a");
    fireEvent.click(nameCellOf("a"));
    expect(on_open_item).not.toHaveBeenCalled();
  });

  test("with the drawer open, the name of another row moves the drawer instead of renaming", () => {
    renderTable("a");
    fireEvent.click(nameLabelOf("b"));
    expect(on_open_item).toHaveBeenCalledWith("b");
    expect(document.querySelector('textarea[aria-label="Item name"]')).toBeNull();
  });

  test("the name of the open row still renames it", () => {
    renderTable("a");
    fireEvent.click(nameLabelOf("a"));
    expect(on_open_item).not.toHaveBeenCalled();
    expect(document.querySelector('textarea[aria-label="Item name"]')).not.toBeNull();
  });

  test("with the drawer open, a cell of another row moves the drawer and stays active", () => {
    const { setOpenRow } = renderTable("a");
    fireEvent.mouseDown(valueCellOf("b"));
    fireEvent.click(valueCellOf("b"));
    expect(on_open_item).toHaveBeenCalledWith("b");
    setOpenRow("b");
    expect(valueCellOf("b").style.outline).toContain("solid");
  });

  test("without a drawer, a cell click never opens the item", () => {
    renderTable(null);
    fireEvent.click(valueCellOf("b"));
    expect(on_open_item).not.toHaveBeenCalled();
  });

  test("modifier clicks are left to selection", () => {
    renderTable("a");
    fireEvent.click(valueCellOf("b"), { shiftKey: true });
    fireEvent.click(nameCellOf("b"), { metaKey: true });
    expect(on_open_item).not.toHaveBeenCalled();
  });
});
