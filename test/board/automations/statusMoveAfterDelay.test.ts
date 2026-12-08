import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { AutomationBuilderContext } from "@/components/board/automations/builder/automationCatalog";
import { AUTOMATION_RECIPES } from "@/components/board/automations/builder/automationTemplates";
import { branchWaitMinutes, draftFromDefinition, draftProblems } from "@/components/board/automations/builder/builderDraft";
import { describeDefinition, sentenceText, triggerHoldLabel, waitLabel } from "@/components/board/automations/builder/automationSentence";
import { automationToastRuns, usePendingAutomationMoves } from "@/components/board/automations/pending-move/usePendingAutomationMoves";
import type { AutomationRunLine, AutomationScheduledRun, BoardAutomationEffect } from "@/types/automation-effects";

const context: AutomationBuilderContext = {
  board_id: 1,
  columns: [
    {
      id: "10",
      title: "Status",
      kind: "status",
      width: 140,
      scope: "item",
      options: [
        { id: "working", label: "Working on it", color: "#fdab3d" },
        { id: "done", label: "Done", color: "#00c875" },
      ],
    },
  ],
  groups: [
    { id: "100", label: "In Progress" },
    { id: "101", label: "Completed" },
  ],
  people: [],
  board_targets: [],
  slack_channels: [],
  is_slack_connected: false,
};

describe("the delayed status move recipe", () => {
  test("prefills Done, the finished work group and a 3 second wait that rechecks the status", () => {
    const recipe = AUTOMATION_RECIPES.find((entry) => entry.id === "status_move_after_delay")!;
    const definition = recipe.build(context);

    expect(definition).toMatchObject({ trigger_type: "status_changed", trigger_column_id: 10, trigger_value: "done" });
    expect(definition.actions).toEqual([
      { type: "wait", params: { amount: 3, unit: "seconds", recheck_trigger: true } },
      { type: "move_to_group", params: { target_group_id: 101 } },
    ]);
    expect(draftProblems(draftFromDefinition(definition, context), context)).toEqual([]);
  });

  test("seconds count toward the branch wait and read as seconds", () => {
    const draft = draftFromDefinition(AUTOMATION_RECIPES.find((entry) => entry.id === "status_move_after_delay")!.build(context), context);
    expect(branchWaitMinutes(draft.actions)).toBeCloseTo(0.05);
    expect(waitLabel({ amount: 3, unit: "seconds" })).toBe("3 seconds");
    expect(waitLabel({ amount: 1, unit: "seconds" })).toBe("1 second");
  });

  test("the wait names what it checks again, only after a column trigger", () => {
    expect(triggerHoldLabel({ trigger_type: "status_changed", trigger_column_id: 10, trigger_value: "done" }, context)).toBe("Status is still Done");
    expect(triggerHoldLabel({ trigger_type: "status_changed", trigger_column_id: 10, trigger_value: null }, context)).toBe("Status has not changed");
    expect(triggerHoldLabel({ trigger_type: "item_created", trigger_column_id: null, trigger_value: null }, context)).toBeNull();
  });
});

const scheduled = (patch: Partial<AutomationScheduledRun> = {}): AutomationScheduledRun => ({
  delayed_run_id: 1,
  run_uuid: "run-1",
  automation_id: 5,
  automation_name: null,
  board_id: 1,
  item_id: 42,
  action_type: "move_to_group",
  target_group_id: 101,
  target_group_name: "Completed",
  target_group_color: "#00c875",
  started_at: "2026-12-08T10:00:00+00:00",
  run_at: "2026-12-08T10:00:03+00:00",
  ...patch,
});

const effect = (patch: Partial<BoardAutomationEffect> = {}): BoardAutomationEffect => ({
  board_id: 1,
  item_ids: [],
  needs_structure_refresh: false,
  runs: [],
  scheduled: [],
  cancelled: [],
  source: "self",
  ...patch,
});

const moveLine: AutomationRunLine = {
  run_log_id: 9,
  run_uuid: "run-1",
  automation_id: 5,
  automation_name: null,
  board_id: 1,
  item_id: 42,
  item_name: "Launch page",
  action_type: "move_to_group",
  status: "success",
  message: 'Moved the item to "Completed".',
  ran_at: "2026-12-08T10:00:03+00:00",
};

describe("pending automation moves on the board", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("a scheduled move shows on its row for the length of the wait, counted from now", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ scheduled: [scheduled()] }));
    });

    const move = result.current.moves["42"];
    expect(move).toMatchObject({ target_group_name: "Completed", is_own: true });
    expect(move.run_at - move.started_at).toBe(3000);
  });

  test("a cancelled run clears the row, and a newer move replaces it", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ scheduled: [scheduled()] }));
    });
    act(() => {
      result.current.applyEffect(
        effect({
          cancelled: [{ board_id: 1, delayed_run_id: 1, item_id: 42 }],
          scheduled: [scheduled({ delayed_run_id: 2, run_uuid: "run-2", target_group_name: "In Progress" })],
        })
      );
    });
    expect(result.current.moves["42"]).toMatchObject({ delayed_run_id: 2, target_group_name: "In Progress" });

    act(() => {
      result.current.applyEffect(effect({ cancelled: [{ board_id: 1, delayed_run_id: 2, item_id: 42 }] }));
    });
    expect(result.current.moves).toEqual({});
  });

  test("the landed move clears the row and is handed back for the viewer's own toast", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ scheduled: [scheduled()] }));
    });

    let finished: AutomationRunLine[] = [];
    act(() => {
      finished = result.current.applyEffect(effect({ source: "others", item_ids: [42], runs: [moveLine] }));
    });
    expect(finished).toEqual([moveLine]);
    expect(result.current.moves).toEqual({});
  });

  test("someone else's move is shown without a toast, and a stale pill goes away by itself", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ source: "others", scheduled: [scheduled()] }));
    });
    expect(result.current.moves["42"].is_own).toBe(false);

    act(() => {
      vi.advanceTimersByTime(3000 + 8000);
    });
    expect(result.current.moves).toEqual({});
  });

  test("only moves to a group are shown", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ scheduled: [scheduled({ action_type: "notify_person", target_group_name: null })] }));
    });
    expect(result.current.moves).toEqual({});
  });
});

describe("the delayed move in the builder and the Manage list", () => {
  const recipe = () => AUTOMATION_RECIPES.find((entry) => entry.id === "status_move_after_delay")!;

  test("reads as one sentence in the Manage list", () => {
    expect(sentenceText(describeDefinition(recipe().build(context), context))).toBe("When Status changes to Done, wait 3 seconds and move item to Completed");
  });

  test("a wait longer than a minute in seconds blocks saving, the same wait in minutes does not", () => {
    const definition = recipe().build(context);
    const draftWith = (amount: number, unit: "seconds" | "minutes") =>
      draftFromDefinition({ ...definition, actions: [{ type: "wait", params: { amount, unit, recheck_trigger: true } }, definition.actions[1]] }, context);

    expect(draftProblems(draftWith(60, "seconds"), context)).toEqual([]);
    expect(draftProblems(draftWith(61, "seconds"), context)).toEqual(["Keep action 1 to 60 seconds at most, or count it in minutes."]);
    expect(draftProblems(draftWith(61, "minutes"), context)).toEqual([]);
  });

  test("a board without a Done label or a finished group leaves those tokens to fill in", () => {
    const bare: AutomationBuilderContext = {
      ...context,
      columns: [{ ...context.columns[0], options: [{ id: "working", label: "Working on it", color: "#fdab3d" }] }],
      groups: [{ id: "100", label: "Sprint 1" }],
    };
    const definition = recipe().build(bare);

    expect(definition.trigger_value).toBeNull();
    expect(definition.actions[1]).toEqual({ type: "move_to_group", params: {} });
    expect(draftProblems(draftFromDefinition(definition, bare), bare).some((problem) => problem.includes("action 2"))).toBe(true);
  });

  test("the finished work group is found by its usual names, case and spaces ignored", () => {
    for (const label of ["Done", " completed ", "Complete", "FINISHED", "Closed"]) {
      const definition = recipe().build({ ...context, groups: [{ id: "100", label: "Sprint 1" }, { id: "200", label }] });
      expect(definition.actions[1].params.target_group_id).toBe(200);
    }
    expect(recipe().build({ ...context, groups: [{ id: "100", label: "Almost done" }] }).actions[1].params).toEqual({});
  });

  test("waits of every unit add up in minutes", () => {
    const draft = draftFromDefinition(
      {
        ...recipe().build(context),
        actions: [
          { type: "wait", params: { amount: 30, unit: "seconds" } },
          { type: "wait", params: { amount: 2, unit: "minutes" } },
          { type: "wait", params: { amount: 1, unit: "hours" } },
          { type: "wait", params: { amount: 1, unit: "days" } },
        ],
      },
      context
    );
    expect(branchWaitMinutes(draft.actions)).toBeCloseTo(0.5 + 2 + 60 + 1440);
  });

  test("a column changes trigger is checked again too, a missing column is not", () => {
    expect(triggerHoldLabel({ trigger_type: "column_changed", trigger_column_id: 10, trigger_value: "done" }, context)).toBe("Status is still Done");
    expect(triggerHoldLabel({ trigger_type: "status_changed", trigger_column_id: 999, trigger_value: "done" }, context)).toBeNull();
    expect(triggerHoldLabel({ trigger_type: null, trigger_column_id: null, trigger_value: null }, context)).toBeNull();
  });
});

describe("the Automation ran card around waiting moves", () => {
  const waitLine: AutomationRunLine = { ...moveLine, run_log_id: 8, action_type: "wait", message: "Waiting 3 seconds, then the next actions run." };

  test("a wait that just started stays out of the card, the row shows it", () => {
    expect(automationToastRuns(effect({ runs: [waitLine], scheduled: [scheduled()] }))).toEqual([]);
  });

  test("a long wait, with nothing shown on the row, still gets its card", () => {
    expect(automationToastRuns(effect({ runs: [waitLine] }))).toEqual([waitLine]);
  });

  test("other steps of the same run keep their card", () => {
    const notify: AutomationRunLine = { ...moveLine, run_log_id: 10, action_type: "notify_person", message: "Notified Ada." };
    expect(automationToastRuns(effect({ runs: [notify, waitLine], scheduled: [scheduled()] }))).toEqual([notify]);
  });
});

describe("pending automation moves, edge cases", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("the card of a landed move leaves out the wait line of the same run", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ scheduled: [scheduled()] }));
    });

    let finished: AutomationRunLine[] = [];
    act(() => {
      finished = result.current.applyEffect(effect({ source: "others", runs: [{ ...moveLine, action_type: "wait" }, moveLine] }));
    });
    expect(finished).toEqual([moveLine]);
  });

  test("someone else's move landing gives the viewer no card", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ source: "others", scheduled: [scheduled()] }));
    });

    let finished: AutomationRunLine[] = [];
    act(() => {
      finished = result.current.applyEffect(effect({ source: "others", runs: [moveLine] }));
    });
    expect(finished).toEqual([]);
    expect(result.current.moves).toEqual({});
  });

  test("a run started and cancelled in the same burst never shows", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ scheduled: [scheduled()], cancelled: [{ board_id: 1, delayed_run_id: 1, item_id: 42 }] }));
    });
    expect(result.current.moves).toEqual({});
  });

  test("a run line of another run leaves the pill in place", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ scheduled: [scheduled()] }));
    });
    act(() => {
      result.current.applyEffect(effect({ runs: [{ ...moveLine, run_uuid: "another-run" }] }));
    });
    expect(result.current.moves["42"]).toBeDefined();
  });

  test("moves of several rows are followed one by one", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(
        effect({
          scheduled: [
            scheduled(),
            scheduled({ delayed_run_id: 2, run_uuid: "run-2", item_id: 43, target_group_name: "Review", run_at: "2026-12-08T10:00:10+00:00" }),
          ],
        })
      );
    });
    expect(Object.keys(result.current.moves).sort()).toEqual(["42", "43"]);

    // The first goes stale, the second is still within its wait.
    act(() => {
      vi.advanceTimersByTime(3000 + 8000 + 10);
    });
    expect(Object.keys(result.current.moves)).toEqual(["43"]);
  });

  test("an effect with nothing about moves keeps the same state", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ scheduled: [scheduled()] }));
    });
    const before = result.current.moves;
    act(() => {
      result.current.applyEffect(effect({ item_ids: [7] }));
    });
    expect(result.current.moves).toBe(before);
    expect(result.current.is_empty).toBe(false);
  });

  test("a scheduled entry with unreadable dates is ignored", () => {
    const { result } = renderHook(() => usePendingAutomationMoves());
    act(() => {
      result.current.applyEffect(effect({ scheduled: [scheduled({ run_at: "not a date" })] }));
    });
    expect(result.current.is_empty).toBe(true);
  });
});
