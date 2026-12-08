import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import ActionRowExtras from "@/components/board/automations/builder/ActionRowExtras";
import type { AutomationBuilderContext } from "@/components/board/automations/builder/automationCatalog";
import { actionFromPicker, type ActionDraft } from "@/components/board/automations/builder/builderDraft";
import type { BoardAutomationActionParams } from "@/types/board-automation";

// The "wait" step of the sentence builder: "Then wait 3 seconds, if Status is still Done, then continue".

const context: AutomationBuilderContext = {
  board_id: 1,
  columns: [{ id: "10", title: "Status", kind: "status", width: 140, scope: "item", options: [{ id: "done", label: "Done", color: "#00c875" }] }],
  groups: [{ id: "101", label: "Completed" }],
  people: [],
  board_targets: [],
  slack_channels: [],
  is_slack_connected: false,
};

const waitAction = (params: BoardAutomationActionParams = {}): ActionDraft => {
  const action = actionFromPicker("wait", context);
  return { ...action, params: { ...action.params, ...params } };
};

const renderWait = (params: BoardAutomationActionParams = {}, trigger_hold_label: string | null = "Status is still Done") => {
  const onPatch = vi.fn();
  const view = render(
    <ActionRowExtras
      action={waitAction(params)}
      context={context}
      lead="Then"
      trigger_hold_label={trigger_hold_label}
      renderSwitch={(label) => <span>{label}</span>}
      onPatch={onPatch}
    />
  );
  return { ...view, onPatch };
};

const openWaitEditor = (label: string) => {
  fireEvent.click(screen.getByRole("button", { name: label }));
  return screen.getByRole("dialog");
};

describe("the wait sentence", () => {
  test("reads the wait in seconds and what it checks again", () => {
    const { container } = renderWait({ amount: 3, unit: "seconds", recheck_trigger: true });
    expect(container.textContent).toBe("Then wait 3 seconds, if Status is still Done, then continue");
  });

  test("says always when the status is not checked again", () => {
    const { container } = renderWait({ amount: 3, unit: "seconds", recheck_trigger: false });
    expect(container.textContent).toBe("Then wait 3 seconds, always, then continue");
  });

  test("leaves the check out after a trigger with no column value", () => {
    const { container } = renderWait({ amount: 1, unit: "days" }, null);
    expect(container.textContent).toBe("Then wait 1 day, then continue");
  });

  test("new waits check the trigger again by default", () => {
    expect(actionFromPicker("wait", context).params.recheck_trigger).toBe(true);
  });

  test("picking Always continue switches the check off, and back on", () => {
    const { onPatch } = renderWait({ amount: 3, unit: "seconds", recheck_trigger: true });
    fireEvent.click(screen.getByRole("button", { name: "if Status is still Done" }));
    fireEvent.click(screen.getByText("Always continue"));
    expect(onPatch).toHaveBeenLastCalledWith({ recheck_trigger: false });
  });

  test("picking Only if switches the check back on", () => {
    const { onPatch } = renderWait({ amount: 3, unit: "seconds", recheck_trigger: false });
    fireEvent.click(screen.getByRole("button", { name: "always" }));
    fireEvent.click(screen.getByText("Only if Status is still Done"));
    expect(onPatch).toHaveBeenLastCalledWith({ recheck_trigger: true });
  });
});

describe("the wait editor", () => {
  test("a quick pick applies right away", () => {
    const { onPatch } = renderWait({ amount: 1, unit: "days" });
    const editor = openWaitEditor("1 day");

    fireEvent.click(within(editor).getByRole("button", { name: "3 sec" }));
    expect(onPatch).toHaveBeenCalledWith({ amount: 3, unit: "seconds", recheck_conditions: false });
  });

  test("the current wait is marked among the quick picks", () => {
    renderWait({ amount: 10, unit: "seconds" });
    const editor = openWaitEditor("10 seconds");
    expect(within(editor).getByRole("button", { name: "10 sec" }).hasAttribute("data-active")).toBe(true);
    expect(within(editor).getByRole("button", { name: "3 sec" }).hasAttribute("data-active")).toBe(false);
  });

  test("seconds can be typed in, up to one minute", () => {
    const { onPatch } = renderWait({ amount: 3, unit: "seconds" });
    const editor = openWaitEditor("3 seconds");
    const amount = within(editor).getByLabelText("How long");
    const done = within(editor).getByRole("button", { name: "Done" });

    fireEvent.change(amount, { target: { value: "61" } });
    expect(within(editor).getByText("Wait between 1 and 60 seconds.")).toBeTruthy();
    expect(done.hasAttribute("disabled")).toBe(true);

    fireEvent.change(amount, { target: { value: "45" } });
    fireEvent.click(done);
    expect(onPatch).toHaveBeenCalledWith({ amount: 45, unit: "seconds", recheck_conditions: false });
  });

  test("switching the unit to minutes allows longer waits", () => {
    const { onPatch } = renderWait({ amount: 3, unit: "seconds" });
    const editor = openWaitEditor("3 seconds");

    fireEvent.change(within(editor).getByLabelText("How long"), { target: { value: "90" } });
    fireEvent.change(within(editor).getByLabelText("Unit"), { target: { value: "minutes" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Done" }));
    expect(onPatch).toHaveBeenCalledWith({ amount: 90, unit: "minutes", recheck_conditions: false });
  });

  test("checking the conditions again is kept with the wait", () => {
    const { onPatch } = renderWait({ amount: 3, unit: "seconds" });
    const editor = openWaitEditor("3 seconds");

    fireEvent.click(within(editor).getByLabelText("Check the conditions again after waiting"));
    fireEvent.click(within(editor).getByRole("button", { name: "Done" }));
    expect(onPatch).toHaveBeenCalledWith({ amount: 3, unit: "seconds", recheck_conditions: true });
  });
});
