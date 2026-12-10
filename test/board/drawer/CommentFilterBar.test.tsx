import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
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

  test("no badge and no N of M line while nothing is on", () => {
    renderBar();

    expect(screen.getByRole("button", { name: "Filter and sort updates" })).not.toHaveAttribute("data-active");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
  });

  test("the badge counts menu filters only, a search shows in its own field", () => {
    renderBar({ filters: { ...default_comment_filters, search: "budget", with_files: true } });

    expect(screen.getByRole("button", { name: "Filter and sort updates, 1 applied" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Search updates" })).toHaveValue("budget");
  });

  test("an empty search folds back into the link on blur, a typed one stays open", () => {
    renderBar();

    fireEvent.click(screen.getByRole("button", { name: "Search updates" }));
    const input = screen.getByRole("textbox", { name: "Search updates" });
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "notes" } });
    fireEvent.blur(input);
    expect(screen.getByRole("textbox", { name: "Search updates" })).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  test("closing the search clears the applied query", () => {
    const props = renderBar({ filters: { ...default_comment_filters, search: "budget" } });

    fireEvent.click(screen.getByRole("button", { name: "Close search" }));

    expect(props.onChange).toHaveBeenCalledWith({ search: "" });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  test("Hide resolved shows only once a thread is resolved, with how many", () => {
    renderBar();
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort updates" }));
    expect(screen.queryByRole("menuitemcheckbox", { name: /Hide resolved/ })).not.toBeInTheDocument();
  });

  test("Hide resolved lists the resolved count and toggles", () => {
    const props = renderBar({ resolved_count: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort updates" }));

    const option = screen.getByRole("menuitemcheckbox", { name: "Hide resolved (2)" });
    fireEvent.click(option);
    expect(props.onChange).toHaveBeenCalledWith({ only_unresolved: true });
  });

  test("the Person section only shows when more than one person wrote in the thread", () => {
    renderBar({ authors: [{ id: "1", name: "Ana" }] });
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort updates" }));

    expect(screen.queryByText("Person")).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitemradio", { name: "Everyone" })).not.toBeInTheDocument();
  });

  test("the menu marks what is on: checked toggles, the picked person and the current order", () => {
    renderBar({ filters: { ...default_comment_filters, only_bookmarked: true, author_id: "1" }, sort_order: "oldest" });
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort updates, 2 applied" }));

    expect(screen.getByRole("menuitemcheckbox", { name: "Bookmarked" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemcheckbox", { name: "Pinned" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("menuitemradio", { name: "Ana" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("menuitemradio", { name: "Everyone" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("menuitemradio", { name: "Oldest first" })).toHaveAttribute("aria-checked", "true");
  });

  test("Everyone clears the person and the menu Clear resets every filter", () => {
    const props = renderBar({ filters: { ...default_comment_filters, author_id: "2", mentioning_me: true } });
    fireEvent.click(screen.getByRole("button", { name: "Filter and sort updates, 2 applied" }));

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Everyone" }));
    expect(props.onChange).toHaveBeenCalledWith({ author_id: null });

    const menu = screen.getByRole("menu", { name: "Filter and sort updates" });
    fireEvent.click(within(menu).getByRole("button", { name: "Clear" }));
    expect(props.onClear).toHaveBeenCalledTimes(1);
  });

  test("the menu closes on Escape", () => {
    renderBar();
    const trigger = screen.getByRole("button", { name: "Filter and sort updates" });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});
