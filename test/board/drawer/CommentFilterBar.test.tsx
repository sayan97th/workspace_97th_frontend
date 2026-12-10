import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import CommentFilterBar, { type CommentFilterBarProps } from "@/components/board/drawer/CommentFilterBar";
import { default_comment_filters } from "@/components/board/drawer/commentFilters";

const renderBar = (overrides: Partial<CommentFilterBarProps> = {}) => {
  const props: CommentFilterBarProps = {
    filters: default_comment_filters,
    onChange: vi.fn(),
    onClear: vi.fn(),
    authors: [
      { id: "1", name: "Ana" },
      { id: "2", name: "Ben" },
    ],
    visible_count: 3,
    total_count: 3,
    sort_order: "newest",
    onSortChange: vi.fn(),
    ...overrides,
  };
  render(<CommentFilterBar {...props} />);
  return props;
};

describe("CommentFilterBar", () => {
  test("shows only the Search and Filter links by default, no chips, person menu or sort selector", () => {
    renderBar();

    expect(screen.getByRole("button", { name: "Search updates" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filter and sort updates" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText("Pinned")).not.toBeInTheDocument();
    expect(screen.queryByText("Newest first")).not.toBeInTheDocument();
    expect(screen.queryByText("Everyone")).not.toBeInTheDocument();
  });

  test("the Search link expands into a field that searches after typing and closes with Escape", () => {
    vi.useFakeTimers();
    const props = renderBar();

    fireEvent.click(screen.getByRole("button", { name: "Search updates" }));
    const input = screen.getByRole("textbox", { name: "Search updates" });
    fireEvent.change(input, { target: { value: "budget" } });
    act(() => vi.advanceTimersByTime(250));
    expect(props.onChange).toHaveBeenCalledWith({ search: "budget" });

    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  test("the filter menu holds the toggles, the person list and the sort order", () => {
    const props = renderBar();

    fireEvent.click(screen.getByRole("button", { name: "Filter and sort updates" }));

    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Mentions me" }));
    expect(props.onChange).toHaveBeenCalledWith({ mentioning_me: true });

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Ben" }));
    expect(props.onChange).toHaveBeenCalledWith({ author_id: "2" });

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Oldest first" }));
    expect(props.onSortChange).toHaveBeenCalledWith("oldest");
  });

  test("active filters show a count badge and the N of M line with Clear", () => {
    const props = renderBar({ filters: { ...default_comment_filters, only_pinned: true }, visible_count: 1, total_count: 3 });

    expect(screen.getByRole("button", { name: "Filter and sort updates, 1 applied" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 of 3 updates");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(props.onClear).toHaveBeenCalledTimes(1);
  });
});
