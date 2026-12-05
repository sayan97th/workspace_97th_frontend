import { afterEach, describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import SlideOverPanel from "@/components/board/drawer/SlideOverPanel";
import {
  DOCKED_DRAWER_ATTRIBUTE,
  DOCKED_DRAWER_WIDTH_VARIABLE,
  MIN_BOARD_WIDTH_BESIDE_DRAWER,
  fitsBesidePage,
} from "@/components/board/drawer/useDockedDrawerSpace";

const DRAWER_WIDTH = 640;

function setDrawerWidth(width: number) {
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => width });
}

function renderInPage(props: { is_open: boolean; is_modal?: boolean; is_expanded?: boolean }) {
  return render(
    <main className="app-shell__main">
      <SlideOverPanel is_open={props.is_open} is_modal={props.is_modal ?? false} is_expanded={props.is_expanded} onClose={() => {}} aria_label="Item">
        <p>Body</p>
      </SlideOverPanel>
    </main>
  );
}

const root_el = document.documentElement;

afterEach(() => {
  setDrawerWidth(0);
  window.innerWidth = 1024;
});

describe("fitsBesidePage", () => {
  test("needs room for a usable board beside the drawer", () => {
    expect(fitsBesidePage(1600, 260, DRAWER_WIDTH)).toBe(true);
    expect(fitsBesidePage(260 + DRAWER_WIDTH + MIN_BOARD_WIDTH_BESIDE_DRAWER, 260, DRAWER_WIDTH)).toBe(true);
    expect(fitsBesidePage(260 + DRAWER_WIDTH + MIN_BOARD_WIDTH_BESIDE_DRAWER - 1, 260, DRAWER_WIDTH)).toBe(false);
    expect(fitsBesidePage(1600, 0, 0)).toBe(false);
  });
});

describe("useDockedDrawerSpace", () => {
  test("a docked drawer on a wide screen reserves its width on the page", () => {
    window.innerWidth = 1600;
    setDrawerWidth(DRAWER_WIDTH);
    const { unmount } = renderInPage({ is_open: true });

    expect(root_el.hasAttribute(DOCKED_DRAWER_ATTRIBUTE)).toBe(true);
    expect(root_el.style.getPropertyValue(DOCKED_DRAWER_WIDTH_VARIABLE)).toBe(`${DRAWER_WIDTH}px`);
    expect(screen.getByRole("dialog")).toHaveAttribute("data-docked-space", "true");

    unmount();
    expect(root_el.hasAttribute(DOCKED_DRAWER_ATTRIBUTE)).toBe(false);
    expect(root_el.style.getPropertyValue(DOCKED_DRAWER_WIDTH_VARIABLE)).toBe("");
  });

  test("a narrow screen keeps the drawer floating over the board", () => {
    window.innerWidth = 900;
    setDrawerWidth(DRAWER_WIDTH);
    renderInPage({ is_open: true });

    expect(root_el.hasAttribute(DOCKED_DRAWER_ATTRIBUTE)).toBe(false);
    expect(screen.getByRole("dialog")).not.toHaveAttribute("data-docked-space");
  });

  test("a modal or expanded drawer reserves nothing", () => {
    window.innerWidth = 1600;
    setDrawerWidth(DRAWER_WIDTH);
    renderInPage({ is_open: true, is_modal: true, is_expanded: true });

    expect(root_el.hasAttribute(DOCKED_DRAWER_ATTRIBUTE)).toBe(false);
  });

  test("closing the drawer gives the space back", () => {
    window.innerWidth = 1600;
    setDrawerWidth(DRAWER_WIDTH);
    const { rerender } = renderInPage({ is_open: true });
    expect(root_el.hasAttribute(DOCKED_DRAWER_ATTRIBUTE)).toBe(true);

    rerender(
      <main className="app-shell__main">
        <SlideOverPanel is_open={false} is_modal={false} onClose={() => {}} aria_label="Item">
          <p>Body</p>
        </SlideOverPanel>
      </main>
    );
    expect(root_el.hasAttribute(DOCKED_DRAWER_ATTRIBUTE)).toBe(false);
  });
});
