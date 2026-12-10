import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useFittingTabCount } from "@/components/board/drawer/item-views/useFittingTabCount";

// How many item drawer tabs fit the row. jsdom has no layout, so every width is stubbed.

const ACTIVE_TAB_EXTRA_PX = 36;

const sized = (element: HTMLElement, sizes: { clientWidth?: number; offsetWidth?: number }) => {
  for (const [key, value] of Object.entries(sizes)) Object.defineProperty(element, key, { configurable: true, value });
  return element;
};

const buildRow = ({ row_width, padding = 0, trailing_width, tab_widths }: { row_width: number; padding?: number; trailing_width: number; tab_widths: number[] }) => {
  const row = sized(document.createElement("nav"), { clientWidth: row_width });
  row.style.paddingLeft = `${padding}px`;
  row.style.paddingRight = `${padding}px`;
  const trailing = sized(document.createElement("div"), { offsetWidth: trailing_width });
  const measure = document.createElement("div");
  for (const width of tab_widths) measure.appendChild(sized(document.createElement("span"), { offsetWidth: width }));
  return { row_ref: { current: row }, trailing_ref: { current: trailing }, measure_ref: { current: measure }, row };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useFittingTabCount", () => {
  it("counts the tabs that fit beside the trailing controls, keeping room for the active tab's menu", () => {
    // 500 - 2 * 10 padding - 100 trailing - 36 = 344: two 150px tabs fit, a third does not.
    const { row_ref, trailing_ref, measure_ref } = buildRow({ row_width: 500, padding: 10, trailing_width: 100, tab_widths: [150, 150, 150] });
    const { result } = renderHook(() => useFittingTabCount(row_ref, trailing_ref, measure_ref, "a"));
    expect(result.current).toBe(2);
  });

  it("fits a tab that ends exactly at the edge", () => {
    const { row_ref, trailing_ref, measure_ref } = buildRow({ row_width: 300 + ACTIVE_TAB_EXTRA_PX, trailing_width: 0, tab_widths: [100, 200, 1] });
    const { result } = renderHook(() => useFittingTabCount(row_ref, trailing_ref, measure_ref, "a"));
    expect(result.current).toBe(2);
  });

  it("keeps every tab when all of them fit", () => {
    const { row_ref, trailing_ref, measure_ref } = buildRow({ row_width: 1200, trailing_width: 120, tab_widths: [90, 120, 80, 110] });
    const { result } = renderHook(() => useFittingTabCount(row_ref, trailing_ref, measure_ref, "a"));
    expect(result.current).toBe(4);
  });

  it("always keeps at least one tab, even on a very narrow phone", () => {
    const { row_ref, trailing_ref, measure_ref } = buildRow({ row_width: 120, trailing_width: 100, tab_widths: [140, 120] });
    const { result } = renderHook(() => useFittingTabCount(row_ref, trailing_ref, measure_ref, "a"));
    expect(result.current).toBe(1);
  });

  it("keeps every tab while the row has no width yet", () => {
    const { row_ref, trailing_ref, measure_ref } = buildRow({ row_width: 0, trailing_width: 100, tab_widths: [150, 150] });
    const { result } = renderHook(() => useFittingTabCount(row_ref, trailing_ref, measure_ref, "a"));
    expect(result.current).toBe(Number.POSITIVE_INFINITY);
  });

  it("measures again when the drawer resizes", () => {
    let resize_callback: () => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resize_callback = callback;
        }
        observe() {}
        disconnect = disconnect;
      }
    );
    const { row_ref, trailing_ref, measure_ref, row } = buildRow({ row_width: 1000, trailing_width: 100, tab_widths: [200, 200, 200] });
    const { result, unmount } = renderHook(() => useFittingTabCount(row_ref, trailing_ref, measure_ref, "a"));
    expect(result.current).toBe(3);

    // The drawer narrows to a phone width.
    sized(row, { clientWidth: 375 });
    act(() => resize_callback());
    expect(result.current).toBe(1);

    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it("measures again when the tab labels change", () => {
    const { row_ref, trailing_ref, measure_ref } = buildRow({ row_width: 600, trailing_width: 100, tab_widths: [150, 150, 150] });
    const { result, rerender } = renderHook(({ content_key }) => useFittingTabCount(row_ref, trailing_ref, measure_ref, content_key), { initialProps: { content_key: "a" } });
    expect(result.current).toBe(3);

    sized(measure_ref.current.children[0] as HTMLElement, { offsetWidth: 300 });
    rerender({ content_key: "b" });
    expect(result.current).toBe(2);
  });
});
