import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import BoardTable from "@/components/board/table/BoardTable";
import type { UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup, ColumnDef } from "@/components/board/table/types";
import { ThemeProvider } from "@/context/ThemeContext";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// Copy, paste and Enter through the real table: a cell clicked before the item drawer opened stays
// active, and nothing the drawer shows (its title, an update) may be swapped for that cell's id
// when copied, nor may the cell behind the drawer react to Enter or a paste.

const columns: ColumnDef[] = [
  { id: "status", title: "Status", kind: "status", width: 140 },
  { id: "owner", title: "Owner", kind: "people", width: 140 },
  { id: "notes", title: "Notes", kind: "text", width: 140 },
  { id: "files", title: "Files", kind: "files", width: 140 },
];

const STATUS_DEFS = [
  { id: "12", label: "Working on it", color: "#fdab3d" },
  { id: "13", label: "Done", color: "#00c875" },
];
const PEOPLE = [{ id: "41", initials: "AL", name: "Ana Lopez", color: "#000" }];

const makeTableGroups = (): BoardTableGroup[] => [
  {
    ...makeGroup("g1", [makeItem("a", [], { name: "Write the brief", values: { status: "12", owner: ["41"], notes: "First draft", files: [] } })]),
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
  document.getElementById("drawer")?.remove();
});

const renderTable = (config: Partial<UseBoardTableConfig> = {}) => {
  // Same identity on every render: the table re-syncs its state whenever its config arrays change.
  const table_config: UseBoardTableConfig = { initial_groups: makeTableGroups(), status_defs: STATUS_DEFS, people: PEOPLE, ...config };
  return render(
    <ThemeProvider>
      <BoardTable embedded config={table_config} />
    </ThemeProvider>
  );
};

const cellOf = (item_id: string, column_id: string): HTMLElement => {
  const cell = document.querySelector<HTMLElement>(`[data-item-id="${item_id}"][data-column-id="${column_id}"]`);
  if (!cell) throw new Error(`No cell ${item_id}/${column_id}`);
  return cell;
};

/** Clicking a cell makes it the active cell, like a spreadsheet. */
const activate = (item_id: string, column_id: string) => fireEvent.mouseDown(cellOf(item_id, column_id));

const pressKey = (key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body): KeyboardEvent => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

/** An open item drawer (SlideOverPanel) on top of the table, with its title and one update. */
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

const highlight = (element: Element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
};

/** A paste carrying one image file, as the browser fires it after Cmd/Ctrl+V. */
const pasteImage = () => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  const file = new File(["png"], "photo.png", { type: "image/png" });
  Object.defineProperty(event, "clipboardData", { value: { files: [file], getData: () => "" } });
  act(() => {
    document.body.dispatchEvent(event);
  });
};

describe("copying from the table", () => {
  test("a clicked status cell copies its label", () => {
    renderTable();
    activate("a", "status");
    expect(pressKey("c", { metaKey: true }).defaultPrevented).toBe(true);
    expect(write_text).toHaveBeenCalledWith("Working on it");
  });

  test("a clicked people cell copies the person name", () => {
    renderTable();
    activate("a", "owner");
    pressKey("c", { ctrlKey: true });
    expect(write_text).toHaveBeenCalledWith("Ana Lopez");
  });
});

describe("copying from the item drawer after clicking a cell", () => {
  test("an update copies as its text, the browser keeps the copy", () => {
    renderTable();
    activate("a", "status");
    const { update } = openDrawer();
    highlight(update);

    const event = pressKey("c", { metaKey: true }, update);
    expect(event.defaultPrevented).toBe(false);
    expect(write_text).not.toHaveBeenCalled();
  });

  test("the drawer title copies as its text, the browser keeps the copy", () => {
    renderTable();
    activate("a", "owner");
    const { title } = openDrawer();
    highlight(title);

    const event = pressKey("c", { ctrlKey: true }, title);
    expect(event.defaultPrevented).toBe(false);
    expect(write_text).not.toHaveBeenCalled();
  });

  test("Cmd+C with nothing highlighted does not copy the cell behind the drawer", () => {
    renderTable();
    activate("a", "status");
    openDrawer();
    expect(pressKey("c", { metaKey: true }).defaultPrevented).toBe(false);
    expect(write_text).not.toHaveBeenCalled();
  });
});

describe("text cell editor", () => {
  test("Enter on the active text cell opens its editor", async () => {
    renderTable();
    activate("a", "notes");
    pressKey("Enter");
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Notes" })).toBeInTheDocument());
  });

  test("Enter while the drawer is open does not open the editor behind it", () => {
    renderTable();
    activate("a", "notes");
    openDrawer();
    const event = pressKey("Enter");
    expect(event.defaultPrevented).toBe(false);
    expect(screen.queryByRole("textbox", { name: "Notes" })).not.toBeInTheDocument();
  });
});

describe("files cell paste", () => {
  test("an image pasted on the active files cell is uploaded", async () => {
    const onUploadCellFiles = vi.fn(() => Promise.resolve([]));
    renderTable({ onUploadCellFiles });
    activate("a", "files");
    pasteImage();
    await waitFor(() => expect(onUploadCellFiles).toHaveBeenCalledTimes(1));
    expect(onUploadCellFiles.mock.calls[0]).toEqual(expect.arrayContaining(["a", "files"]));
  });

  test("an image pasted while the drawer is open is not uploaded to the cell behind it", async () => {
    const onUploadCellFiles = vi.fn(() => Promise.resolve([]));
    renderTable({ onUploadCellFiles });
    activate("a", "files");
    openDrawer();
    pasteImage();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onUploadCellFiles).not.toHaveBeenCalled();
  });
});
