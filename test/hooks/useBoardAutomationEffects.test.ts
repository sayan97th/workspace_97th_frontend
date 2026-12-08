import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { AutomationRunLine, AutomationScheduledRun, BoardAutomationEffect, BoardAutomationsRanEvent } from "@/types/automation-effects";

// How the board learns about a "wait, then move" run: the viewer's own response, and the
// `board_automations_ran` socket event for everyone else and for the move once the wait is over.

const socket = vi.hoisted(() => ({ handler: null as null | ((event: unknown) => void), channel: "" }));
const auth = vi.hoisted(() => ({ user: { id: 57 } as { id: number } | null }));

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock("@/lib/api-client", () => ({ getToken: () => "token" }));
vi.mock("@/lib/echo", () => ({
  listenOnPrivateChannel: (_token: string, channel: string, _event: string, handler: (event: unknown) => void) => {
    socket.channel = channel;
    socket.handler = handler;
    return () => {
      socket.handler = null;
    };
  },
}));

import { useBoardAutomationEffects } from "@/hooks/useBoardAutomationEffects";
import { publishAutomationEffectsFromResponse } from "@/lib/automation-effects";

const BOARD_ID = 4487;

const scheduled = (patch: Partial<AutomationScheduledRun> = {}): AutomationScheduledRun => ({
  delayed_run_id: 1,
  run_uuid: "run-1",
  automation_id: 5,
  automation_name: null,
  board_id: BOARD_ID,
  item_id: 42,
  action_type: "move_to_group",
  target_group_id: 101,
  target_group_name: "Completed",
  target_group_color: "#00c875",
  started_at: "2026-12-08T10:00:00+00:00",
  run_at: "2026-12-08T10:00:03+00:00",
  ...patch,
});

const moveLine: AutomationRunLine = {
  run_log_id: 9,
  run_uuid: "run-1",
  automation_id: 5,
  automation_name: null,
  board_id: BOARD_ID,
  item_id: 42,
  item_name: "Launch page",
  action_type: "move_to_group",
  status: "success",
  message: 'Moved the item to "Completed".',
  ran_at: "2026-12-08T10:00:03+00:00",
};

const socketEvent = (patch: Partial<BoardAutomationsRanEvent> = {}): BoardAutomationsRanEvent => ({
  board_id: BOARD_ID,
  broadcast_id: `broadcast-${Math.random()}`,
  actor_id: 57,
  item_ids: [42],
  needs_structure_refresh: false,
  runs: [moveLine],
  ...patch,
});

const listen = () => {
  const effects: BoardAutomationEffect[] = [];
  renderHook(() => useBoardAutomationEffects(BOARD_ID, (effect) => effects.push(effect)));
  return effects;
};

beforeEach(() => {
  vi.useFakeTimers();
  auth.user = { id: 57 };
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useBoardAutomationEffects with waiting moves", () => {
  test("listens on the board's private automations channel", () => {
    listen();
    expect(socket.channel).toBe(`board-automations.${BOARD_ID}`);
  });

  test("a response announcing a move reaches the board with its scheduled run", () => {
    const effects = listen();
    act(() => {
      publishAutomationEffectsFromResponse({
        automation_effects: { boards: [{ board_id: BOARD_ID, item_ids: [], needs_structure_refresh: false }], runs: [], scheduled: [scheduled()], cancelled: [], broadcast_ids: [] },
      });
      vi.advanceTimersByTime(100);
    });

    expect(effects).toHaveLength(1);
    expect(effects[0]).toMatchObject({ source: "self", scheduled: [scheduled()], cancelled: [] });
  });

  test("a response with only a cancelled run still reaches the board", () => {
    const effects = listen();
    act(() => {
      publishAutomationEffectsFromResponse({
        automation_effects: { boards: [], runs: [], cancelled: [{ board_id: BOARD_ID, delayed_run_id: 1, item_id: 42 }], broadcast_ids: [] },
      });
      vi.advanceTimersByTime(100);
    });

    expect(effects[0].cancelled).toEqual([{ board_id: BOARD_ID, delayed_run_id: 1, item_id: 42 }]);
    expect(effects[0].scheduled).toEqual([]);
  });

  test("effects of other boards are ignored", () => {
    const effects = listen();
    act(() => {
      publishAutomationEffectsFromResponse({
        automation_effects: { boards: [], runs: [], scheduled: [scheduled({ board_id: 1 })], cancelled: [], broadcast_ids: [] },
      });
      vi.advanceTimersByTime(100);
    });
    expect(effects).toHaveLength(0);
  });

  test("the viewer's own move that lands after the wait applies at once", () => {
    const effects = listen();
    act(() => {
      socket.handler?.(socketEvent({ is_detached: true }));
      vi.advanceTimersByTime(100);
    });

    expect(effects).toHaveLength(1);
    expect(effects[0]).toMatchObject({ source: "others", item_ids: [42], runs: [moveLine] });
  });

  test("the viewer's own socket echo still waits for the response that carries it", () => {
    const effects = listen();
    act(() => {
      socket.handler?.(socketEvent());
      vi.advanceTimersByTime(100);
    });
    expect(effects).toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(effects).toHaveLength(1);
  });

  test("someone else's change shows their waiting move right away", () => {
    const effects = listen();
    act(() => {
      socket.handler?.(socketEvent({ actor_id: 8, runs: [], item_ids: [], scheduled: [scheduled()] }));
      vi.advanceTimersByTime(100);
    });

    expect(effects[0]).toMatchObject({ source: "others", scheduled: [scheduled()] });
  });

  test("events that land together merge their scheduled and cancelled runs", () => {
    const effects = listen();
    act(() => {
      socket.handler?.(socketEvent({ actor_id: 8, runs: [], item_ids: [], scheduled: [scheduled()] }));
      socket.handler?.(socketEvent({ actor_id: 8, runs: [], item_ids: [], cancelled: [{ board_id: BOARD_ID, delayed_run_id: 1, item_id: 42 }], scheduled: [scheduled({ delayed_run_id: 2 })] }));
      vi.advanceTimersByTime(100);
    });

    expect(effects).toHaveLength(1);
    expect(effects[0].scheduled.map((entry) => entry.delayed_run_id)).toEqual([1, 2]);
    expect(effects[0].cancelled.map((entry) => entry.delayed_run_id)).toEqual([1]);
  });

  test("an event without the new keys, from an older API, still works", () => {
    const effects = listen();
    act(() => {
      const legacy = socketEvent({ actor_id: 8 });
      delete legacy.scheduled;
      delete legacy.cancelled;
      socket.handler?.(legacy);
      vi.advanceTimersByTime(100);
    });

    expect(effects[0]).toMatchObject({ scheduled: [], cancelled: [], runs: [moveLine] });
  });
});
