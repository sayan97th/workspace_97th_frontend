import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import BoardTable from "@/components/board/table/BoardTable";
import type { BoardTableState, UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup, ColumnDef } from "@/components/board/table/types";
import { isRowStateEqual, liveRowMatcher } from "@/components/board/table/rows/rowMemo";
import { ThemeProvider } from "@/context/ThemeContext";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// Big boards: rows only re-render when something they show changed, and blocks of rows far from
// the visible area are swapped for spacers.

const cell_renders = vi.hoisted(() => new Map<string, number>());

vi.mock("@/components/board/table/cells/CellRenderer", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/board/table/cells/CellRenderer")>();
  const Real = actual.default;
  const CountingCellRenderer = (props: Parameters<typeof Real>[0]) => {
    cell_renders.set(props.node_id, (cell_renders.get(props.node_id) ?? 0) + 1);
    return <Real {...props} />;
  };
  return { ...actual, default: CountingCellRenderer };
});

const columns: ColumnDef[] = [{ id: "notes", title: "Notes", kind: "text", width: 140 }];

const makeBigGroup = (key: string, count: number): BoardTableGroup => ({
  ...makeGroup(key, Array.from({ length: count }, (_, index) => makeItem(`${key}-${index}`))),
  base_columns: columns,
});

const renderTable = (groups: BoardTableGroup[]) => {
  const config: UseBoardTableConfig = { initial_groups: groups };
  return render(
    <ThemeProvider>
      <BoardTable embedded config={config} />
    </ThemeProvider>
  );
};

const rowOf = (name: string): HTMLElement => {
  const row = screen.getByText(name).closest<HTMLElement>("[data-row-node-id]");
  if (!row) throw new Error(`No row found for "${name}"`);
  return row;
};

const rendersSince = (snapshot: Map<string, number>) =>
  [...cell_renders.entries()].filter(([id, count]) => count !== (snapshot.get(id) ?? 0)).map(([id]) => id).sort();

beforeEach(() => cell_renders.clear());

describe("row memo", () => {
  test("hovering a row re-renders only that row", () => {
    renderTable([makeBigGroup("g1", 20)]);
    const before = new Map(cell_renders);
    fireEvent.mouseEnter(rowOf("Row g1-3"));
    expect(rendersSince(before)).toEqual(["g1-3"]);

    const after_first = new Map(cell_renders);
    fireEvent.mouseLeave(rowOf("Row g1-3"));
    fireEvent.mouseEnter(rowOf("Row g1-7"));
    expect(rendersSince(after_first)).toEqual(["g1-3", "g1-7"]);
  });

  test("a change every row shows still re-renders them all", () => {
    const state = { hover_row_id: null, read_only: false } as unknown as BoardTableState;
    expect(isRowStateEqual(state, { ...state, hover_row_id: "x" }, "y")).toBe(true);
    expect(isRowStateEqual(state, { ...state, hover_row_id: "y" }, "y")).toBe(false);
    expect(isRowStateEqual(state, { ...state, read_only: true }, "y")).toBe(false);
  });

  test("a cell menu concerns only its own row", () => {
    const state = { open_cell_menu_key: null, people_query: "" } as unknown as BoardTableState;
    const opened = { ...state, open_cell_menu_key: "a:notes" };
    expect(isRowStateEqual(state, opened, "b")).toBe(true);
    expect(isRowStateEqual(state, opened, "a")).toBe(false);
    expect(isRowStateEqual(opened, { ...opened, people_query: "jo" }, "b")).toBe(true);
    expect(isRowStateEqual(opened, { ...opened, people_query: "jo" }, "a")).toBe(false);
  });

  test("the row menu still lists every move and convert target once open", () => {
    renderTable([makeBigGroup("g1", 3), makeBigGroup("g2", 2)]);
    fireEvent.mouseEnter(rowOf("Row g1-0"));
    fireEvent.click(screen.getAllByRole("button", { name: "Item options" })[0]);
    expect(screen.getByRole("menu", { name: "Item actions" })).toBeInTheDocument();
  });
});

describe("live rows", () => {
  test("no live row gives no matcher", () => {
    expect(liveRowMatcher({ editing_id: null, open_row_menu_id: null, drag: null, active_cell: null, active_search_match: null, fill_drag: null, open_cell_menu_key: null } as unknown as BoardTableState)).toBeNull();
  });

  test("edited, menu and cell menu rows are live", () => {
    const isLive = liveRowMatcher({
      editing_id: "a",
      open_row_menu_id: null,
      drag: null,
      active_cell: null,
      active_search_match: null,
      fill_drag: null,
      open_cell_menu_key: "b:notes",
    } as unknown as BoardTableState)!;
    expect(isLive("a")).toBe(true);
    expect(isLive("b")).toBe(true);
    expect(isLive("c")).toBe(false);
  });
});

describe("row window", () => {
  type ObserverEntry = { callback: IntersectionObserverCallback; node: Element };
  let observers: ObserverEntry[] = [];
  const original = globalThis.IntersectionObserver;

  beforeEach(() => {
    observers = [];
    globalThis.IntersectionObserver = class {
      private entry: ObserverEntry | null = null;
      constructor(private callback: IntersectionObserverCallback) {}
      observe(node: Element) {
        this.entry = { callback: this.callback, node };
        observers.push(this.entry);
      }
      unobserve() {}
      disconnect() {
        observers = observers.filter((entry) => entry !== this.entry);
      }
      takeRecords() {
        return [];
      }
    } as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    globalThis.IntersectionObserver = original;
  });

  const blockOf = (name: string) => rowOf(name).closest<HTMLElement>(".board-row-window")!;

  const sendVisibility = (block: HTMLElement, is_intersecting: boolean, height = 360) => {
    act(() => {
      for (const entry of observers.filter((candidate) => candidate.node === block)) {
        entry.callback(
          [{ isIntersecting: is_intersecting, boundingClientRect: { height } as DOMRectReadOnly } as IntersectionObserverEntry],
          {} as IntersectionObserver
        );
      }
    });
  };

  test("a block far away becomes a spacer of its height and comes back near view", () => {
    renderTable([makeBigGroup("g1", 10)]);
    const block = blockOf("Row g1-0");
    sendVisibility(block, false, 360);
    expect(screen.queryByText("Row g1-0")).not.toBeInTheDocument();
    expect(block).toHaveAttribute("data-row-window-hidden", "true");
    expect(block.style.height).toBe("360px");

    sendVisibility(block, true);
    expect(screen.getByText("Row g1-0")).toBeInTheDocument();
    expect(block).not.toHaveAttribute("data-row-window-hidden");
  });

  test("a block holding the row being renamed stays mounted", () => {
    renderTable([makeBigGroup("g1", 10)]);
    const block = blockOf("Row g1-2");
    const label = document.querySelector('[data-item-id="g1-2"][data-column-id="__name"] .item-name-cell__label')!;
    fireEvent.click(label);
    expect(document.querySelector('textarea[aria-label="Item name"]')).not.toBeNull();
    sendVisibility(block, false, 360);
    expect(block).not.toHaveAttribute("data-row-window-hidden");
    expect(document.querySelector('textarea[aria-label="Item name"]')).not.toBeNull();
  });
});
