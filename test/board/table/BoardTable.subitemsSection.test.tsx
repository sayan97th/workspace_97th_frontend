import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import BoardTable, { type BoardTableProps } from "@/components/board/table/BoardTable";
import type { UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup } from "@/components/board/table/types";
import { ThemeProvider } from "@/context/ThemeContext";
import { makeGroups } from "../../support/tableFixtures";

// The item expand arrow opens the subitems table even when the item has no subitems yet,
// like monday.com, so the first one can be added from the "Add subitem" row.

const renderTable = (props: Partial<BoardTableProps> = {}, config: Partial<UseBoardTableConfig> = {}, groups: BoardTableGroup[] = makeGroups()) => {
  const table_config: UseBoardTableConfig = { initial_groups: groups, ...config };
  return render(
    <ThemeProvider>
      <BoardTable embedded config={table_config} {...props} />
    </ThemeProvider>
  );
};

const rowOf = (name: string): HTMLElement => {
  const row = screen.getByText(name).closest<HTMLElement>("div.relative.flex.items-stretch");
  if (!row) throw new Error(`No row found for "${name}"`);
  return row;
};

const arrowOf = (name: string): HTMLElement => within(rowOf(name)).getByRole("button", { name: /^(Show|Hide) subitems$/ });
/** The "Add subitem" row at the foot of a subitems table (the row's hover "+" shares the name, so match the row's class). */
const addSubitemButtons = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>("button.add-subitem-button"));

describe("expand arrow on an item without subitems", () => {
  test("shows the arrow on hover and opens an empty subitems table", async () => {
    renderTable();
    const arrow = arrowOf("Row b");
    expect(arrow).not.toHaveAttribute("data-shown");

    fireEvent.mouseEnter(rowOf("Row b"));
    expect(arrowOf("Row b")).toHaveAttribute("data-shown", "true");
    expect(addSubitemButtons()).toHaveLength(0);

    await userEvent.click(arrowOf("Row b"));
    expect(arrowOf("Row b")).toHaveAttribute("aria-expanded", "true");
    const [add_button] = addSubitemButtons();
    expect(add_button).toBeInTheDocument();
    expect(add_button).toHaveAttribute("data-first", "true");
  });

  test("keeps the arrow shown while the empty table is open, and closes it again", async () => {
    renderTable();
    fireEvent.mouseEnter(rowOf("Row b"));
    await userEvent.click(arrowOf("Row b"));
    fireEvent.mouseLeave(rowOf("Row b"));
    expect(arrowOf("Row b")).toHaveAttribute("data-shown", "true");

    await userEvent.click(arrowOf("Row b"));
    expect(arrowOf("Row b")).toHaveAttribute("aria-expanded", "false");
    expect(addSubitemButtons()).toHaveLength(0);
  });

  test("adding the first subitem creates it under that item and keeps the table open", async () => {
    const onCreateSubitem = vi.fn(async () => "real-sub-1");
    renderTable({ onCreateSubitem });
    await userEvent.click(arrowOf("Row b"));
    await userEvent.click(addSubitemButtons()[0]);

    expect(onCreateSubitem).toHaveBeenCalledTimes(1);
    expect(onCreateSubitem).toHaveBeenCalledWith("b");
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Subitem name" })).toBeInTheDocument());
    expect(arrowOf("Row b")).toHaveAttribute("aria-expanded", "true");
    expect(addSubitemButtons()[0]).not.toHaveAttribute("data-first");
  });

  test("a read only board keeps an empty table shut", async () => {
    renderTable({}, { read_only: true });
    await userEvent.click(arrowOf("Row b"));
    expect(screen.queryByText("Subitem")).not.toBeInTheDocument();
  });
});

describe("expand arrow on an item with subitems", () => {
  test("toggles the existing subitems without changing them", async () => {
    const onCreateSubitem = vi.fn(async () => "never");
    renderTable({ onCreateSubitem });
    expect(arrowOf("Row a")).toHaveAttribute("data-shown", "true");

    await userEvent.click(arrowOf("Row a"));
    expect(screen.getByText("Row a1")).toBeInTheDocument();
    expect(screen.getByText("Row a2")).toBeInTheDocument();
    expect(addSubitemButtons()[0]).not.toHaveAttribute("data-first");

    await userEvent.click(arrowOf("Row a"));
    expect(screen.queryByText("Row a1")).not.toBeInTheDocument();
    expect(onCreateSubitem).not.toHaveBeenCalled();
  });
});

describe("empty subitems table", () => {
  test("renders the subitem column header above the Add subitem row", async () => {
    renderTable();
    await userEvent.click(arrowOf("Row b"));
    const section = document.querySelector<HTMLElement>('.subitems-section[data-empty="true"]');
    expect(section).not.toBeNull();
    expect(within(section!).getByText("Subitem")).toBeInTheDocument();
    expect(within(section!).getAllByRole("button", { name: "Add subitem" })).toHaveLength(1);
  });

  test("only opens the table of the item whose arrow was clicked", async () => {
    renderTable();
    await userEvent.click(arrowOf("Row b"));
    expect(document.querySelectorAll(".subitems-section")).toHaveLength(1);
    expect(arrowOf("Row c")).toHaveAttribute("aria-expanded", "false");
  });

  test("the arrow does not open the item drawer", async () => {
    const onOpenItem = vi.fn();
    renderTable({}, { onOpenItem });
    await userEvent.click(arrowOf("Row b"));
    expect(onOpenItem).not.toHaveBeenCalled();
  });
});

/** Replaces the "New subitem" placeholder in the open name editor and commits it with Enter. */
const renameNewSubitem = async (name: string) => {
  const editor = screen.getByRole("textbox", { name: "Subitem name" });
  await userEvent.clear(editor);
  await userEvent.type(editor, `${name}{Enter}`);
};

describe("adding the first subitem without a backend", () => {
  test("adds it in place, renames it and leaves the table filled", async () => {
    renderTable();
    await userEvent.click(arrowOf("Row b"));
    await userEvent.click(addSubitemButtons()[0]);

    await renameNewSubitem("Research");

    expect(screen.getByText("Research")).toBeInTheDocument();
    expect(document.querySelector('.subitems-section[data-empty="true"]')).toBeNull();
    expect(addSubitemButtons()[0]).not.toHaveAttribute("data-first");
    expect(arrowOf("Row b")).toHaveAttribute("aria-expanded", "true");
  });

  test("collapsing and expanding again shows the same subitem once", async () => {
    renderTable();
    await userEvent.click(arrowOf("Row b"));
    await userEvent.click(addSubitemButtons()[0]);
    await renameNewSubitem("Research");

    await userEvent.click(arrowOf("Row b"));
    expect(screen.queryByText("Research")).not.toBeInTheDocument();

    await userEvent.click(arrowOf("Row b"));
    expect(screen.getAllByText("Research")).toHaveLength(1);
  });

  test("the row hover plus still adds the first subitem and opens the table", async () => {
    renderTable();
    fireEvent.mouseEnter(rowOf("Row c"));
    await userEvent.click(within(rowOf("Row c")).getByTitle("Add subitem"));

    expect(screen.getByRole("textbox", { name: "Subitem name" })).toBeInTheDocument();
    expect(arrowOf("Row c")).toHaveAttribute("aria-expanded", "true");
    expect(addSubitemButtons()).toHaveLength(1);
  });
});

describe("read only boards", () => {
  test("still show existing subitems, without the Add subitem row", async () => {
    renderTable({}, { read_only: true });
    await userEvent.click(arrowOf("Row a"));
    expect(screen.getByText("Row a1")).toBeInTheDocument();
    expect(screen.getByText("Row a2")).toBeInTheDocument();
    expect(addSubitemButtons()).toHaveLength(0);
  });
});
