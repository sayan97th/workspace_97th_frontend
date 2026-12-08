import { describe, expect, test, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import BoardTable from "@/components/board/table/BoardTable";
import { frozenCellFill } from "@/components/board/table/stickyColumns";
import type { UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup, ColumnDef } from "@/components/board/table/types";
import { ThemeProvider } from "@/context/ThemeContext";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// Client report: after scrolling a table sideways, hovering a row let the cells scrolling under the
// frozen columns (checkbox, Item, comment icon) show through. Frozen cells must stay opaque in every row state.

const columns: ColumnDef[] = [{ id: "notes", title: "Notes", kind: "text", width: 140 }];

const renderTable = () => {
  const config: UseBoardTableConfig = {
    initial_groups: [{ ...makeGroup("g1", [makeItem("a"), makeItem("b")]), base_columns: columns }] as BoardTableGroup[],
  };
  return render(
    <ThemeProvider>
      <BoardTable embedded config={config} />
    </ThemeProvider>,
  );
};

const frozenCellsOf = (node_id: string) =>
  Array.from(document.querySelector(`[data-row-node-id="${node_id}"]`)!.querySelectorAll<HTMLElement>("*")).filter(
    (el) => el.style.position === "sticky" && el.style.zIndex === "15",
  );

vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});

describe("frozen cells", () => {
  test("the fill is drawn over a solid surface color", () => {
    const style = frozenCellFill("var(--color-boardtree-hover)");
    expect(style.backgroundColor).toBe("var(--color-boardtree-surface)");
    expect(style.backgroundImage).toBe("linear-gradient(var(--color-boardtree-hover), var(--color-boardtree-hover))");
  });

  test("a hovered row keeps its frozen cells opaque", () => {
    renderTable();
    const row = document.querySelector<HTMLElement>('[data-row-node-id="a"]')!;
    fireEvent.mouseEnter(row);
    const cells = frozenCellsOf("a");
    expect(cells.length).toBeGreaterThanOrEqual(3);
    for (const cell of cells) {
      expect(cell.style.backgroundColor).toBe("var(--color-boardtree-surface)");
      expect(cell.style.backgroundImage).toContain("var(--color-boardtree-hover)");
    }
  });
});
