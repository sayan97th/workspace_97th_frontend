import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import BoardDrawerHeader from "@/components/board/drawer/BoardDrawerHeader";

describe("BoardDrawerHeader", () => {
  it("folds blank lines in a text title into single line breaks", () => {
    render(<BoardDrawerHeader title={"Browser width bug\n\n\nTesting"} title_size="page" onClose={vi.fn()} close_label="Close item" />);
    const heading = screen.getByRole("heading");
    expect(heading.textContent).toBe("Browser width bug\nTesting");
    expect(heading.getAttribute("title")).toBe("Browser width bug\nTesting");
  });

  it("renders no eyebrow line unless one is given", () => {
    const { container } = render(<BoardDrawerHeader title="Item" onClose={vi.fn()} close_label="Close item" />);
    expect(container.querySelector(".board-drawer__eyebrow")).toBeNull();
  });

  it("marks the compact header so the tab bar sits close to the title", () => {
    const { container } = render(<BoardDrawerHeader title="Item" is_compact onClose={vi.fn()} close_label="Close item" />);
    expect(container.querySelector(".board-drawer__header")?.hasAttribute("data-compact")).toBe(true);
  });
});
