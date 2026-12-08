import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { PendingMoveBadge, PendingMoveProvider, PendingMoveTimerLine, usePendingMove } from "@/components/board/automations/pending-move/PendingMoveBadge";
import type { PendingAutomationMove } from "@/components/board/automations/pending-move/usePendingAutomationMoves";

// The "Moving to Completed 3s" pill next to the item name, and the line under the row.

const NOW = new Date("2026-12-08T12:00:00Z").getTime();

const move = (patch: Partial<PendingAutomationMove> = {}): PendingAutomationMove => ({
  delayed_run_id: 1,
  run_uuid: "run-1",
  item_id: 42,
  automation_name: null,
  target_group_name: "Completed",
  target_group_color: "#00c875",
  started_at: NOW,
  run_at: NOW + 3000,
  is_own: true,
  ...patch,
});

/** Lets the countdown re-render between its 250 ms ticks, the way the browser does. */
const tick = (ms: number) => {
  for (let elapsed = 0; elapsed < ms; elapsed += 250) {
    act(() => {
      vi.advanceTimersByTime(250);
    });
  }
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("PendingMoveBadge", () => {
  test("names the destination group and counts down to the move", () => {
    render(<PendingMoveBadge move={move()} />);
    const badge = screen.getByRole("status");

    expect(badge.querySelector(".pending-move-badge__label")?.textContent).toBe("Completed");
    expect(badge.querySelector(".pending-move-badge__count")?.textContent).toBe("3s");
    expect(badge.getAttribute("title")).toBe("moves to Completed in 3s");

    tick(1000);
    expect(badge.querySelector(".pending-move-badge__count")?.textContent).toBe("2s");

    tick(2000);
    expect(badge.querySelector(".pending-move-badge__count")?.textContent).toBe("now");
    expect(badge.getAttribute("title")).toBe("moves to Completed");
  });

  test("uses the group color, and the accent when the group has none", () => {
    const { rerender } = render(<PendingMoveBadge move={move()} />);
    expect(screen.getByRole("status").style.getPropertyValue("--pending-move-color")).toBe("#00c875");

    rerender(<PendingMoveBadge move={move({ target_group_color: null })} />);
    expect(screen.getByRole("status").style.getPropertyValue("--pending-move-color")).toBe("var(--color-boardtree-accent)");
  });

  test("the tooltip names the automation when it has a name", () => {
    render(<PendingMoveBadge move={move({ automation_name: "Done to Completed" })} />);
    expect(screen.getByRole("status").getAttribute("title")).toBe("Done to Completed: moves to Completed in 3s");
  });

  test("a pill shown late starts its countdown where the wait already is", () => {
    vi.setSystemTime(NOW + 1000);
    render(<PendingMoveBadge move={move()} />);
    expect(screen.getByRole("status").querySelector(".pending-move-badge__count")?.textContent).toBe("2s");
  });
});

describe("PendingMoveTimerLine", () => {
  test("runs for the length of the wait, already as far along as the wait is", () => {
    vi.setSystemTime(NOW + 1200);
    const { container } = render(<PendingMoveTimerLine move={move()} />);
    const timer = container.querySelector<HTMLElement>(".pending-move-timer")!;

    expect(timer.style.getPropertyValue("--pending-move-duration")).toBe("3000ms");
    expect(timer.style.getPropertyValue("--pending-move-delay")).toBe("-1200ms");
    expect(timer.querySelector(".pending-move-timer__line")).not.toBeNull();
    expect(timer.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("usePendingMove", () => {
  const Probe = ({ row_id }: { row_id: string }) => {
    const pending = usePendingMove(row_id);
    return <span data-testid={`probe-${row_id}`}>{pending ? pending.target_group_name : "none"}</span>;
  };

  test("reads the row's move from the provider, none outside one", () => {
    render(
      <>
        <PendingMoveProvider value={{ "42": move() }}>
          <Probe row_id="42" />
          <Probe row_id="7" />
        </PendingMoveProvider>
        <Probe row_id="99" />
      </>
    );

    expect(screen.getByTestId("probe-42").textContent).toBe("Completed");
    expect(screen.getByTestId("probe-7").textContent).toBe("none");
    expect(screen.getByTestId("probe-99").textContent).toBe("none");
  });
});
