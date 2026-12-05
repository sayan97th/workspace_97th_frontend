import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { DashboardScope, DashboardWidget } from "@/types/dashboard";

const toast_mock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock("@/components/ui/toast/ToastProvider", () => ({ useToast: () => toast_mock }));

const service = vi.hoisted(() => ({
  getWidgets: vi.fn(),
  createWidget: vi.fn(),
  updateWidget: vi.fn(),
  duplicateWidget: vi.fn(),
  deleteWidget: vi.fn(),
  saveWidgetLayout: vi.fn(),
}));
vi.mock("@/services/dashboard.service", () => ({ dashboardService: service }));

import useDashboardWidgets from "@/components/dashboard/widgets/useDashboardWidgets";

const scope: DashboardScope = { kind: "dashboard", dashboard_id: 7 };

const widget = (id: number, overrides: Partial<DashboardWidget> = {}): DashboardWidget =>
  ({
    id,
    kind: "numbers",
    title: `Widget ${id}`,
    layout: { x: 0, y: 0, w: 3, h: 4 },
    settings: {},
    ...overrides,
  }) as DashboardWidget;

const chart = widget(1, { kind: "chart", title: "Books by status", layout: { x: 0, y: 0, w: 6, h: 8 } });
const numbers = widget(2, { title: "Total", layout: { x: 6, y: 0, w: 3, h: 4 } });

const renderWidgets = async (widgets: DashboardWidget[] = [chart, numbers]) => {
  service.getWidgets.mockResolvedValue({ data: widgets, can_edit: true, max_widgets: 30 });
  const hook = renderHook(() => useDashboardWidgets(scope));
  await waitFor(() => expect(hook.result.current.widgets).not.toBeNull());
  return hook;
};

beforeEach(() => {
  Object.values(service).forEach((mock) => mock.mockReset());
  Object.values(toast_mock).forEach((mock) => mock.mockReset());
  service.saveWidgetLayout.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useDashboardWidgets", () => {
  test("loads the widgets with the viewer's rights and the limit", async () => {
    const { result } = await renderWidgets();

    expect(service.getWidgets).toHaveBeenCalledWith(scope);
    expect(result.current.widgets?.map((entry) => entry.id)).toEqual([1, 2]);
    expect(result.current.can_edit).toBe(true);
    expect(result.current.max_widgets).toBe(30);
    expect(result.current.has_error).toBe(false);
  });

  test("a failed load is reported as an error", async () => {
    service.getWidgets.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useDashboardWidgets(scope));

    await waitFor(() => expect(result.current.has_error).toBe(true));
    expect(result.current.widgets).toBeNull();
  });

  test("a new widget goes to the first free spot with its catalog defaults and is marked as just added", async () => {
    const { result } = await renderWidgets();
    service.createWidget.mockImplementation(async (_scope, payload) => widget(3, { kind: payload.kind, title: "Battery", layout: payload.layout }));

    await act(async () => {
      await result.current.addWidget("battery");
    });

    const payload = service.createWidget.mock.calls[0][1];
    expect(payload.kind).toBe("battery");
    // The chart fills rows 0 to 7 on the left half, so a 6 wide widget fits at the right.
    expect(payload.layout).toMatchObject({ x: 6, y: 4 });
    expect(result.current.widgets?.map((entry) => entry.id)).toEqual([1, 2, 3]);
    expect(result.current.last_added_id).toBe(3);

    act(() => result.current.clearLastAdded());
    expect(result.current.last_added_id).toBeNull();
  });

  test("a widget the server refuses is not added and the reason is shown", async () => {
    const { result } = await renderWidgets();
    service.createWidget.mockRejectedValue({ message: "A dashboard can have up to 30 widgets." });

    let created: DashboardWidget | null = null;
    await act(async () => {
      created = await result.current.addWidget("text");
    });

    expect(created).toBeNull();
    expect(result.current.widgets).toHaveLength(2);
    expect(toast_mock.error).toHaveBeenCalledWith("A dashboard can have up to 30 widgets.");
  });

  test("renaming trims the title, and a blank or unchanged title sends nothing", async () => {
    const { result } = await renderWidgets();
    service.updateWidget.mockImplementation(async (_scope, id, payload) => widget(id, { ...chart, title: payload.title }));

    await act(async () => {
      await result.current.renameWidget(1, "   ");
      await result.current.renameWidget(1, "Books by status");
    });
    expect(service.updateWidget).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.renameWidget(1, "  Books per month ");
    });
    expect(service.updateWidget).toHaveBeenCalledWith(scope, 1, { title: "Books per month" });
    expect(result.current.widgets?.[0].title).toBe("Books per month");
  });

  test("a failed rename puts the old title back", async () => {
    const { result } = await renderWidgets();
    service.updateWidget.mockRejectedValue({ message: "Only board owners can change the structure of this board." });

    await act(async () => {
      await result.current.renameWidget(1, "New name");
    });

    expect(result.current.widgets?.[0].title).toBe("Books by status");
    expect(toast_mock.error).toHaveBeenCalledWith("Only board owners can change the structure of this board.");
  });

  test("settings show at once and are saved once, after typing settles", async () => {
    const { result } = await renderWidgets();
    vi.useFakeTimers();
    service.updateWidget.mockResolvedValue(chart);

    act(() => {
      result.current.updateSettings(1, { chart_type: "pie" });
      result.current.updateSettings(1, { x_axis: "status:status" });
    });

    expect(result.current.widgets?.[0].settings).toEqual({ chart_type: "pie", x_axis: "status:status" });
    expect(service.updateWidget).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(500);
    });

    expect(service.updateWidget).toHaveBeenCalledTimes(1);
    expect(service.updateWidget).toHaveBeenCalledWith(scope, 1, { settings: { chart_type: "pie", x_axis: "status:status" } });
  });

  test("deleting removes the widget at once and Undo adds it back where it was", async () => {
    const { result } = await renderWidgets();
    service.deleteWidget.mockResolvedValue(undefined);
    service.createWidget.mockImplementation(async (_scope, payload) => widget(9, { ...payload }));

    await act(async () => {
      await result.current.deleteWidget(2);
    });

    expect(result.current.widgets?.map((entry) => entry.id)).toEqual([1]);
    expect(toast_mock.success).toHaveBeenCalledWith('"Total" deleted', expect.objectContaining({ action_text: "Undo" }));

    const { onAction } = toast_mock.success.mock.calls[0][1];
    await act(async () => {
      onAction();
    });

    await waitFor(() => expect(result.current.widgets?.map((entry) => entry.id)).toEqual([1, 9]));
    expect(service.createWidget).toHaveBeenCalledWith(scope, {
      kind: "numbers",
      title: "Total",
      settings: {},
      layout: numbers.layout,
    });
  });

  test("a failed delete puts the widget back", async () => {
    const { result } = await renderWidgets();
    service.deleteWidget.mockRejectedValue({ message: "Forbidden" });

    await act(async () => {
      await result.current.deleteWidget(2);
    });

    expect(result.current.widgets?.map((entry) => entry.id)).toEqual([1, 2]);
    expect(toast_mock.error).toHaveBeenCalledWith("Forbidden");
  });

  test("a duplicate lands under the original and the new layout is saved", async () => {
    const { result } = await renderWidgets();
    service.duplicateWidget.mockResolvedValue(widget(5, { ...numbers, id: 5, title: "Total (copy)", layout: { x: 6, y: 4, w: 3, h: 4 } }));

    await act(async () => {
      await result.current.duplicateWidget(2);
    });

    expect(result.current.widgets?.map((entry) => entry.id)).toEqual([1, 2, 5]);
    expect(result.current.widgets?.[2].layout).toEqual({ x: 6, y: 4, w: 3, h: 4 });
    expect(result.current.last_added_id).toBe(5);
    expect(service.saveWidgetLayout).toHaveBeenCalledWith(scope, expect.arrayContaining([expect.objectContaining({ id: 5 })]));
  });

  test("a layout change is shown at once, skipped when nothing moved and rolled back when saving fails", async () => {
    const { result } = await renderWidgets();
    const same = [
      { id: 1, x: 0, y: 0, w: 6, h: 8 },
      { id: 2, x: 6, y: 0, w: 3, h: 4 },
    ];

    act(() => result.current.saveLayout(same));
    expect(service.saveWidgetLayout).not.toHaveBeenCalled();

    let rejectSave: (reason: unknown) => void = () => {};
    service.saveWidgetLayout.mockReturnValue(new Promise((_resolve, reject) => (rejectSave = reject)));
    const moved = [
      { id: 1, x: 6, y: 0, w: 6, h: 8 },
      { id: 2, x: 0, y: 0, w: 3, h: 4 },
    ];

    act(() => result.current.saveLayout(moved));
    expect(result.current.widgets?.[0].layout).toEqual({ x: 6, y: 0, w: 6, h: 8 });
    expect(service.saveWidgetLayout).toHaveBeenCalledWith(scope, moved);

    await act(async () => {
      rejectSave({ message: "The new layout could not be saved." });
    });

    expect(result.current.widgets?.[0].layout).toEqual({ x: 0, y: 0, w: 6, h: 8 });
    expect(toast_mock.error).toHaveBeenCalledWith("The new layout could not be saved.");
  });
});
