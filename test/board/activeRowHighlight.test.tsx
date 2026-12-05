import { describe, expect, test, vi } from "vitest";
import { useRef } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import SlideOverPanel from "@/components/board/drawer/SlideOverPanel";
import { ActiveRowContext } from "@/components/board/table/activeRow";
import { useActiveRowHighlight } from "@/components/board/table/rows/useActiveRowHighlight";

describe("SlideOverPanel", () => {
  test("modal by default, the backdrop closes it", () => {
    const onClose = vi.fn();
    const { container } = render(
      <SlideOverPanel is_open onClose={onClose} aria_label="Item">
        <p>Body</p>
      </SlideOverPanel>
    );
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
    const backdrop = container.querySelector(".board-drawer-backdrop");
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop as Element);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("docked (is_modal false) has no backdrop and leaves the page usable", () => {
    const onClose = vi.fn();
    const { container } = render(
      <>
        <button type="button">Other item</button>
        <SlideOverPanel is_open is_modal={false} onClose={onClose} aria_label="Item">
          <p>Body</p>
        </SlideOverPanel>
      </>
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "false");
    expect(dialog).toHaveAttribute("data-docked", "true");
    expect(container.querySelector(".board-drawer-backdrop")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Other item" }));
    expect(onClose).not.toHaveBeenCalled();
  });
});

function Row({ node_id }: { node_id: string }) {
  const anchor_ref = useRef<HTMLDivElement>(null);
  const is_active = useActiveRowHighlight(node_id, anchor_ref);
  return (
    <div ref={anchor_ref} data-testid={`row-${node_id}`} data-row-active={is_active || undefined}>
      {node_id}
    </div>
  );
}

const renderRows = (active_row_id: string | null) => (
  <ActiveRowContext.Provider value={active_row_id}>
    <Row node_id="1" />
    <Row node_id="2" />
  </ActiveRowContext.Provider>
);

describe("useActiveRowHighlight", () => {
  test("marks only the row open in the drawer, and follows a switch", () => {
    const { rerender } = render(renderRows("2"));
    expect(screen.getByTestId("row-1")).not.toHaveAttribute("data-row-active");
    expect(screen.getByTestId("row-2")).toHaveAttribute("data-row-active", "true");

    rerender(renderRows("1"));
    expect(screen.getByTestId("row-1")).toHaveAttribute("data-row-active", "true");
    expect(screen.getByTestId("row-2")).not.toHaveAttribute("data-row-active");

    rerender(renderRows(null));
    expect(screen.getByTestId("row-1")).not.toHaveAttribute("data-row-active");
  });

  test("scrolls the newly active row into view", async () => {
    const scroll_spy = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    render(renderRows("2"));
    await waitFor(() => expect(scroll_spy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" }));
    expect(scroll_spy.mock.contexts[0]).toBe(screen.getByTestId("row-2"));
    scroll_spy.mockRestore();
  });
});
