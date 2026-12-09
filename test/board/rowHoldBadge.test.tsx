import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render } from "@testing-library/react";
import { RowHoldBadge, RowHoldTimerLine } from "@/components/board/row-hold/RowHoldBadge";
import type { RowHoldBadgeState } from "@/components/board/row-hold/RowHoldContext";

const NOW = new Date("2026-12-07T12:00:00Z").getTime();

const holdOf = (
  kind: RowHoldBadgeState["kind"],
  { duration_ms = 8000, remaining_ms = 6000, is_paused = false }: { duration_ms?: number; remaining_ms?: number; is_paused?: boolean } = {}
): RowHoldBadgeState => ({
  kind,
  entry: {
    reason: "created",
    group_key: null,
    index: null,
    duration_ms,
    expires_at: NOW + remaining_ms,
    paused_remaining_ms: is_paused ? remaining_ms : null,
    is_pinned: false,
  },
});

const timerOf = (container: HTMLElement) => container.querySelector<HTMLElement>(".row-hold-timer")!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("RowHoldBadge", () => {
  test("names why the row is waiting, with a tooltip", () => {
    const { container, rerender } = render(<RowHoldBadge hold={holdOf("filter")} />);
    const badge = container.querySelector<HTMLElement>(".row-hold-badge")!;
    expect(badge.textContent).toBe("Filtered out");
    expect(badge.dataset.kind).toBe("filter");
    expect(badge.getAttribute("role")).toBe("status");
    expect(badge.title).toContain("hover or Keep to hold it");

    rerender(<RowHoldBadge hold={holdOf("move")} />);
    expect(container.querySelector(".row-hold-badge")!.textContent).toBe("Moving");
  });

  test("is marked paused only while its hold is paused", () => {
    const { container, rerender } = render(<RowHoldBadge hold={holdOf("filter")} />);
    expect(container.querySelector(".row-hold-badge")!.hasAttribute("data-paused")).toBe(false);
    rerender(<RowHoldBadge hold={holdOf("filter", { is_paused: true })} />);
    expect(container.querySelector(".row-hold-badge")!.hasAttribute("data-paused")).toBe(true);
  });

  test("copy has no em dash", () => {
    for (const kind of ["filter", "move"] as const) {
      const { container } = render(<RowHoldBadge hold={holdOf(kind)} />);
      const badge = container.querySelector<HTMLElement>(".row-hold-badge")!;
      expect(`${badge.textContent} ${badge.title}`).not.toContain("—");
    }
  });
});

describe("RowHoldTimerLine", () => {
  test("starts the countdown as far along as the hold already is", () => {
    const { container } = render(<RowHoldTimerLine hold={holdOf("filter", { duration_ms: 8000, remaining_ms: 6000 })} />);
    const timer = timerOf(container);
    expect(timer.style.getPropertyValue("--row-hold-duration")).toBe("8000ms");
    expect(timer.style.getPropertyValue("--row-hold-delay")).toBe("-2000ms");
    // The fade starts 320 ms before the row leaves.
    expect(timer.style.getPropertyValue("--row-hold-exit-delay")).toBe("5680ms");
  });

  test("a paused hold reads its frozen time left, not the clock", () => {
    const hold = holdOf("filter", { duration_ms: 8000, remaining_ms: 3000, is_paused: true });
    vi.setSystemTime(NOW + 60_000);
    const { container } = render(<RowHoldTimerLine hold={hold} />);
    expect(timerOf(container).style.getPropertyValue("--row-hold-delay")).toBe("-5000ms");
    expect(timerOf(container).hasAttribute("data-paused")).toBe(true);
  });

  test("an overdue hold never gets a positive delay or a negative fade delay", () => {
    const { container } = render(<RowHoldTimerLine hold={holdOf("filter", { duration_ms: 2000, remaining_ms: -500 })} />);
    expect(timerOf(container).style.getPropertyValue("--row-hold-delay")).toBe("-2000ms");
    expect(timerOf(container).style.getPropertyValue("--row-hold-exit-delay")).toBe("0ms");
  });

  test("only a row about to be filtered out fades", () => {
    const filter = render(<RowHoldTimerLine hold={holdOf("filter")} />);
    expect(filter.container.querySelector(".row-hold-timer__veil")).not.toBeNull();
    const move = render(<RowHoldTimerLine hold={holdOf("move")} />);
    expect(move.container.querySelector(".row-hold-timer__veil")).toBeNull();
    expect(move.container.querySelector(".row-hold-timer__line")).not.toBeNull();
  });

  test("restarts its animation when the hold is extended", () => {
    const { container, rerender } = render(<RowHoldTimerLine hold={holdOf("move", { remaining_ms: 1000 })} />);
    const first = timerOf(container);
    rerender(<RowHoldTimerLine hold={holdOf("move", { remaining_ms: 2000 })} />);
    expect(timerOf(container)).not.toBe(first);
  });
});
