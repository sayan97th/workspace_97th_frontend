import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useBoardTable, type UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup, ColumnDef } from "@/components/board/table/types";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// The table's page-wide Cmd/Ctrl+C, Cmd/Ctrl+V, Cmd/Ctrl+Z and arrow keys. A cell stays active
// after the click that opened the item drawer, so these must never take over a copy of the text
// someone highlighted (an update, the drawer title), nor act while a drawer covers the table.
// Client report: "When I copy text from an update and paste it somewhere else, it pastes as an ID".

const columns: ColumnDef[] = [
  { id: "status", title: "Status", kind: "status", width: 140 },
  { id: "owner", title: "Owner", kind: "people", width: 140 },
  { id: "notes", title: "Notes", kind: "text", width: 140 },
];

const makeTableGroups = (): BoardTableGroup[] => [
  {
    ...makeGroup("g1", [
      makeItem("a", [], { name: "Write the brief", values: { status: "12", owner: ["41", "42"], notes: "First draft" } }),
      makeItem("b", [], { name: "Review the brief", values: { status: "13", owner: [], notes: "" } }),
    ]),
    base_columns: columns,
  },
];

let write_text: ReturnType<typeof vi.fn>;

beforeEach(() => {
  write_text = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, "clipboard", { value: { writeText: write_text }, configurable: true });
});

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = "";
});

// Same identity on every render: the hook re-syncs its state whenever these change.
const STATUS_DEFS = [
  { id: "12", label: "Working on it", color: "#fdab3d" },
  { id: "13", label: "Done", color: "#00c875" },
];
const PEOPLE = [
  { id: "41", initials: "AL", name: "Ana Lopez", color: "#000" },
  { id: "42", initials: "JD", name: "John Doe", color: "#000" },
];

const setup = (config: UseBoardTableConfig = {}) => {
  const table_config: UseBoardTableConfig = { initial_groups: makeTableGroups(), status_defs: STATUS_DEFS, people: PEOPLE, ...config };
  return renderHook(() => useBoardTable(table_config));
};

type KeyOptions = { meta?: boolean; ctrl?: boolean; shift?: boolean; target?: EventTarget };

/** Fires a real keydown (bubbling to `window`, where the table listens) and returns it, to read `defaultPrevented`. */
const press = (key: string, { meta = false, ctrl = false, shift = false, target = document.body }: KeyOptions = {}): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, metaKey: meta, ctrlKey: ctrl, shiftKey: shift, bubbles: true, cancelable: true });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

/** Highlights the text of an element, as a person dragging over an update would. */
const highlight = (element: Element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
};

/** An open item drawer (SlideOverPanel), with a title and one update. */
const openDrawer = (): { title: HTMLElement; update: HTMLElement } => {
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div role="dialog" aria-modal="true" id="drawer">
       <h2 id="drawer_title">Write the brief</h2>
       <p id="drawer_update">Client approved the outline</p>
     </div>`
  );
  return { title: document.getElementById("drawer_title")!, update: document.getElementById("drawer_update")! };
};

describe("copying a cell", () => {
  test("Cmd+C on an active status cell copies its label, not its id", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    const event = press("c", { meta: true });
    expect(event.defaultPrevented).toBe(true);
    expect(write_text).toHaveBeenCalledWith("Working on it");
  });

  test("Ctrl+C works the same on Windows and Linux", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    press("C", { ctrl: true });
    expect(write_text).toHaveBeenCalledWith("Working on it");
  });

  test("a people cell copies the names of the people in it", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "owner"));
    press("c", { meta: true });
    expect(write_text).toHaveBeenCalledWith("Ana Lopez, John Doe");
  });

  test("a text cell copies its text", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "notes"));
    press("c", { meta: true });
    expect(write_text).toHaveBeenCalledWith("First draft");
  });

  test("the copied cell keeps its raw value for a paste inside the board", () => {
    const onCellValueChange = vi.fn();
    const { result } = setup({ onCellValueChange });
    act(() => result.current.actions.setActiveCell("a", "status"));
    press("c", { meta: true });
    expect(result.current.state.clipboard_cell).toEqual({ value: "12" });

    act(() => result.current.actions.setActiveCell("b", "status"));
    const event = press("v", { meta: true });
    expect(event.defaultPrevented).toBe(true);
    expect(onCellValueChange).toHaveBeenCalledWith("b", "status", "12");
  });

  test("without an active cell Cmd+C is left to the browser", () => {
    setup();
    const event = press("c", { meta: true });
    expect(event.defaultPrevented).toBe(false);
    expect(write_text).not.toHaveBeenCalled();
  });

  test("a failed clipboard write does not throw", async () => {
    write_text.mockImplementation(() => Promise.reject(new Error("denied")));
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    expect(() => press("c", { meta: true })).not.toThrow();
    await Promise.resolve();
  });
});

describe("copying highlighted text while a cell is active", () => {
  test("text highlighted on the page is copied by the browser, not replaced by the cell", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    document.body.insertAdjacentHTML("beforeend", '<p id="note">Text outside the table</p>');
    highlight(document.getElementById("note")!);

    const event = press("c", { meta: true });
    expect(event.defaultPrevented).toBe(false);
    expect(write_text).not.toHaveBeenCalled();
    expect(result.current.state.clipboard_cell).toBeNull();
  });

  test("copying an update in the open drawer keeps the update text", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    const { update } = openDrawer();
    highlight(update);

    const event = press("c", { meta: true, target: update });
    expect(event.defaultPrevented).toBe(false);
    expect(write_text).not.toHaveBeenCalled();
  });

  test("copying the drawer title keeps the title text", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "owner"));
    const { title } = openDrawer();
    highlight(title);

    const event = press("c", { ctrl: true, target: title });
    expect(event.defaultPrevented).toBe(false);
    expect(write_text).not.toHaveBeenCalled();
  });
});

describe("while a drawer covers the table", () => {
  test("Cmd+C with nothing highlighted does not copy the cell behind it", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    openDrawer();
    const event = press("c", { meta: true });
    expect(event.defaultPrevented).toBe(false);
    expect(write_text).not.toHaveBeenCalled();
  });

  test("Cmd+V does not paste into the cell behind it", () => {
    const onCellValueChange = vi.fn();
    const { result } = setup({ onCellValueChange });
    act(() => result.current.actions.setActiveCell("a", "status"));
    press("c", { meta: true });
    act(() => result.current.actions.setActiveCell("b", "status"));
    openDrawer();

    const event = press("v", { meta: true });
    expect(event.defaultPrevented).toBe(false);
    expect(onCellValueChange).not.toHaveBeenCalled();
  });

  test("arrow keys scroll the drawer instead of moving the active cell", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    openDrawer();
    const event = press("ArrowDown");
    expect(event.defaultPrevented).toBe(false);
    expect(result.current.state.active_cell).toEqual({ node_id: "a", column_id: "status" });
  });

  test("Cmd+Z does not undo a table edit behind it", () => {
    const { result } = setup();
    act(() => result.current.actions.setCellValue("a", "notes", "Second draft"));
    openDrawer();
    const event = press("z", { meta: true });
    expect(event.defaultPrevented).toBe(false);
    expect(result.current.state.groups[0].items[0].values.notes).toBe("Second draft");
  });

  test("Escape is left to the drawer and keeps the active cell", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    openDrawer();
    press("Escape");
    expect(result.current.state.active_cell).not.toBeNull();
  });

  test("once the drawer closes the table shortcuts work again", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    openDrawer();
    press("c", { meta: true });
    expect(write_text).not.toHaveBeenCalled();

    document.getElementById("drawer")!.remove();
    press("c", { meta: true });
    expect(write_text).toHaveBeenCalledWith("Working on it");
  });

  test("a closed drawer kept mounted under aria-hidden does not block the table", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    document.body.insertAdjacentHTML("beforeend", '<div aria-hidden="true"><aside role="dialog" aria-modal="true"></aside></div>');
    press("c", { meta: true });
    expect(write_text).toHaveBeenCalledWith("Working on it");
  });
});

describe("a board opened inside an overlay dialog", () => {
  test("its own cells still copy, the overlay holding the table does not block them", () => {
    document.body.innerHTML = `
      <div role="dialog" aria-modal="true">
        <div class="table-board-view">
          <div data-item-id="a" data-column-id="status"><button id="cell_button">Working on it</button></div>
        </div>
      </div>`;
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));

    const event = press("c", { meta: true, target: document.getElementById("cell_button")! });
    expect(event.defaultPrevented).toBe(true);
    expect(write_text).toHaveBeenCalledWith("Working on it");
  });

  test("a drawer opened on top of that overlay still blocks them", () => {
    document.body.innerHTML = `
      <div role="dialog" aria-modal="true">
        <div class="table-board-view"><div data-item-id="a" data-column-id="status"></div></div>
      </div>`;
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    openDrawer();

    press("c", { meta: true });
    expect(write_text).not.toHaveBeenCalled();
  });
});

describe("other places the table stays out of the way", () => {
  test("typing in an input keeps its own copy, paste and arrows", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    document.body.insertAdjacentHTML("beforeend", '<input id="search" value="brief" />');
    const input = document.getElementById("search")!;

    expect(press("c", { meta: true, target: input }).defaultPrevented).toBe(false);
    expect(press("ArrowDown", { target: input }).defaultPrevented).toBe(false);
    expect(write_text).not.toHaveBeenCalled();
    expect(result.current.state.active_cell).toEqual({ node_id: "a", column_id: "status" });
  });

  test("a key press inside a menu is left to the menu", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    document.body.insertAdjacentHTML("beforeend", '<div role="menu"><button id="menu_row">Copy link</button></div>');

    press("c", { meta: true, target: document.getElementById("menu_row")! });
    expect(write_text).not.toHaveBeenCalled();
  });
});

describe("table shortcuts with nothing covering the table", () => {
  test("arrow keys move the active cell", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    const event = press("ArrowDown");
    expect(event.defaultPrevented).toBe(true);
    expect(result.current.state.active_cell).toEqual({ node_id: "b", column_id: "status" });
    press("ArrowRight");
    expect(result.current.state.active_cell).toEqual({ node_id: "b", column_id: "owner" });
  });

  test("Cmd+Z undoes and Cmd+Shift+Z redoes the last edit", () => {
    const { result } = setup();
    act(() => result.current.actions.setCellValue("a", "notes", "Second draft"));
    press("z", { meta: true });
    expect(result.current.state.groups[0].items[0].values.notes).toBe("First draft");
    press("z", { meta: true, shift: true });
    expect(result.current.state.groups[0].items[0].values.notes).toBe("Second draft");
  });

  test("Escape clears the active cell", () => {
    const { result } = setup();
    act(() => result.current.actions.setActiveCell("a", "status"));
    press("Escape");
    expect(result.current.state.active_cell).toBeNull();
  });
});
