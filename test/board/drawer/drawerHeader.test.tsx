import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import BoardDrawerHeader, { normalizeTitleText } from "@/components/board/drawer/BoardDrawerHeader";

// The heading shared by every board drawer. The item drawer uses the large "page" title with
// the close button first and a compact bottom, like monday.com's item panel.

const renderHeader = (props: Partial<React.ComponentProps<typeof BoardDrawerHeader>> = {}) => {
  const onClose = vi.fn();
  const result = render(<BoardDrawerHeader title="Item" onClose={onClose} close_label="Close item" {...props} />);
  return { ...result, onClose };
};

describe("normalizeTitleText", () => {
  it.each([
    ["folds blank lines into one line break", "Browser width bug\n\n\nTesting", "Browser width bug\nTesting"],
    ["folds lines that only hold spaces or tabs", "First\n  \t \nSecond", "First\nSecond"],
    ["keeps single line breaks", "First\nSecond\nThird", "First\nSecond\nThird"],
    ["reads Windows line breaks as plain ones", "First\r\n\r\nSecond\r\nThird", "First\nSecond\nThird"],
    ["trims leading and trailing blank lines", "\n\n  Title  \n\n", "Title"],
    ["leaves a one line name alone", "Ship the theme updates", "Ship the theme updates"],
  ])("%s", (_case, input, expected) => {
    expect(normalizeTitleText(input)).toBe(expected);
  });
});

describe("BoardDrawerHeader title", () => {
  it("shows the folded text and keeps it in the tooltip", () => {
    renderHeader({ title: "Browser width bug\n\n\nTesting", title_size: "page" });
    const heading = screen.getByRole("heading");
    expect(heading.textContent).toBe("Browser width bug\nTesting");
    expect(heading).toHaveAttribute("title", "Browser width bug\nTesting");
  });

  it.each([
    [70, "short"],
    [71, "medium"],
    [140, "medium"],
    [141, "long"],
  ])("a page title of %i characters is %s", (length, tier) => {
    renderHeader({ title: "a".repeat(length), title_size: "page" });
    expect(screen.getByRole("heading")).toHaveAttribute("data-length", tier);
  });

  it("measures the length after folding, so blank lines never bump the tier", () => {
    renderHeader({ title: `${"a".repeat(35)}\n\n\n\n\n\n${"b".repeat(34)}`, title_size: "page" });
    expect(screen.getByRole("heading")).toHaveAttribute("data-length", "short");
  });

  it("a dialog title has no length tier and uses the dialog size", () => {
    renderHeader({ title: "a".repeat(200), title_size: "dialog" });
    const heading = screen.getByRole("heading");
    expect(heading).not.toHaveAttribute("data-length");
    expect(heading).toHaveClass("text-dialog-title");
  });

  it("renders a node title as given, with no tooltip or tier", () => {
    renderHeader({ title: <span data-testid="custom-title">Custom</span>, title_size: "page" });
    const heading = screen.getByRole("heading");
    expect(screen.getByTestId("custom-title")).toBeInTheDocument();
    expect(heading).not.toHaveAttribute("title");
    expect(heading).not.toHaveAttribute("data-length");
    expect(heading).not.toHaveAttribute("data-clamped");
  });

  it("links the heading to the given id", () => {
    renderHeader({ title_id: "drawer-title" });
    expect(screen.getByRole("heading")).toHaveAttribute("id", "drawer-title");
  });
});

describe("BoardDrawerHeader Show more", () => {
  let scroll_height = 0;

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      }
    );
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(() => scroll_height);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => 96);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("offers no toggle while the title fits", () => {
    scroll_height = 96;
    renderHeader({ title: "Short name", title_size: "page" });
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading")).toHaveAttribute("data-clamped");
  });

  it("expands and collapses a title that overflows", () => {
    scroll_height = 300;
    renderHeader({ title: "Long name", title_size: "page" });

    const toggle = screen.getByRole("button", { name: "Show more" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("heading")).not.toHaveAttribute("data-clamped");

    fireEvent.click(screen.getByRole("button", { name: "Show less" }));
    expect(screen.getByRole("heading")).toHaveAttribute("data-clamped");
  });

  it("starts collapsed again when another item opens", () => {
    scroll_height = 300;
    const { rerender, onClose } = renderHeader({ title: "First item", title_size: "page" });
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(screen.getByRole("heading")).not.toHaveAttribute("data-clamped");

    rerender(<BoardDrawerHeader title="Second item" title_size="page" onClose={onClose} close_label="Close item" />);
    expect(screen.getByRole("heading")).toHaveAttribute("data-clamped");
    expect(screen.getByRole("button", { name: "Show more" })).toBeInTheDocument();
  });
});

describe("BoardDrawerHeader layout", () => {
  it("renders no eyebrow line unless one is given", () => {
    const { container } = renderHeader();
    expect(container.querySelector(".board-drawer__eyebrow")).toBeNull();
  });

  it("renders the eyebrow line when a drawer passes one", () => {
    renderHeader({ eyebrow: <span>Workspace · Board</span> });
    expect(screen.getByText("Workspace · Board").closest(".board-drawer__eyebrow")).not.toBeNull();
  });

  it("marks the compact and bordered variants only when asked", () => {
    const { container, rerender, onClose } = renderHeader();
    const header = () => container.querySelector(".board-drawer__header");
    expect(header()).not.toHaveAttribute("data-compact");
    expect(header()).not.toHaveAttribute("data-bordered");

    rerender(<BoardDrawerHeader title="Item" is_compact is_bordered onClose={onClose} close_label="Close item" />);
    expect(header()).toHaveAttribute("data-compact");
    expect(header()).toHaveAttribute("data-bordered");
  });

  it("puts the close button before the title in the item drawer", () => {
    const { container, onClose } = renderHeader({ close_position: "start", actions: <button type="button">Share</button> });
    const close_button = screen.getByRole("button", { name: "Close item" });
    const heading = screen.getByRole("heading");
    expect(close_button.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll(".board-drawer__actions")).toHaveLength(2);

    fireEvent.click(close_button);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("puts the close button after the actions in the smaller drawers", () => {
    renderHeader({ close_position: "end", actions: <button type="button">Share</button> });
    const share_button = screen.getByRole("button", { name: "Share" });
    const close_button = screen.getByRole("button", { name: "Close item" });
    expect(share_button.compareDocumentPosition(close_button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("heading").compareDocumentPosition(close_button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
