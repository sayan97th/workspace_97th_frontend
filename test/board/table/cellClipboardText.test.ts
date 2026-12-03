import { afterEach, describe, expect, test } from "vitest";
import {
  cellClipboardText,
  findCellElement,
  findColumnDef,
  findTableShortcutAnchor,
  type CellClipboardContext,
} from "@/components/board/table/cellClipboardText";
import type { BoardTableGroup, BoardTableNode, CellValue, ColumnDef, ColumnKind } from "@/components/board/table/types";
import { makeGroup, makeItem, makeNode } from "../../support/tableFixtures";

// What Cmd/Ctrl+C on a table cell puts on the OS clipboard: the text the cell shows (labels,
// names, titles), never the option or user ids the board stores.

const column = (id: string, kind: ColumnKind, overrides: Partial<ColumnDef> = {}): ColumnDef => ({ id, title: id, kind, width: 140, ...overrides });

const item_columns: ColumnDef[] = [
  column("status", "status"),
  column("own_status", "status", { options: [{ id: "s1", label: "Stuck", color: "#e2445c" }] }),
  column("label", "label"),
  column("owner", "people"),
  column("dropdown", "dropdown", {
    options: [
      { id: "opt_1", label: "Design", color: "#000" },
      { id: "opt_2", label: "SEO", color: "#000" },
    ],
  }),
  column("tags", "tags"),
  column("text", "text"),
  column("long", "longtext"),
  column("email", "email"),
  column("number", "number"),
  column("progress", "progress"),
  column("done", "checkbox"),
  column("link", "link"),
  column("checklist", "checklist"),
  column("formula", "formula", { formula: { expression: "2 * 21" } }),
  column("country", "country"),
  column("color", "color_picker"),
  column("connect", "connect_board"),
  column("date", "date"),
];

const sub_columns: ColumnDef[] = [column("sub_status", "status", { options: [{ id: "sub_1", label: "Approved", color: "#00c875" }] })];

const context = (groups: BoardTableGroup[]): CellClipboardContext => ({
  groups,
  status_defs: [
    { id: "12", label: "Working on it", color: "#fdab3d" },
    { id: "13", label: "Done", color: "#00c875" },
  ],
  label_defs: [{ id: "l1", label: "High", color: "#401694" }],
  tag_defs: [
    { id: "7", label: "launch", color: "#000" },
    { id: "8", label: "#q4", color: "#000" },
  ],
  people: [
    { id: "41", initials: "AL", name: "Ana Lopez", color: "#000" },
    { id: "42", initials: "JD", name: "John Doe", color: "#000" },
  ],
});

const setup = (values: Record<string, CellValue>, sub_values: Record<string, CellValue> = {}) => {
  const sub = makeNode("a1", { values: sub_values });
  const node = makeItem("a", [sub], { name: "Write the brief", values });
  const groups = [{ ...makeGroup("g1", [node]), base_columns: item_columns, sub_base_columns: sub_columns }];
  return { node, sub, ctx: context(groups) };
};

const copy = (values: Record<string, CellValue>, column_id: string): string => {
  const { node, ctx } = setup(values);
  return cellClipboardText(node as BoardTableNode, column_id, ctx);
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("option and person columns", () => {
  test("a status id copies as its label", () => {
    expect(copy({ status: "12" }, "status")).toBe("Working on it");
  });

  test("a status column with its own options reads them, not the board defaults", () => {
    expect(copy({ own_status: "s1" }, "own_status")).toBe("Stuck");
  });

  test("a status stored as its label (demo data) still copies the label", () => {
    expect(copy({ status: "Done" }, "status")).toBe("Done");
  });

  test("a label id copies as its label", () => {
    expect(copy({ label: "l1" }, "label")).toBe("High");
  });

  test("people ids copy as names, in the cell order", () => {
    expect(copy({ owner: ["42", "41"] }, "owner")).toBe("John Doe, Ana Lopez");
  });

  test("dropdown ids copy as labels, in the cell order", () => {
    expect(copy({ dropdown: ["opt_2", "opt_1"] }, "dropdown")).toBe("SEO, Design");
  });

  test("tag ids copy as #labels, however the label was saved", () => {
    expect(copy({ tags: ["7", "8"] }, "tags")).toBe("#launch, #q4");
  });

  test("ids with no matching option or person never reach the clipboard", () => {
    expect(copy({ status: "999" }, "status")).toBe("");
    expect(copy({ owner: ["999", "41"] }, "owner")).toBe("Ana Lopez");
    expect(copy({ dropdown: ["missing"] }, "dropdown")).toBe("");
    expect(copy({ tags: ["404"] }, "tags")).toBe("");
  });

  test("an empty cell copies as empty text", () => {
    expect(copy({}, "status")).toBe("");
    expect(copy({ owner: [] }, "owner")).toBe("");
    expect(copy({ dropdown: null }, "dropdown")).toBe("");
  });

  test("a subitem column is found in the subitem columns", () => {
    const { sub, ctx } = setup({}, { sub_status: "sub_1" });
    expect(cellClipboardText(sub, "sub_status", ctx)).toBe("Approved");
  });
});

describe("plain value columns", () => {
  test("text, long text and email copy as written", () => {
    expect(copy({ text: "Write the brief" }, "text")).toBe("Write the brief");
    expect(copy({ long: "Line one\nLine two" }, "long")).toBe("Line one\nLine two");
    expect(copy({ email: "ana@example.com" }, "email")).toBe("ana@example.com");
  });

  test("numbers copy as their digits", () => {
    expect(copy({ number: 1250.5 }, "number")).toBe("1250.5");
    expect(copy({ progress: 40 }, "progress")).toBe("40");
  });

  test("a checked checkbox copies as Yes, an unchecked one as empty", () => {
    expect(copy({ done: true }, "done")).toBe("Yes");
    expect(copy({ done: false }, "done")).toBe("");
  });

  test("a link copies its URL", () => {
    expect(copy({ link: { url: "https://example.com", text: "Site" } }, "link")).toBe("https://example.com");
    expect(copy({ link: null }, "link")).toBe("");
  });

  test("a checklist copies the text of its entries", () => {
    const value = [
      { id: "1", text: "Outline", is_done: true },
      { id: "2", text: "Draft", is_done: false },
    ];
    expect(copy({ checklist: value }, "checklist")).toBe("Outline, Draft");
  });

  test("a formula copies its computed result", () => {
    expect(copy({}, "formula")).toBe("42");
  });

  test("Column Center values copy as they read", () => {
    expect(copy({ color: "#00c875" }, "color")).toBe("#00C875");
    expect(copy({ country: "US" }, "country")).toContain("United States");
  });

  test("a date copies its stored day", () => {
    expect(copy({ date: "2026-12-03" }, "date")).toBe("2026-12-03");
  });

  test("an unknown column copies a plain value and nothing for structured ones", () => {
    const { node, ctx } = setup({ ghost: "plain", ghost_list: ["1", "2"] });
    expect(cellClipboardText(node, "ghost", ctx)).toBe("plain");
    expect(cellClipboardText(node, "ghost_list", ctx)).toBe("");
  });
});

describe("columns read from the rendered cell", () => {
  test("connected items copy the names the cell shows, not their ids", () => {
    document.body.innerHTML = `<div data-item-id="a" data-column-id="connect"><span>Homepage</span> <span>Pricing  page</span></div>`;
    expect(copy({ connect: ["501", "502"] }, "connect")).toBe("Homepage Pricing page");
  });

  test("with no rendered cell a structured value copies as empty text", () => {
    expect(copy({ connect: ["501"] }, "connect")).toBe("");
  });
});

describe("cell lookups", () => {
  test("finds item and subitem columns across groups", () => {
    const { ctx } = setup({});
    expect(findColumnDef(ctx.groups, "status")?.kind).toBe("status");
    expect(findColumnDef(ctx.groups, "sub_status")?.kind).toBe("status");
    expect(findColumnDef(ctx.groups, "missing")).toBeNull();
  });

  test("finds a rendered cell by item and column, ids with quotes included", () => {
    document.body.innerHTML = `<div data-item-id='x"1' data-column-id="c"></div>`;
    expect(findCellElement('x"1', "c")).not.toBeNull();
    expect(findCellElement("x", "c")).toBeNull();
  });

  test("the shortcut anchor is the active cell, else the table, else nothing", () => {
    expect(findTableShortcutAnchor(null)).toBeNull();
    document.body.innerHTML = `<div class="table-board-view"><div id="cell" data-item-id="a" data-column-id="status"></div></div>`;
    expect(findTableShortcutAnchor({ node_id: "a", column_id: "status" })?.id).toBe("cell");
    expect(findTableShortcutAnchor({ node_id: "gone", column_id: "status" })?.className).toBe("table-board-view");
    expect(findTableShortcutAnchor(null)?.className).toBe("table-board-view");
  });
});
