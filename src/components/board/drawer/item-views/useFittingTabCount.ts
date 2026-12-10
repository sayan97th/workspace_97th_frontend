"use client";
import { useLayoutEffect, useState, type RefObject } from "react";

/** Room kept for the "..." button the active tab grows, and the gap before the trailing controls. */
const ACTIVE_TAB_EXTRA_PX = 36;

/**
 * How many tabs of a row fit. The room is `row_ref`'s inner width minus what
 * `trailing_ref` (the "All" and "+" controls) takes. Each tab is measured in
 * `measure_ref`, a hidden copy of the row, so the visible row never jumps
 * while it is measured. Measured again whenever the row resizes or
 * `content_key` (the tab labels and counts) changes. Always at least one.
 */
export function useFittingTabCount(
  row_ref: RefObject<HTMLElement | null>,
  trailing_ref: RefObject<HTMLElement | null>,
  measure_ref: RefObject<HTMLElement | null>,
  content_key: string
): number {
  const [count, setCount] = useState(Number.POSITIVE_INFINITY);

  useLayoutEffect(() => {
    const row = row_ref.current;
    const measure = measure_ref.current;
    if (!row || !measure) return;

    const update = () => {
      // Not laid out yet (hidden, or a test without layout): keep every tab until there is a width to measure.
      if (row.clientWidth === 0) {
        setCount(Number.POSITIVE_INFINITY);
        return;
      }
      const style = window.getComputedStyle(row);
      const inner_width = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const available = inner_width - (trailing_ref.current?.offsetWidth ?? 0) - ACTIVE_TAB_EXTRA_PX;
      const widths = Array.from(measure.children).map((child) => (child as HTMLElement).offsetWidth);
      let used = 0;
      let fitting = 0;
      for (const width of widths) {
        if (used + width > available) break;
        used += width;
        fitting += 1;
      }
      setCount(Math.max(1, fitting));
    };

    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => observer.disconnect();
  }, [row_ref, trailing_ref, measure_ref, content_key]);

  return count;
}
