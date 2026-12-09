import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DuplicateOptionsPanel, { hasNothingToCopyAlong, type DuplicateContentCounts } from "@/components/board/table/menus/DuplicateOptionsPanel";

// The row menu's Duplicate flyout on its own: two switches (Subitems, Updates) with counts and a
// Duplicate button. RowMenu.test covers how the menu opens it.

const ITEM_COUNTS: DuplicateContentCounts = { subitem_count: 2, update_count: 3, subitem_update_count: 4 };

const renderPanel = (counts: DuplicateContentCounts = ITEM_COUNTS) => {
  const onDuplicate = vi.fn();
  render(<DuplicateOptionsPanel counts={counts} onDuplicate={onDuplicate} />);
  return onDuplicate;
};

const option = (name: string) => screen.getByRole("switch", { name });
const submit = () => userEvent.click(screen.getByRole("button", { name: "Duplicate" }));

describe("hasNothingToCopyAlong", () => {
  test.each([
    ["a subitem with no updates", { subitem_count: null, update_count: 0, subitem_update_count: 0 }, true],
    ["an item with no subitems and no updates", { subitem_count: 0, update_count: 0, subitem_update_count: 0 }, true],
    ["an item with subitems only", { subitem_count: 1, update_count: 0, subitem_update_count: 0 }, false],
    ["an item with updates only", { subitem_count: 0, update_count: 1, subitem_update_count: 0 }, false],
    ["a subitem with updates", { subitem_count: null, update_count: 2, subitem_update_count: 0 }, false],
  ])("%s", (_label, counts, expected) => {
    expect(hasNothingToCopyAlong(counts)).toBe(expected);
  });
});

describe("DuplicateOptionsPanel defaults", () => {
  test("subitems start on and updates start off, like the old With subitems choice", () => {
    renderPanel();
    expect(option("Subitems")).toHaveAttribute("aria-checked", "true");
    expect(option("Updates")).toHaveAttribute("aria-checked", "false");
  });

  test("submitting the defaults copies subitems without updates", async () => {
    const onDuplicate = renderPanel();
    await submit();
    expect(onDuplicate).toHaveBeenCalledTimes(1);
    expect(onDuplicate).toHaveBeenCalledWith({ with_subitems: true, with_updates: false });
  });

  test("each option shows its count", () => {
    renderPanel();
    expect(option("Subitems")).toHaveTextContent("2");
    // The item's own 3 plus its subitems' 4, since subitems come along.
    expect(option("Updates")).toHaveTextContent("7");
  });

  test("a subitem row has no Subitems option", () => {
    renderPanel({ subitem_count: null, update_count: 1, subitem_update_count: 0 });
    expect(screen.queryByRole("switch", { name: "Subitems" })).toBeNull();
    expect(option("Updates")).toBeEnabled();
  });
});

describe("DuplicateOptionsPanel switches", () => {
  test("every combination of the two switches reaches onDuplicate", async () => {
    const onDuplicate = renderPanel();
    await userEvent.click(option("Updates"));
    await submit();
    expect(onDuplicate).toHaveBeenLastCalledWith({ with_subitems: true, with_updates: true });

    await userEvent.click(option("Subitems"));
    await submit();
    expect(onDuplicate).toHaveBeenLastCalledWith({ with_subitems: false, with_updates: true });

    await userEvent.click(option("Updates"));
    await submit();
    expect(onDuplicate).toHaveBeenLastCalledWith({ with_subitems: false, with_updates: false });
  });

  test("the switches work from the keyboard", async () => {
    const onDuplicate = renderPanel();
    option("Updates").focus();
    await userEvent.keyboard(" ");
    expect(option("Updates")).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{Enter}");
    expect(option("Updates")).toHaveAttribute("aria-checked", "false");
    await userEvent.keyboard(" ");
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Duplicate" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onDuplicate).toHaveBeenCalledWith({ with_subitems: true, with_updates: true });
  });

  test("turning subitems off drops their updates from the Updates count", async () => {
    renderPanel();
    await userEvent.click(option("Subitems"));
    expect(option("Updates")).toHaveTextContent("3");
    await userEvent.click(option("Subitems"));
    expect(option("Updates")).toHaveTextContent("7");
  });

  test("Updates is disabled and sent as off when only the subitems had updates and they are left out", async () => {
    const onDuplicate = renderPanel({ subitem_count: 1, update_count: 0, subitem_update_count: 2 });
    await userEvent.click(option("Updates"));
    expect(option("Updates")).toHaveAttribute("aria-checked", "true");

    await userEvent.click(option("Subitems"));
    expect(option("Updates")).toBeDisabled();
    expect(option("Updates")).toHaveAttribute("aria-checked", "false");
    await submit();
    expect(onDuplicate).toHaveBeenLastCalledWith({ with_subitems: false, with_updates: false });

    // Bringing subitems back brings the earlier Updates choice back too.
    await userEvent.click(option("Subitems"));
    expect(option("Updates")).toHaveAttribute("aria-checked", "true");
  });

  test("an option with nothing to copy is disabled and cannot be turned on", async () => {
    const onDuplicate = renderPanel({ subitem_count: 0, update_count: 1, subitem_update_count: 0 });
    expect(option("Subitems")).toBeDisabled();
    expect(option("Subitems")).toHaveAttribute("aria-checked", "false");
    await userEvent.click(option("Subitems"));
    await submit();
    expect(onDuplicate).toHaveBeenCalledWith({ with_subitems: false, with_updates: false });
  });

  test("a switch shows its state through data-checked for the styles", async () => {
    renderPanel();
    expect(option("Updates")).not.toHaveAttribute("data-checked");
    await userEvent.click(option("Updates"));
    expect(option("Updates")).toHaveAttribute("data-checked", "true");
  });
});
