import { afterEach, describe, expect, test } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useBoardTable, type UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import { adjacentVisibleRow, visibleRowSequence } from "@/components/board/table/treeUtils";
import type { BoardTableGroup, ColumnDef } from "@/components/board/table/types";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// Client request: with the update sidebar open, move up and down the list with the arrow keys,
// like monday.com. The arrows walk the table, the drawer keeps the item it shows until another
// one is opened from the table's own buttons.

const columns: ColumnDef[] = [
  { id: "status", title: "Status", kind: "status", width: 140 },
  { id: "notes", title: "Notes", kind: "text", width: 140 },
];

const makeTableGroups = (): BoardTableGroup[] => [
  { ...makeGroup("g1", [makeItem("a"), makeItem("b")]), base_columns: columns },
  { ...makeGroup("g2", [makeItem("c")]), base_columns: columns },
];

const INITIAL_GROUPS = makeTableGroups();

type KeyOptions = { target?: EventTarget };

const press = (key: string, { target = document.body }: KeyOptions = {}): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

/** The docked item drawer as `SlideOverPanel` renders it, focused on its root like right after it opens. */
const dockedDrawer = (): HTMLElement => {
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div role="dialog" aria-modal="false" data-docked="true" tabindex="-1" id="drawer"><button id="drawer_tab">Files</button></div>`
  );
  return document.getElementById("drawer")!;
};

const setup = (open_row_id: string | null) => {
  const config: UseBoardTableConfig = { initial_groups: INITIAL_GROUPS, open_row_id };
  return renderHook(() => useBoardTable(config));
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("adjacentVisibleRow", () => {
  test("walks rows across groups in screen order", () => {
    const rows = visibleRowSequence(INITIAL_GROUPS, {}, {});
    expect(adjacentVisibleRow(rows, "b", 1)?.node_id).toBe("c");
    expect(adjacentVisibleRow(rows, "b", -1)?.node_id).toBe("a");
    expect(adjacentVisibleRow(rows, "a", -1)).toBeNull();
    expect(adjacentVisibleRow(rows, "c", 1)).toBeNull();
    expect(adjacentVisibleRow(rows, "missing", 1)).toBeNull();
  });
});

describe("arrow keys with the item drawer open", () => {
  test("with no active cell, Arrow Down starts on the row below the open item", () => {
    const { result } = setup("a");
    expect(press("ArrowDown").defaultPrevented).toBe(true);
    expect(result.current.state.active_cell).toEqual({ node_id: "b", column_id: "status" });
  });

  test("Arrow Up starts on the row above, Arrow Right on the open row itself", () => {
    const up = setup("b");
    press("ArrowUp");
    expect(up.result.current.state.active_cell).toEqual({ node_id: "a", column_id: "status" });
    up.unmount();

    const right = setup("b");
    press("ArrowRight");
    expect(right.result.current.state.active_cell).toEqual({ node_id: "b", column_id: "status" });
  });

  test("keep moving the active cell across groups after that", () => {
    const { result } = setup("a");
    press("ArrowDown");
    press("ArrowDown");
    expect(result.current.state.active_cell).toEqual({ node_id: "c", column_id: "status" });
    press("ArrowRight");
    expect(result.current.state.active_cell).toEqual({ node_id: "c", column_id: "notes" });
  });

  test("work while focus sits on the docked drawer itself", () => {
    const { result } = setup("a");
    press("ArrowDown", { target: dockedDrawer() });
    expect(result.current.state.active_cell).toEqual({ node_id: "b", column_id: "status" });
  });

  test("leave a control inside the drawer alone", () => {
    const { result } = setup("a");
    dockedDrawer();
    const event = press("ArrowDown", { target: document.getElementById("drawer_tab")! });
    expect(event.defaultPrevented).toBe(false);
    expect(result.current.state.active_cell).toBeNull();
  });

  test("do nothing past the last row", () => {
    const { result } = setup("c");
    expect(press("ArrowDown").defaultPrevented).toBe(false);
    expect(result.current.state.active_cell).toBeNull();
  });

  test("do nothing without an open drawer and no active cell", () => {
    const { result } = setup(null);
    expect(press("ArrowDown").defaultPrevented).toBe(false);
    expect(result.current.state.active_cell).toBeNull();
  });
});
