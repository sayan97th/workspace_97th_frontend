import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { DashboardBoardFilter, DashboardWidget, DashboardWidgetData, DashboardWidgetSettings } from "@/types/dashboard";
import type { DashboardWidgetContextValue } from "@/components/dashboard/widgets/DashboardWidgetContext";
import { DashboardWidgetProvider } from "@/components/dashboard/widgets/DashboardWidgetContext";
import { buildChart, type ChartSelection } from "@/components/dashboard/widgets/widgetData";

const mocks = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  next_selection: null as ChartSelection | null,
  next_board_filters: {} as Record<string, DashboardBoardFilter>,
  chart_props: null as Record<string, unknown> | null,
  exports: {
    exportChartCsv: vi.fn(),
    exportChartPng: vi.fn(async () => true),
    exportChartSvg: vi.fn(() => true),
    printChart: vi.fn(() => true),
  },
}));

vi.mock("@/components/ui/toast/ToastProvider", () => ({ useToast: () => mocks.toast }));

// The Apex chart cannot draw in jsdom: the stub shows the selection it was given and picks a segment on click.
vi.mock("@/components/dashboard/widgets/kinds/ChartWidget", () => ({
  default: (props: { chart_selection: ChartSelection | null; onChartSelect: (next: ChartSelection | null) => void }) => {
    mocks.chart_props = props;
    return (
      <div data-chart-canvas="">
        <span data-testid="chart-selection">{props.chart_selection?.label ?? "none"}</span>
        <button type="button" onClick={() => props.onChartSelect(mocks.next_selection)}>
          Pick segment
        </button>
      </div>
    );
  },
}));

vi.mock("@/components/dashboard/widgets/ChartSettingsSections", () => ({
  default: () => <div data-testid="chart-settings-sections" />,
}));

vi.mock("@/components/dashboard/DashboardPeopleFilter", () => ({
  default: ({ selected_ids, onChange }: { selected_ids: string[]; onChange: (ids: string[]) => void }) => (
    <button type="button" onClick={() => onChange(["7"])}>
      {`People ${selected_ids.length}`}
    </button>
  ),
}));

vi.mock("@/components/dashboard/filter/DashboardFilterPanel", () => ({
  default: ({ onChange }: { onChange: (next: Record<string, DashboardBoardFilter>) => void }) => (
    <button type="button" onClick={() => onChange(mocks.next_board_filters)}>
      Filter panel
    </button>
  ),
}));

vi.mock("@/components/board/chart/chartExport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/board/chart/chartExport")>()),
  ...mocks.exports,
}));

import ChartFullScreen from "@/components/board/chart/ChartFullScreen";

const status_options = [
  { id: "a", label: "Done", color: "#00c875" },
  { id: "b", label: "Stuck", color: "#e2445c" },
];

const data: DashboardWidgetData = {
  boards: [
    {
      id: 3,
      label: "Campaigns",
      columns: [
        { id: "10", label: "Status", type: "status", options: status_options },
        { id: "20", label: "Budget", type: "number", options: [] },
        { id: "30", label: "Owner", type: "people", options: [] },
      ],
      groups: [{ id: 300, name: "Q4", color: "#579bfc" }],
      items: [
        { id: 1, name: "Launch email", group_id: 300, created_at: null, values: { "10": "a", "20": 100, "30": ["7"] } },
        { id: 2, name: "Launch video", group_id: 300, created_at: null, values: { "10": "b", "20": 50 } },
        { id: 3, name: "Webinar", group_id: 300, created_at: null, values: { "10": "a", "20": 25 } },
      ],
    },
  ],
  people: [{ id: "7", full_name: "Alex Kim", profile_photo_url: null }],
  is_truncated: false,
  max_items: 5000,
};

const no_filter = { search_query: "", person_ids: [], board_filters: {}, current_person_id: null };

const widgetWith = (settings: DashboardWidgetSettings = {}): DashboardWidget => ({
  id: 41,
  kind: "chart",
  title: "Campaign status",
  layout: { x: 0, y: 0, w: 12, h: 8 },
  settings: { chart_type: "bar", x_axis: "status:status", ...settings },
  created_at: null,
  updated_at: null,
});

/** The selection a click on the "Done" bar makes. */
const doneSelection = (): ChartSelection => {
  const done = buildChart(data, widgetWith().settings, no_filter).categories.find((category) => category.label === "Done")!;
  return { category_key: done.key, series_key: null, label: "Done", color: done.color };
};

const contextWith = (overrides: Partial<DashboardWidgetContextValue> = {}): DashboardWidgetContextValue => ({
  dashboard_id: 11,
  source: "board_view",
  data,
  has_data_error: false,
  filter: no_filter,
  connected_count: 1,
  can_edit: true,
  is_editing: false,
  openConnectBoards: vi.fn(),
  openFilter: vi.fn(),
  refreshData: vi.fn(),
  renderBoardsStack: vi.fn((board_ids: number[], scopes?: unknown) => <div data-testid="boards-stack">{JSON.stringify(scopes ?? null)}</div>),
  ...overrides,
});

type RenderOptions = {
  context?: Partial<DashboardWidgetContextValue>;
  widget?: DashboardWidget;
  is_settings_open_initially?: boolean;
  initial_selection?: ChartSelection | null;
};

const renderScreen = ({ context = {}, widget = widgetWith(), is_settings_open_initially = false, initial_selection = null }: RenderOptions = {}) => {
  const value = contextWith(context);
  const onClose = vi.fn();
  const onUpdateSettings = vi.fn();
  render(
    <DashboardWidgetProvider value={value}>
      <ChartFullScreen
        widget={widget}
        is_settings_open_initially={is_settings_open_initially}
        initial_selection={initial_selection}
        onUpdateSettings={onUpdateSettings}
        onClose={onClose}
      />
    </DashboardWidgetProvider>
  );
  return { context: value, onClose, onUpdateSettings };
};

const openMenuItem = async (label: string) => {
  fireEvent.click(screen.getByRole("button", { name: "More chart actions" }));
  await act(async () => {
    fireEvent.click(await screen.findByRole("menuitem", { name: label }));
  });
};

beforeEach(() => {
  mocks.next_selection = null;
  mocks.next_board_filters = {};
  mocks.chart_props = null;
  Object.values(mocks.toast).forEach((fn) => fn.mockClear());
  mocks.exports.exportChartCsv.mockClear();
  mocks.exports.exportChartPng.mockReset().mockResolvedValue(true);
  mocks.exports.exportChartSvg.mockReset().mockReturnValue(true);
  mocks.exports.printChart.mockReset().mockReturnValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("chart full screen", () => {
  test("shows the widget name as a dialog over the page", () => {
    renderScreen();

    expect(screen.getByRole("dialog", { name: "Campaign status" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Campaign status" })).toBeInTheDocument();
    expect(screen.getByRole("toolbar", { name: "Chart filters" })).toBeInTheDocument();
  });

  test("the close button, the backdrop and Escape close it", () => {
    const { onClose } = renderScreen();

    fireEvent.click(screen.getByRole("button", { name: "Close full screen" }));
    fireEvent.click(document.querySelector(".widget-expanded-backdrop")!);
    fireEvent.keyDown(window, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(3);
  });

  test("Escape while typing in the filter box keeps the screen open", () => {
    const { onClose } = renderScreen();

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Filter items on the chart" }), { key: "Escape" });

    expect(onClose).not.toHaveBeenCalled();
  });

  test("refresh asks the page for new data", () => {
    const { context } = renderScreen();

    fireEvent.click(screen.getByRole("button", { name: "Refresh data" }));

    expect(context.refreshData).toHaveBeenCalledTimes(1);
  });
});

describe("widget settings panel", () => {
  test("editors can open it from the start and close it", () => {
    renderScreen({ is_settings_open_initially: true });

    expect(screen.getByRole("complementary", { name: "Widget settings" })).toBeInTheDocument();
    expect(screen.getByTestId("chart-settings-sections")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    expect(screen.queryByRole("complementary", { name: "Widget settings" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Widget settings" }));
    expect(screen.getByRole("complementary", { name: "Widget settings" })).toBeInTheDocument();
  });

  test("viewers never see it, even when asked to open it", () => {
    renderScreen({ context: { can_edit: false }, is_settings_open_initially: true });

    expect(screen.queryByRole("complementary", { name: "Widget settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Widget settings" })).toBeNull();
  });
});

describe("items table under the chart", () => {
  test("hidden at first, the split button shows every item of the board", () => {
    const { context } = renderScreen();
    expect(screen.queryByRole("region", { name: "Chart items" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Split view with table" }));

    expect(screen.getByRole("region", { name: "Chart items" })).toBeInTheDocument();
    expect(screen.getByText("All items")).toBeInTheDocument();
    expect(screen.getByText("Click the chart to filter")).toBeInTheDocument();
    expect(context.renderBoardsStack).toHaveBeenLastCalledWith([], null);

    fireEvent.click(screen.getByRole("button", { name: "Split view with table" }));
    expect(screen.queryByRole("region", { name: "Chart items" })).toBeNull();
  });

  test("picked table columns narrow the whole board table", () => {
    const { context } = renderScreen({ widget: widgetWith({ table_columns: ["number:budget"] }) });

    fireEvent.click(screen.getByRole("button", { name: "Split view with table" }));

    expect(context.renderBoardsStack).toHaveBeenLastCalledWith([], { 3: { item_ids: null, group_ids: [], visible_column_ids: ["20"] } });
  });

  test("a segment clicked on the card opens with only its items", () => {
    const { context } = renderScreen({ initial_selection: doneSelection() });

    expect(screen.getByTestId("chart-selection")).toHaveTextContent("Done");
    expect(screen.getByText("2 items")).toBeInTheDocument();
    expect(screen.queryByText("Click the chart to filter")).toBeNull();
    expect(context.renderBoardsStack).toHaveBeenLastCalledWith([], { 3: { item_ids: [1, 3], group_ids: [300], visible_column_ids: null } });
  });

  test("clicking a segment opens the table, the chip X shows every item again", () => {
    mocks.next_selection = doneSelection();
    renderScreen();

    fireEvent.click(screen.getByRole("button", { name: "Pick segment" }));
    expect(screen.getByRole("region", { name: "Chart items" })).toBeInTheDocument();
    expect(screen.getByText("2 items")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show all items" }));
    expect(screen.getByTestId("chart-selection")).toHaveTextContent("none");
    expect(screen.getByText("All items")).toBeInTheDocument();
  });

  test("Escape lets go of the picked segment first, then closes", () => {
    const { onClose } = renderScreen({ initial_selection: doneSelection() });

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("chart-selection")).toHaveTextContent("none");
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a segment that is no longer on the chart lets go by itself", () => {
    renderScreen({ initial_selection: { category_key: "gone", series_key: null, label: "Gone", color: "#000000" } });

    expect(screen.getByTestId("chart-selection")).toHaveTextContent("none");
    expect(screen.getByText("All items")).toBeInTheDocument();
  });

  test("a filter that leaves no items says so instead of an empty table", () => {
    vi.useFakeTimers();
    renderScreen();
    fireEvent.click(screen.getByRole("button", { name: "Split view with table" }));

    fireEvent.change(screen.getByRole("textbox", { name: "Filter items on the chart" }), { target: { value: "nothing matches" } });
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(screen.getByText("No items to show.")).toBeInTheDocument();
    expect(screen.getByText("0 items")).toBeInTheDocument();
    expect(screen.queryByTestId("boards-stack")).toBeNull();
  });
});

describe("screen filters", () => {
  test("typing narrows the chart after a short pause and the table follows it", () => {
    vi.useFakeTimers();
    const { context } = renderScreen();
    fireEvent.click(screen.getByRole("button", { name: "Split view with table" }));

    fireEvent.change(screen.getByRole("textbox", { name: "Filter items on the chart" }), { target: { value: "launch" } });
    expect(screen.getByText("All items")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(screen.getByText("Chart items")).toBeInTheDocument();
    expect(screen.getByText("2 items")).toBeInTheDocument();
    expect(context.renderBoardsStack).toHaveBeenLastCalledWith([], { 3: { item_ids: [1, 2], group_ids: [300], visible_column_ids: null } });
  });

  test("Clear filter empties the text, people and the widget's own filter", () => {
    const { onUpdateSettings } = renderScreen();
    expect(screen.queryByRole("button", { name: "Clear filter" })).toBeNull();

    fireEvent.change(screen.getByRole("textbox", { name: "Filter items on the chart" }), { target: { value: "launch" } });
    fireEvent.click(screen.getByRole("button", { name: "People 0" }));
    expect(screen.getByRole("button", { name: "People 1" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));

    expect(screen.getByRole("textbox", { name: "Filter items on the chart" })).toHaveValue("");
    expect(screen.getByRole("button", { name: "People 0" })).toBeInTheDocument();
    expect(onUpdateSettings).toHaveBeenLastCalledWith({ board_filters: {} });
    expect(screen.queryByRole("button", { name: "Clear filter" })).toBeNull();
  });

  test("the clear button in the text box empties it", () => {
    renderScreen();
    const input = screen.getByRole("textbox", { name: "Filter items on the chart" });

    fireEvent.change(input, { target: { value: "webinar" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear text filter" }));

    expect(input).toHaveValue("");
  });

  test("picking a person narrows the table to their items", () => {
    renderScreen();
    fireEvent.click(screen.getByRole("button", { name: "Split view with table" }));

    fireEvent.click(screen.getByRole("button", { name: "People 0" }));

    expect(screen.getByText("Chart items")).toBeInTheDocument();
    expect(screen.getByText("1 item")).toBeInTheDocument();
  });

  test("editors keep the widget's own filter for everyone, viewers only on this screen", () => {
    mocks.next_board_filters = { "3": { quick_filter_selections: { "10": ["a"] }, advanced_filter_rows: [], advanced_filter_operator: "and" } };

    const editor = renderScreen();
    fireEvent.click(screen.getByRole("button", { name: "Filter panel" }));
    expect(editor.onUpdateSettings).toHaveBeenCalledWith({ board_filters: mocks.next_board_filters });
    expect((mocks.chart_props?.widget as DashboardWidget).settings.board_filters).toEqual(mocks.next_board_filters);
  });

  test("viewers narrow the chart with the filter panel without saving it", () => {
    mocks.next_board_filters = { "3": { quick_filter_selections: { "10": ["a"] }, advanced_filter_rows: [], advanced_filter_operator: "and" } };

    const viewer = renderScreen({ context: { can_edit: false } });
    fireEvent.click(screen.getByRole("button", { name: "Filter panel" }));

    expect(viewer.onUpdateSettings).not.toHaveBeenCalled();
    expect((mocks.chart_props?.widget as DashboardWidget).settings.board_filters).toEqual(mocks.next_board_filters);
  });
});

describe("exports", () => {
  test("CSV exports the numbers on the chart, named after the widget", async () => {
    renderScreen();

    await openMenuItem("Export to CSV");

    expect(mocks.exports.exportChartCsv).toHaveBeenCalledWith(
      {
        headers: ["Status", "Items"],
        rows: [
          ["Done", 2],
          ["Stuck", 1],
        ],
      },
      "Campaign status"
    );
  });

  test("a funnel exports its stages", async () => {
    renderScreen({ widget: widgetWith({ chart_type: "funnel" }) });

    await openMenuItem("Export to CSV");

    const [table] = mocks.exports.exportChartCsv.mock.calls[0] as unknown as [{ headers: string[] }];
    expect(table.headers).toEqual(["Status", "Items", "Items", "From previous stage"]);
  });

  test("PNG, SVG and Print read the chart canvas on screen", async () => {
    renderScreen();

    await openMenuItem("Export to PNG");
    await openMenuItem("Export to SVG");
    await openMenuItem("Print");

    const canvas = document.querySelector("[data-chart-canvas]");
    expect(mocks.exports.exportChartPng).toHaveBeenCalledWith(canvas, "Campaign status", []);
    expect(mocks.exports.exportChartSvg).toHaveBeenCalledWith(canvas, "Campaign status", []);
    expect(mocks.exports.printChart).toHaveBeenCalledWith(canvas, "Campaign status", []);
    expect(mocks.toast.error).not.toHaveBeenCalled();
  });

  test("a pie chart exports its slices as the legend", async () => {
    renderScreen({ widget: widgetWith({ chart_type: "pie" }) });

    await openMenuItem("Export to SVG");

    expect(mocks.exports.exportChartSvg).toHaveBeenCalledWith(expect.anything(), "Campaign status", [
      { label: "Done", color: "#00c875" },
      { label: "Stuck", color: "#e2445c" },
    ]);
  });

  test("an untitled widget exports as Chart", async () => {
    renderScreen({ widget: { ...widgetWith(), title: "" } });

    await openMenuItem("Export to CSV");

    expect(mocks.exports.exportChartCsv).toHaveBeenCalledWith(expect.anything(), "Chart");
  });

  test("nothing drawn yet tells the user there is no chart to export", async () => {
    mocks.exports.exportChartPng.mockResolvedValue(false);
    renderScreen();

    await openMenuItem("Export to PNG");

    expect(mocks.toast.error).toHaveBeenCalledWith("There is no chart to export yet.");
  });

  test("a failed export asks the user to try again", async () => {
    mocks.exports.exportChartSvg.mockImplementation(() => {
      throw new Error("tainted canvas");
    });
    renderScreen();

    await openMenuItem("Export to SVG");

    expect(mocks.toast.error).toHaveBeenCalledWith("The chart could not be exported. Please try again.");
  });

  test("exports are off while the board data is loading", async () => {
    renderScreen({ context: { data: null } });

    fireEvent.click(screen.getByRole("button", { name: "More chart actions" }));
    const item = await screen.findByRole("menuitem", { name: "Export to CSV" });

    expect(item).toHaveAttribute("aria-disabled", "true");
  });
});
