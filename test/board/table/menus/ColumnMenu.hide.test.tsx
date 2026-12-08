import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, test, vi } from "vitest";
import ColumnMenu, { type ColumnMenuColumn } from "@/components/board/table/menus/ColumnMenu";

const STATUS_COLUMN: ColumnMenuColumn = { id: "7", kind: "status", width: 140 };

const renderMenu = (overrides: Partial<React.ComponentProps<typeof ColumnMenu>> = {}) => {
  const props: React.ComponentProps<typeof ColumnMenu> = {
    title: "Status",
    column: STATUS_COLUMN,
    can_delete: true,
    sort_dir: null,
    is_group_by_eligible: true,
    onStartRename: vi.fn(),
    onSort: vi.fn(),
    onUpdateSettings: vi.fn(),
    onRequestFilter: vi.fn(),
    onRequestGroupBy: vi.fn(),
    onCollapseAll: vi.fn(),
    onDuplicate: vi.fn(),
    onAddColumnRight: vi.fn(),
    onChangeType: vi.fn(),
    onDelete: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<ColumnMenu {...props} />);
  return props;
};

describe("ColumnMenu Hide column", () => {
  beforeAll(() => {
    if (!document.elementsFromPoint) document.elementsFromPoint = () => [];
  });

  test("sits between Rename and Delete, hides the column and closes the menu", () => {
    const onHide = vi.fn();
    const props = renderMenu({ onHide });

    const labels = screen.getAllByRole("menuitem").map((row) => row.textContent?.trim());
    const rename_index = labels.indexOf("Rename");
    expect(labels[rename_index + 1]).toBe("Hide column");
    expect(labels[rename_index + 2]).toBe("Delete");

    fireEvent.click(screen.getByRole("menuitem", { name: "Hide column" }));
    expect(onHide).toHaveBeenCalledTimes(1);
    expect(props.onClose).toHaveBeenCalled();
  });

  test("is absent without a handler", () => {
    renderMenu();
    expect(screen.queryByRole("menuitem", { name: "Hide column" })).toBeNull();
  });

  test("is absent for the virtual Item title column", () => {
    renderMenu({ column: undefined, onHide: vi.fn() });
    expect(screen.queryByRole("menuitem", { name: "Hide column" })).toBeNull();
  });
});
