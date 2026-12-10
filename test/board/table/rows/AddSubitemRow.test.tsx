import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AddSubitemRow from "@/components/board/table/rows/AddSubitemRow";

// The "Add subitem" row at the foot of every subitems table. With no subitems yet it is the only
// row, so `is_first` marks it to lead in the accent color.

const renderRow = (props: Partial<Parameters<typeof AddSubitemRow>[0]> = {}) => {
  const onAdd = vi.fn();
  render(<AddSubitemRow min_width={600} color="#579bfc" tint="#bcd6fe" onAdd={onAdd} {...props} />);
  return { onAdd, button: screen.getByRole("button", { name: "Add subitem" }) };
};

describe("AddSubitemRow", () => {
  test("shows the Add subitem button", () => {
    const { button } = renderRow();
    expect(button).toHaveClass("add-subitem-button");
    expect(button).toHaveTextContent("Add subitem");
  });

  test("calls onAdd once per click", async () => {
    const { onAdd, button } = renderRow();
    await userEvent.click(button);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  test("can be used from the keyboard", async () => {
    const { onAdd, button } = renderRow();
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  test("marks the empty table state only when is_first is set", () => {
    const { button } = renderRow({ is_first: true });
    expect(button).toHaveAttribute("data-first", "true");
  });

  test("has no empty state mark by default", () => {
    const { button } = renderRow();
    expect(button).not.toHaveAttribute("data-first");
  });

  test("keeps the plus icon out of the accessible name", () => {
    const { button } = renderRow();
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden");
  });
});
