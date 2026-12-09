import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { RowHoldBadge, RowHoldTimerLine } from "@/components/board/row-hold/RowHoldBadge";
import { RowHoldProvider, type RowHoldBadgeState, type RowHoldContextValue } from "@/components/board/row-hold/RowHoldContext";

const NOW = new Date("2026-12-07T12:00:00Z").getTime();

const holdOf = (
  kind: RowHoldBadgeState["kind"],
  {
    duration_ms = 8000,
    remaining_ms = 6000,
    is_paused = false,
    is_pinned = false,
  }: { duration_ms?: number; remaining_ms?: number; is_paused?: boolean; is_pinned?: boolean } = {}
): RowHoldBadgeState => ({
  kind,
  entry: {
    reason: "created",
    group_key: null,
    index: null,
    duration_ms,
    expires_at: NOW + remaining_ms,
    paused_remaining_ms: is_paused || is_pinned ? remaining_ms : null,
    is_pinned,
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

describe("RowHoldBadge Keep pin", () => {
  const controlsOf = (): RowHoldContextValue => ({
    badges: {},
    pauseRow: vi.fn(),
    resumeRow: vi.fn(),
    pinRow: vi.fn(),
    unpinRow: vi.fn(),
  });
  const renderBadge = (hold: RowHoldBadgeState, controls: RowHoldContextValue | null, row_id: string | null = "9") => {
    const badge = <RowHoldBadge row_id={row_id ?? undefined} hold={hold} />;
    return render(controls ? <RowHoldProvider value={controls}>{badge}</RowHoldProvider> : badge);
  };
  const pinOf = (container: HTMLElement) => container.querySelector<HTMLButtonElement>(".row-hold-badge__pin");

  test("only a row about to be filtered out, on a board that holds rows, offers Keep", () => {
    expect(pinOf(renderBadge(holdOf("filter"), controlsOf()).container)).not.toBeNull();
    expect(pinOf(renderBadge(holdOf("move"), controlsOf()).container)).toBeNull();
    expect(pinOf(renderBadge(holdOf("filter"), null).container)).toBeNull();
    expect(pinOf(renderBadge(holdOf("filter"), controlsOf(), null).container)).toBeNull();
  });

  test("Keep pins the row, a kept row releases it", () => {
    const controls = controlsOf();
    const { container, rerender } = renderBadge(holdOf("filter"), controls);
    fireEvent.click(pinOf(container)!);
    expect(controls.pinRow).toHaveBeenCalledWith("9");

    rerender(
      <RowHoldProvider value={controls}>
        <RowHoldBadge row_id="9" hold={holdOf("filter", { is_pinned: true })} />
      </RowHoldProvider>
    );
    expect(pinOf(container)!.getAttribute("aria-pressed")).toBe("true");
    expect(pinOf(container)!.getAttribute("aria-label")).toBe("Release");
    fireEvent.click(pinOf(container)!);
    expect(controls.unpinRow).toHaveBeenCalledWith("9");
    expect(controls.pinRow).toHaveBeenCalledTimes(1);
  });

  test("a kept row reads Kept, is marked pinned and never looks paused", () => {
    const { container } = renderBadge(holdOf("filter", { is_pinned: true }), controlsOf());
    const badge = container.querySelector<HTMLElement>(".row-hold-badge")!;
    expect(badge.querySelector(".row-hold-badge__label")!.textContent).toBe("Kept");
    expect(badge.hasAttribute("data-pinned")).toBe(true);
    expect(badge.hasAttribute("data-paused")).toBe(false);
    expect(badge.title).toBe("Stays visible until it matches the filters.");
    // The kept pill is just the icon, no "Keep" text.
    expect(pinOf(container)!.textContent).toBe("");
  });

  test("a Keep click never reaches the row", () => {
    const on_row_click = vi.fn();
    const on_row_mouse_down = vi.fn();
    const { container } = render(
      <div onClick={on_row_click} onMouseDown={on_row_mouse_down} onDoubleClick={on_row_click}>
        <RowHoldProvider value={controlsOf()}>
          <RowHoldBadge row_id="9" hold={holdOf("filter")} />
        </RowHoldProvider>
      </div>
    );
    fireEvent.mouseDown(pinOf(container)!);
    fireEvent.click(pinOf(container)!);
    fireEvent.doubleClick(pinOf(container)!);
    expect(on_row_click).not.toHaveBeenCalled();
    expect(on_row_mouse_down).not.toHaveBeenCalled();
  });

  test("Keep copy has no em dash", () => {
    for (const is_pinned of [false, true]) {
      const { container } = renderBadge(holdOf("filter", { is_pinned }), controlsOf());
      const badge = container.querySelector<HTMLElement>(".row-hold-badge")!;
      const pin = pinOf(container)!;
      expect(`${badge.textContent} ${badge.title} ${pin.title} ${pin.getAttribute("aria-label")}`).not.toContain("—");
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

  test("a kept row's timer is marked pinned and keeps no countdown running", () => {
    const { container } = render(<RowHoldTimerLine hold={holdOf("filter", { is_pinned: true })} />);
    expect(timerOf(container).hasAttribute("data-pinned")).toBe(true);
    expect(timerOf(container).hasAttribute("data-paused")).toBe(true);
    const running = render(<RowHoldTimerLine hold={holdOf("filter")} />);
    expect(timerOf(running.container).hasAttribute("data-pinned")).toBe(false);
  });
});
