import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import SlideOverPanel, { DRAWER_PORTAL_HOST_ATTRIBUTE } from "@/components/board/drawer/SlideOverPanel";
import { DOCKED_DRAWER_ATTRIBUTE } from "@/components/board/drawer/useDockedDrawerSpace";
import DashboardGrid from "@/components/dashboard/widgets/DashboardGrid";
import type { DashboardWidget } from "@/types/dashboard";

// Client report: clicking an item's updates bubble in a dashboard Table widget "reloaded the
// whole dashboard" instead of opening the update. The panel was trapped inside the widget
// (a transformed, clipped ancestor), and the grid remounted every widget when the panel
// narrowed the page under its stack breakpoint, losing the open panel with it.

describe("SlideOverPanel on a dashboard", () => {
  test("renders at the window edge, outside a transformed and clipped widget", () => {
    render(
      <div data-testid="widget" style={{ transform: "translate(8px, 8px)", overflow: "hidden" }}>
        <SlideOverPanel is_open is_modal={false} onClose={() => {}} aria_label="Item">
          <p>Body</p>
        </SlideOverPanel>
      </div>
    );
    const dialog = screen.getByRole("dialog");
    expect(screen.getByTestId("widget").contains(dialog)).toBe(false);
    expect(dialog.parentElement).toBe(document.body);
  });

  test("stays inside a full screen overlay that hosts drawers", () => {
    render(
      <div data-testid="overlay" {...{ [DRAWER_PORTAL_HOST_ATTRIBUTE]: "" }}>
        <div style={{ transform: "scale(1)" }}>
          <SlideOverPanel is_open is_modal={false} onClose={() => {}} aria_label="Item">
            <p>Body</p>
          </SlideOverPanel>
        </div>
      </div>
    );
    expect(screen.getByRole("dialog").parentElement).toBe(screen.getByTestId("overlay"));
  });

  test("a floating panel never narrows the page, even on a wide screen", () => {
    window.innerWidth = 1600;
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 640 });
    render(
      <main className="app-shell__main">
        <SlideOverPanel is_open is_modal={false} can_reserve_page_space={false} onClose={() => {}} aria_label="Item">
          <p>Body</p>
        </SlideOverPanel>
      </main>
    );
    expect(document.documentElement.hasAttribute(DOCKED_DRAWER_ATTRIBUTE)).toBe(false);
    expect(screen.getByRole("dialog")).not.toHaveAttribute("data-docked-space");
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 0 });
    window.innerWidth = 1024;
  });
});

describe("DashboardGrid", () => {
  let resize_callbacks: ResizeObserverCallback[] = [];

  beforeEach(() => {
    resize_callbacks = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          resize_callbacks.push(callback);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const resizeGrid = (width: number) =>
    act(() => {
      resize_callbacks.forEach((callback) =>
        callback([{ contentRect: { width, height: 600 } } as ResizeObserverEntry], {} as ResizeObserver)
      );
    });

  test("crossing the stack breakpoint keeps every widget mounted", () => {
    const mounts: Record<number, number> = {};
    const Probe = ({ id }: { id: number }) => {
      useEffect(() => {
        mounts[id] = (mounts[id] ?? 0) + 1;
      }, [id]);
      return <span>Widget {id}</span>;
    };
    const widgets = [
      { id: 1, kind: "table", title: "Table", layout: { x: 0, y: 0, w: 8, h: 8 }, settings: {} },
      { id: 2, kind: "numbers", title: "Total", layout: { x: 8, y: 0, w: 4, h: 4 }, settings: {} },
    ] as DashboardWidget[];

    render(<DashboardGrid widgets={widgets} is_editing={false} onLayoutCommit={() => {}} renderWidget={(widget) => <Probe id={widget.id} />} />);

    resizeGrid(1200);
    expect(screen.getByText("Widget 1")).toBeInTheDocument();
    resizeGrid(600);
    expect(document.querySelector(".dashboard-grid--stacked")).not.toBeNull();
    resizeGrid(1200);
    expect(document.querySelector(".dashboard-grid--stacked")).toBeNull();

    expect(mounts).toEqual({ 1: 1, 2: 1 });
  });
});
