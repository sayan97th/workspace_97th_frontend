import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import ToolbarButton from "@/components/board/toolbar/ToolbarButton";
import { FilterIcon } from "@/icons/board-icons";

// The folding itself is CSS (container queries in board-toolbar.scss). These
// tests pin the hooks that CSS relies on, so a markup change cannot silently
// bring back labels that wrap onto two lines.
describe("ToolbarButton folding hooks", () => {
  test("keeps label and count in separate spans so the label can fold away", () => {
    render(<ToolbarButton label="Filter" Icon={FilterIcon} badge_count={1} collapse_tier={3} onClick={vi.fn()} />);

    const button = screen.getByRole("button", { name: "Filter" });
    expect(button.dataset.collapseTier).toBe("3");
    expect(button.className).toContain("whitespace-nowrap");
    expect(button.className).toContain("flex-none");
    expect(button.querySelector(".board-toolbar__label")?.textContent).toBe("Filter");
    expect(button.querySelector(".board-toolbar__count")?.textContent).toBe("/ 1");
    expect(button.textContent).toBe("Filter/ 1");
  });

  test("defaults to the middle tier and renders no count without filters", () => {
    render(<ToolbarButton label="Sort" Icon={FilterIcon} onClick={vi.fn()} />);

    const button = screen.getByRole("button", { name: "Sort" });
    expect(button.dataset.collapseTier).toBe("2");
    expect(button.querySelector(".board-toolbar__count")).toBeNull();
  });

  test("an icon only button never folds", () => {
    render(<ToolbarButton label="" aria_label="More toolbar actions" Icon={FilterIcon} onClick={vi.fn()} />);

    const button = screen.getByRole("button", { name: "More toolbar actions" });
    expect(button.dataset.collapseTier).toBeUndefined();
    expect(button.querySelector(".board-toolbar__label")).toBeNull();
  });
});
