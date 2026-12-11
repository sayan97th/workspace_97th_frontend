import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import StatusMoveSuggestionCard from "@/components/board/automations/status-move-suggestion/StatusMoveSuggestionCard";
import {
  buildStatusMoveSuggestion,
  groupMatchesLabel,
  hasMoveRuleFor,
  readDismissed,
  statusMoveRulePayload,
  type StatusMoveSuggestion,
} from "@/components/board/automations/status-move-suggestion/statusMoveSuggestion";
import { useStatusMoveSuggestion } from "@/components/board/automations/status-move-suggestion/useStatusMoveSuggestion";
import type { AutomationColumn } from "@/components/board/automations/builder/automationCatalog";
import type { BoardAutomationDto } from "@/types/board-automation";

// "Move to Done automatically?", offered after a status change when a group carries the label name.

const status_column: AutomationColumn = {
  id: "10",
  title: "Status",
  kind: "status",
  width: 140,
  scope: "item",
  options: [
    { id: "1", label: "Working on it", color: "#fdab3d" },
    { id: "2", label: "Done", color: "#00c875" },
    { id: "3", label: "Stuck", color: "#df2f4a" },
    { id: "4", label: "Waiting", color: "#579bfc" },
  ],
};

const groups = [
  { id: "100", label: "Working on it", color: "#fdab3d" },
  { id: "101", label: "Completed", color: "#00c875" },
  { id: "102", label: "Stuck", color: "#df2f4a" },
];

const rule = (patch: Partial<BoardAutomationDto>): BoardAutomationDto =>
  ({
    id: 1,
    trigger_type: "status_changed",
    trigger_column_id: 10,
    trigger_value: "2",
    is_enabled: true,
    actions: [{ type: "move_to_group", params: { target_group_id: 101 } }],
    ...patch,
  }) as BoardAutomationDto;

const suggest = (patch: Partial<Parameters<typeof buildStatusMoveSuggestion>[0]> = {}) =>
  buildStatusMoveSuggestion({
    column: status_column,
    option_id: "2",
    item_id: 7,
    item_group_id: "100",
    is_subitem: false,
    groups,
    automations: [],
    dismissed: new Set(),
    ...patch,
  });

beforeEach(() => window.localStorage.clear());

describe("matching a label to a group", () => {
  test("same name, any case or spacing", () => {
    expect(groupMatchesLabel("  working   ON it ", "Working on it")).toBe(true);
    expect(groupMatchesLabel("Stuck", "Done")).toBe(false);
  });

  test("Done reads like Completed, Finished or Closed", () => {
    expect(groupMatchesLabel("Completed", "Done")).toBe(true);
    expect(groupMatchesLabel("Closed", "Finished")).toBe(true);
  });
});

describe("buildStatusMoveSuggestion", () => {
  test("offers the group of the new label, and lists the other labels that have one", () => {
    const suggestion = suggest();
    expect(suggestion?.pair).toMatchObject({ option_label: "Done", group_id: "101", group_label: "Completed" });
    // Working on it and Stuck have a group, Waiting does not.
    expect(suggestion?.other_pairs.map((pair) => pair.option_label)).toEqual(["Working on it", "Stuck"]);
  });

  test("nothing when the item already sits in the group", () => {
    expect(suggest({ item_group_id: "101" })).toBeNull();
  });

  test("nothing for a label without a group, a cleared status, a subitem or a non status column", () => {
    expect(suggest({ option_id: "4" })).toBeNull();
    expect(suggest({ option_id: null })).toBeNull();
    expect(suggest({ is_subitem: true })).toBeNull();
    expect(suggest({ column: { ...status_column, kind: "dropdown" } })).toBeNull();
    expect(suggest({ column: { ...status_column, scope: "subitem" } })).toBeNull();
  });

  test("nothing when a move rule already covers the label, even a turned off one or an any label rule", () => {
    expect(suggest({ automations: [rule({})] })).toBeNull();
    expect(suggest({ automations: [rule({ is_enabled: false })] })).toBeNull();
    expect(suggest({ automations: [rule({ trigger_value: null })] })).toBeNull();
  });

  test("a rule for another label, another column or another action does not count", () => {
    expect(suggest({ automations: [rule({ trigger_value: "3" })] })).not.toBeNull();
    expect(suggest({ automations: [rule({ trigger_column_id: 99 })] })).not.toBeNull();
    expect(suggest({ automations: [rule({ actions: [{ type: "notify_person", params: {} }] })] })).not.toBeNull();
    expect(hasMoveRuleFor([rule({ actions: [{ type: "wait", params: {} }, { type: "move_to_group", params: {} }] })], "10", "2")).toBe(true);
  });

  test("a dismissed label is never offered, and leaves the other list", () => {
    expect(suggest({ dismissed: new Set(["10:2"]) })).toBeNull();
    expect(suggest({ dismissed: new Set(["10:3"]) })?.other_pairs.map((pair) => pair.option_label)).toEqual(["Working on it"]);
  });

  test("a board with a single group has nowhere to move to", () => {
    expect(suggest({ groups: [groups[1]] })).toBeNull();
  });
});

test("the rule waits 3 seconds, rechecks the status and moves to the group", () => {
  const suggestion = suggest() as StatusMoveSuggestion;
  expect(statusMoveRulePayload("10", suggestion.pair)).toEqual({
    trigger_type: "status_changed",
    trigger_column_id: 10,
    trigger_value: "2",
    trigger_config: null,
    conditions: [],
    is_enabled: true,
    actions: [
      { type: "wait", params: { amount: 3, unit: "seconds", recheck_trigger: true } },
      { type: "move_to_group", params: { target_group_id: 101 } },
    ],
  });
});

describe("useStatusMoveSuggestion", () => {
  const setup = (patch: Partial<Parameters<typeof useStatusMoveSuggestion>[0]> = {}) => {
    const createAutomation = vi.fn(async () => undefined);
    const moveItemNow = vi.fn(async () => undefined);
    const onTurnedOn = vi.fn();
    const hook = renderHook((props: Parameters<typeof useStatusMoveSuggestion>[0]) => useStatusMoveSuggestion(props), {
      initialProps: {
        board_id: 5,
        can_offer: true,
        columns: [status_column],
        groups,
        automations: [],
        createAutomation,
        moveItemNow,
        itemHoldsValue: () => true,
        onTurnedOn,
        onError: vi.fn(),
        ...patch,
      },
    });
    return { hook, createAutomation, moveItemNow, onTurnedOn };
  };

  test("Turn on saves the rule and moves the item that set it off", async () => {
    const { hook, createAutomation, moveItemNow, onTurnedOn } = setup();
    act(() => hook.result.current.offer({ id: 7, group_id: "100", is_subitem: false }, "10", "2"));
    expect(hook.result.current.suggestion?.pair.group_label).toBe("Completed");

    await act(() => hook.result.current.turnOn(false));
    expect(createAutomation).toHaveBeenCalledTimes(1);
    expect(moveItemNow).toHaveBeenCalledWith(7, "101");
    expect(onTurnedOn).toHaveBeenCalledWith(1, "Completed");
    expect(hook.result.current.suggestion).toBeNull();
  });

  test("Turn on all saves one rule per label with a group", async () => {
    const { hook, createAutomation } = setup();
    act(() => hook.result.current.offer({ id: 7, group_id: "100", is_subitem: false }, "10", "2"));
    await act(() => hook.result.current.turnOn(true));
    expect(createAutomation).toHaveBeenCalledTimes(3);
  });

  test("the item is not moved when its status changed again meanwhile", async () => {
    const { hook, moveItemNow } = setup({ itemHoldsValue: () => false });
    act(() => hook.result.current.offer({ id: 7, group_id: "100", is_subitem: false }, "10", "2"));
    await act(() => hook.result.current.turnOn(false));
    expect(moveItemNow).not.toHaveBeenCalled();
  });

  test("Not now is remembered for the board", () => {
    const { hook } = setup();
    act(() => hook.result.current.offer({ id: 7, group_id: "100", is_subitem: false }, "10", "2"));
    act(() => hook.result.current.dismiss());
    expect(readDismissed(5).has("10:2")).toBe(true);
    act(() => hook.result.current.offer({ id: 8, group_id: "100", is_subitem: false }, "10", "2"));
    expect(hook.result.current.suggestion).toBeNull();
  });

  test("viewers who cannot edit are never offered anything", () => {
    const { hook } = setup({ can_offer: false });
    act(() => hook.result.current.offer({ id: 7, group_id: "100", is_subitem: false }, "10", "2"));
    expect(hook.result.current.suggestion).toBeNull();
  });

  test("a rule saved elsewhere closes the open card", () => {
    const { hook } = setup();
    act(() => hook.result.current.offer({ id: 7, group_id: "100", is_subitem: false }, "10", "2"));
    hook.rerender({ ...baseProps(), automations: [rule({})] });
    expect(hook.result.current.suggestion).toBeNull();
  });

  const baseProps = () => ({
    board_id: 5,
    can_offer: true,
    columns: [status_column],
    groups,
    createAutomation: vi.fn(),
    moveItemNow: vi.fn(),
    itemHoldsValue: () => true,
    onTurnedOn: vi.fn(),
    onError: vi.fn(),
  });
});

describe("StatusMoveSuggestionCard", () => {
  afterEach(() => vi.useRealTimers());

  test("draws the rule and answers through its buttons", () => {
    const suggestion = suggest() as StatusMoveSuggestion;
    const onTurnOn = vi.fn();
    const onDismiss = vi.fn();
    render(<StatusMoveSuggestionCard suggestion={suggestion} is_saving={false} onTurnOn={onTurnOn} onDismiss={onDismiss} onTimeout={vi.fn()} />);

    expect(screen.getByText("Move to “Completed” automatically?")).toBeTruthy();
    expect(screen.getByText("3s")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(onTurnOn).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "Turn on all 3" }));
    expect(onTurnOn).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(onDismiss).toHaveBeenCalled();
  });

  test("no Turn on all when the label is the only one with a group", () => {
    const suggestion = { ...(suggest() as StatusMoveSuggestion), other_pairs: [] };
    render(<StatusMoveSuggestionCard suggestion={suggestion} is_saving={false} onTurnOn={vi.fn()} onDismiss={vi.fn()} onTimeout={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Turn on all/ })).toBeNull();
  });

  test("the buttons wait while the rule is saved", () => {
    render(<StatusMoveSuggestionCard suggestion={suggest() as StatusMoveSuggestion} is_saving onTurnOn={vi.fn()} onDismiss={vi.fn()} onTimeout={vi.fn()} />);
    expect((screen.getByRole("button", { name: "Turn on" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
