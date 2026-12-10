import { describe, expect, test } from "vitest";
import type { DashboardDataBoard, DashboardWidgetData } from "@/types/dashboard";
import {
  BOARD_DIMENSION,
  buildBattery,
  TOP_GROUP,
  buildChart,
  buildDated,
  buildFunnel,
  chartBenchmarks,
  chartGroupKey,
  chartShape,
  hasAxes,
  buildFiles,
  buildNumbers,
  chartLevel,
  chartSegmentItems,
  filteredItems,
} from "@/components/dashboard/widgets/widgetData";
import { buildBoardScopes, buildColumnScopes } from "@/components/board/chart/chartItemsTable";

const status_options = [
  { id: "a", label: "Done", color: "#00c875" },
  { id: "b", label: "Working on it", color: "#fdab3d" },
];

const board = (id: number, label: string, items: DashboardDataBoard["items"], status_id = "10"): DashboardDataBoard => ({
  id,
  label,
  columns: [
    { id: status_id, label: "Status", type: "status", options: status_options },
    { id: "20", label: "Price", type: "number", options: [] },
    { id: "30", label: "Owner", type: "people", options: [] },
    { id: "40", label: "Due", type: "date", options: [] },
    { id: "50", label: "Covers", type: "files", options: [] },
  ],
  groups: [{ id: id * 100, name: "Kids Fiction", color: "#579bfc" }],
  items,
});

const item = (id: number, name: string, values: Record<string, unknown>, group_id = 100) => ({ id, name, group_id, created_at: null, values });

const data: DashboardWidgetData = {
  boards: [
    board(1, "Deliveries", [
      item(1, "The Book Thief", { "10": "a", "20": "10", "30": ["7"], "40": "2026-12-03" }),
      item(2, "War and Peace", { "10": "b", "20": "30", "40": "2026-12-18" }),
    ]),
    // Same "Status" column on another board, with a different column id: merged by name.
    board(2, "Orders", [item(3, "Songbirds", { "11": "a", "20": 5, "50": [{ id: "f1", file_name: "cover.png", url: "https://x/cover.png", mime_type: "image/png", size_bytes: 10 }] }, 200)], "11"),
  ],
  people: [{ id: "7", full_name: "Alex Kim", profile_photo_url: null }],
  is_truncated: false,
  max_items: 5000,
};

const no_filter = { search_query: "", person_ids: [], board_filters: {}, current_person_id: null };

describe("dashboard widget data", () => {
  test("a chart counts items per status label across boards", () => {
    const chart = buildChart(data, {}, no_filter);
    expect(chart.categories.map((category) => category.label)).toEqual(["Done", "Working on it"]);
    expect(chart.series[0].data).toEqual([2, 1]);
    expect(chart.total).toBe(3);
  });

  test("a chart can sum a numbers column per board", () => {
    const chart = buildChart(data, { x_axis: BOARD_DIMENSION, aggregate: "sum", value_column: "number:price" }, no_filter);
    expect(chart.categories.map((category) => category.label)).toEqual(["Deliveries", "Orders"]);
    expect(chart.series[0].data).toEqual([40, 5]);
  });

  test("the dashboard filter narrows by name and by person", () => {
    expect(filteredItems(data.boards, { ...no_filter, search_query: "war" }).map((entry) => entry.name)).toEqual(["War and Peace"]);
    expect(filteredItems(data.boards, { ...no_filter, person_ids: ["7"] }).map((entry) => entry.name)).toEqual(["The Book Thief"]);
  });

  test("numbers sums by default when a numbers column exists", () => {
    expect(buildNumbers(data, {}, no_filter)).toMatchObject({ value: 45, label: "Sum of Price" });
    expect(buildNumbers(data, { aggregate: "average", value_column: "number:price" }, no_filter).value).toBe(15);
  });

  test("battery reports the done share", () => {
    const battery = buildBattery(data, {}, no_filter);
    expect(battery.done_percent).toBe(67);
    expect(battery.total).toBe(3);
  });

  test("calendar entries carry their status color", () => {
    const dated = buildDated(data, {}, no_filter);
    expect(dated.entries.map((entry) => [entry.item.name, entry.start, entry.color])).toEqual([
      ["The Book Thief", "2026-12-03", "#00c875"],
      ["War and Peace", "2026-12-18", "#fdab3d"],
    ]);
  });

  test("the files gallery lists every file with its item", () => {
    const files = buildFiles(data, {}, no_filter);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ file_name: "cover.png", item: { name: "Songbirds" } });
  });

  test("a widget can read only some boards", () => {
    expect(buildChart(data, { board_ids: [2] }, no_filter).total).toBe(1);
  });

  test("a board's quick filter narrows only that board, values are Or and columns are And", () => {
    const board_filters = {
      "1": { quick_filter_selections: { "10": ["a", "b"], "30": ["7"] }, advanced_filter_rows: [], advanced_filter_operator: "and" as const },
    };
    const names = filteredItems(data.boards, { ...no_filter, board_filters }, data.people).map((entry) => entry.name);
    expect(names).toEqual(["The Book Thief", "Songbirds"]);
  });

  test("the group column and blank values can be picked", () => {
    const by_group = { "2": { quick_filter_selections: { __group__: ["999"] }, advanced_filter_rows: [], advanced_filter_operator: "and" as const } };
    expect(filteredItems(data.boards, { ...no_filter, board_filters: by_group }, data.people).map((entry) => entry.name)).toEqual([
      "The Book Thief",
      "War and Peace",
    ]);
    const unassigned = { "1": { quick_filter_selections: { "30": ["__blank__"] }, advanced_filter_rows: [], advanced_filter_operator: "and" as const } };
    expect(filteredItems(data.boards, { ...no_filter, board_filters: unassigned }, data.people).map((entry) => entry.name)).toContain(
      "War and Peace"
    );
  });

  test("advanced rules use the board filter engine and incomplete rules narrow nothing", () => {
    const board_filters = {
      "1": {
        quick_filter_selections: {},
        advanced_filter_rows: [
          { id: "r1", column_id: "20", condition: "greater_than" as const, value: "15" },
          { id: "r2", column_id: null, condition: null, value: "" },
        ],
        advanced_filter_operator: "and" as const,
      },
    };
    const names = filteredItems(data.boards, { ...no_filter, board_filters }, data.people).map((entry) => entry.name);
    expect(names).toEqual(["War and Peace", "Songbirds"]);
    expect(buildChart(data, { board_ids: [1] }, { ...no_filter, board_filters }).total).toBe(1);
  });
});

describe("chart widget: several Y axis columns, empty values and filters", () => {
  const day = (offset: number) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  // Monday of this week, so "this week" items never cross into the next one.
  const monday_offset = -((new Date().getDay() + 6) % 7);
  const this_week = day(monday_offset + 1);
  const next_week = day(monday_offset + 8);

  const design_board: DashboardDataBoard = {
    id: 9,
    label: "Design",
    columns: [
      { id: "1", label: "Designer", type: "people", options: [] },
      { id: "2", label: "Due", type: "date", options: [] },
      { id: "3", label: "Estimate", type: "number", options: [] },
      { id: "4", label: "Actual", type: "number", options: [] },
    ],
    groups: [{ id: 1, name: "Tasks", color: "#579bfc" }],
    items: [
      item(1, "Task A", { "1": ["10"], "2": this_week, "3": 10, "4": 8 }, 1),
      item(2, "Task B", { "1": ["10"], "2": this_week, "3": 20, "4": 25 }, 1),
      item(3, "Task C", { "1": ["20"], "2": this_week, "3": 30, "4": 35 }, 1),
      item(4, "Task D", { "1": ["20"], "2": next_week, "3": 40, "4": 45 }, 1),
      item(5, "Task E", { "2": this_week, "3": 15, "4": 12 }, 1),
      item(6, "Task F", { "1": ["20"], "2": this_week, "3": 5 }, 1),
    ],
  };
  const design: DashboardWidgetData = {
    boards: [design_board],
    people: [
      { id: "10", full_name: "Jamie", profile_photo_url: null },
      { id: "20", full_name: "Rachel", profile_photo_url: null },
    ],
    is_truncated: false,
    max_items: 5000,
  };
  const due_this_week = {
    "9": {
      quick_filter_selections: {},
      advanced_filter_rows: [{ id: "r1", column_id: "2", condition: "is" as const, value: "this_week" }],
      advanced_filter_operator: "and" as const,
    },
  };
  const estimate_vs_actual = {
    x_axis: "people:designer",
    y_columns: [
      { column: "number:estimate", aggregate: "sum" as const },
      { column: "number:actual", aggregate: "sum" as const },
    ],
  };

  test("two numbers columns chart side by side, filtered to this week, without a No value bar", () => {
    const chart = buildChart(design, estimate_vs_actual, { ...no_filter, board_filters: due_this_week });
    expect(chart.is_multi_measure).toBe(true);
    expect(chart.categories.map((category) => category.label)).toEqual(["Jamie", "Rachel"]);
    expect(chart.series.map((series) => series.name)).toEqual(["Estimate", "Actual"]);
    // Task D is next week, Task E has no designer, Task F has no Actual but keeps its Estimate.
    expect(chart.series[0].data).toEqual([30, 35]);
    expect(chart.series[1].data).toEqual([33, 35]);
    expect(chart.series.map((series) => series.total)).toEqual([65, 68]);
  });

  test("the widget's own filter narrows items before they are added up", () => {
    const chart = buildChart(design, { ...estimate_vs_actual, board_filters: due_this_week }, no_filter);
    expect(chart.series[0].data).toEqual([30, 35]);
  });

  test("Show empty values brings the No value category back", () => {
    const chart = buildChart(design, { ...estimate_vs_actual, show_empty_values: true }, no_filter);
    expect(chart.categories.map((category) => category.label)).toEqual(["Jamie", "Rachel", "No value"]);
    expect(chart.series[0].data).toEqual([30, 75, 15]);
  });

  test("an empty number is no measurement, not a zero", () => {
    const only_f = { "9": { quick_filter_selections: {}, advanced_filter_rows: [{ id: "r1", column_id: "4", condition: "is_empty" as const, value: "" }], advanced_filter_operator: "and" as const } };
    const chart = buildChart(design, { ...estimate_vs_actual, board_filters: only_f }, no_filter);
    expect(chart.series[0].data).toEqual([5]);
    expect(chart.series[1].data).toEqual([null]);
  });

  test("each series keeps its own function and label", () => {
    const chart = buildChart(
      design,
      {
        x_axis: "people:designer",
        y_columns: [
          { column: "number:estimate", aggregate: "max", label: "Biggest estimate" },
          { column: "__count__", aggregate: "count" },
        ],
      },
      no_filter
    );
    expect(chart.series.map((series) => series.name)).toEqual(["Biggest estimate", "Count"]);
    expect(chart.series[0].data).toEqual([20, 40]);
    expect(chart.series[1].data).toEqual([2, 3]);
  });

  test("charts saved with one column keep working and sort by bar height", () => {
    const chart = buildChart(design, { x_axis: "people:designer", aggregate: "sum", value_column: "number:actual", sort_by: "y_desc" }, no_filter);
    expect(chart.is_multi_measure).toBe(false);
    expect(chart.y_label).toBe("Sum of Actual");
    expect(chart.categories.map((category) => category.label)).toEqual(["Rachel", "Jamie"]);
    expect(chart.series[0].data).toEqual([80, 33]);
  });
});

describe("chart widget: funnel, groups, customization and cumulative", () => {
  const stage_options = [
    { id: "s1", label: "New", color: "#c4c4c4" },
    { id: "s2", label: "Discovery", color: "#0086c0" },
    { id: "s3", label: "Proposal", color: "#784bd1" },
    { id: "s4", label: "Won", color: "#00c875" },
  ];
  const deals: DashboardWidgetData = {
    boards: [
      {
        id: 9,
        label: "Deals",
        columns: [
          { id: "1", label: "Stage", type: "status", options: stage_options },
          { id: "2", label: "Deal Value", type: "number", options: [] },
        ],
        groups: [
          { id: 1, name: "Open", color: "#579bfc" },
          { id: 2, name: "Closed", color: "#00c875" },
        ],
        items: [
          item(1, "A", { "1": "s1", "2": 100 }, 1),
          item(2, "B", { "1": "s1", "2": 50 }, 1),
          item(3, "C", { "1": "s2", "2": 40 }, 1),
          item(4, "D", { "1": "s3", "2": 30 }, 2),
          item(5, "E", { "1": "s4", "2": 20 }, 2),
          item(6, "F", { "2": 999 }, 2),
        ],
      },
    ],
    people: [],
    is_truncated: false,
    max_items: 5000,
  };

  test("each funnel stage counts the items that reached it, and conversion is last over first", () => {
    const funnel = buildFunnel(deals, { chart_type: "funnel" }, no_filter);
    expect(funnel.stages.map((stage) => [stage.label, stage.value])).toEqual([
      ["New", 5],
      ["Discovery", 3],
      ["Proposal", 2],
      ["Won", 1],
    ]);
    expect(funnel.stages[1].percent_of_previous).toBe(60);
    expect(funnel.conversion).toBe(20);
  });

  test("hidden stages still flow through the funnel, and the order follows the drag", () => {
    const funnel = buildFunnel(
      deals,
      { chart_type: "funnel", funnel_order: ["new", "proposal", "discovery", "won"], funnel_hidden: ["discovery"], y_columns: [{ column: "number:deal value", aggregate: "sum" }] },
      no_filter
    );
    // Proposal now sits before Discovery: it counts C (Discovery) and E (Won) too.
    expect(funnel.stages.map((stage) => [stage.label, stage.value])).toEqual([
      ["New", 240],
      ["Proposal", 90],
      ["Won", 20],
    ]);
    expect(funnel.labels.find((label) => label.key === "discovery")?.is_hidden).toBe(true);
  });

  test("funnel colors follow the display option", () => {
    expect(buildFunnel(deals, { chart_type: "funnel" }, no_filter).stages.map((stage) => stage.color)).toEqual(["#2783c5", "#2783c5", "#2783c5", "#60943f"]);
    expect(buildFunnel(deals, { chart_type: "funnel", funnel_color_mode: "status" }, no_filter).stages[1].color).toBe("#0086c0");
  });

  test("Choose groups keeps only the picked groups, Top group follows the first one", () => {
    expect(buildChart(deals, { group_ids: [chartGroupKey(9, 2)] }, no_filter).item_count).toBe(2);
    expect(buildChart(deals, { group_ids: [chartGroupKey(9, TOP_GROUP)] }, no_filter).item_count).toBe(3);
  });

  test("Customize labels renames, recolors and reorders categories", () => {
    const chart = buildChart(deals, { category_styles: { won: { label: "Closed won", color: "#ff158a" } }, category_order: ["won", "new"] }, no_filter);
    expect(chart.categories.map((category) => category.label)).toEqual(["Closed won", "New", "Discovery", "Proposal"]);
    expect(chart.categories[0]).toMatchObject({ color: "#ff158a", base_label: "Won", base_color: "#00c875" });
  });

  test("Cumulative adds up every point before", () => {
    const chart = buildChart(deals, { is_cumulative: true }, no_filter);
    expect(chart.series[0].data).toEqual([2, 3, 4, 5]);
    expect(buildChart(deals, { is_cumulative: true, chart_type: "pie" }, no_filter).series[0].data).toEqual([2, 1, 1, 1]);
  });
});

describe("chart widget: gallery types, top/bottom, benchmarks, vote and the items table", () => {
  test("every gallery type has a shape, unknown types draw as bars", () => {
    expect(chartShape("stacked_column_100")).toMatchObject({ family: "bar", is_horizontal: true, stack: "percent" });
    expect(chartShape("line_stepped")).toMatchObject({ family: "line", curve: "stepline" });
    expect(chartShape("stacked_line")).toMatchObject({ family: "line", stack: "normal" });
    expect(chartShape("stacked_line_100")).toMatchObject({ family: "line", stack: "percent" });
    expect(chartShape("donut")).toMatchObject({ family: "pie", is_donut: true });
    expect(chartShape("radar")).toMatchObject({ family: "bar", stack: "none" });
    expect(hasAxes("area")).toBe(true);
    expect(hasAxes("pie")).toBe(false);
  });

  test("Show only top/bottom items keeps the highest or lowest categories in their order", () => {
    const counts = (chart: ReturnType<typeof buildChart>) => chart.categories.map((category, index) => [category.label, chart.series[0].data[index]]);
    expect(counts(buildChart(data, { category_limit: { mode: "top", count: 1 } }, no_filter))).toEqual([["Done", 2]]);
    expect(counts(buildChart(data, { category_limit: { mode: "bottom", count: 1 } }, no_filter))).toEqual([["Working on it", 1]]);
  });

  test("benchmark lines read the older single line too", () => {
    expect(chartBenchmarks({ benchmark_value: 40, benchmark_label: "Capacity" })).toEqual([{ value: 40, label: "Capacity" }]);
    expect(chartBenchmarks({ benchmarks: [], benchmark_value: 40 })).toEqual([]);
  });

  test("a Vote column adds up its votes on the Y-axis", () => {
    const voted: DashboardWidgetData = {
      ...data,
      boards: [{ ...data.boards[0], columns: [...data.boards[0].columns, { id: "60", label: "Votes", type: "vote", options: [] }], items: [item(1, "A", { "10": "a", "60": ["1", "2"] }), item(2, "B", { "10": "a", "60": ["3"] })] }],
    };
    expect(buildChart(voted, { y_columns: [{ column: "vote:votes", aggregate: "sum" }] }, no_filter).series[0].data).toEqual([3]);
  });

  test("the board tables under the chart keep the picked columns of each board", () => {
    const chart = buildChart(data, {}, no_filter);
    const scopes = buildBoardScopes(chart.items, data.boards, ["__name__", "status:status", "number:price"]);
    expect(scopes[1]).toEqual({ item_ids: [1, 2], group_ids: [100], visible_column_ids: ["10", "20"] });
    // Same "Status" column, its own id on the other board.
    expect(scopes[2]).toEqual({ item_ids: [3], group_ids: [200], visible_column_ids: ["11", "20"] });
    expect(buildBoardScopes(chart.items, data.boards, undefined)[1].visible_column_ids).toBeNull();
    expect(buildBoardScopes(chart.items, data.boards, ["__name__"])[1].visible_column_ids).toEqual([]);
    expect(buildColumnScopes(data.boards, [])).toBeNull();
    expect(buildColumnScopes(data.boards, ["status:status"])?.[2]).toEqual({ item_ids: null, group_ids: [], visible_column_ids: ["11"] });
  });
});

describe("chart widget: clicked segments", () => {
  test("a category lists the items behind its bar", () => {
    const chart = buildChart(data, {}, no_filter);
    const done = chart.categories.find((category) => category.label === "Done")!;
    const items = chartSegmentItems(chart, { category_key: done.key, series_key: null, label: "Done", color: done.color });
    expect(items.map((entry) => entry.name)).toEqual(["The Book Thief", "Songbirds"]);
  });

  test("a split segment lists only the items of its series", () => {
    const chart = buildChart(data, { split_by: BOARD_DIMENSION }, no_filter);
    expect(chart.has_split).toBe(true);
    const done = chart.categories.find((category) => category.label === "Done")!;
    const orders = chart.series.find((entry) => entry.name === "Orders")!;
    const items = chartSegmentItems(chart, { category_key: done.key, series_key: orders.key, label: "", color: "" });
    expect(items.map((entry) => entry.name)).toEqual(["Songbirds"]);
  });

  test("a funnel stage lists the items that reached it", () => {
    const funnel = buildFunnel(data, { x_axis: "status:status", funnel_order: ["working on it", "done"] }, no_filter);
    expect(funnel.stage_items["working on it"].map((entry) => entry.name).sort()).toEqual(["Songbirds", "The Book Thief", "War and Peace"]);
    expect(funnel.stage_items["done"].map((entry) => entry.name).sort()).toEqual(["Songbirds", "The Book Thief"]);
  });

  test("subitem segments point the board table at their parent rows", () => {
    const with_subitems: DashboardWidgetData = {
      ...data,
      boards: [
        {
          ...data.boards[0],
          subitem_columns: [{ id: "90", label: "Stage", type: "status", options: status_options }],
          subitems: [
            { ...item(11, "Edit", { "90": "a" }), parent_id: 1 },
            { ...item(12, "Print", { "90": "a" }), parent_id: 1 },
            { ...item(13, "Ship", { "90": "b" }), parent_id: 2 },
          ],
        },
      ],
    };
    const chart = buildChart(with_subitems, { x_axis: "subitem:status:stage" }, no_filter);
    const done = chart.categories.find((category) => category.label === "Done")!;
    const items = chartSegmentItems(chart, { category_key: done.key, series_key: null, label: "Done", color: done.color });
    expect(buildBoardScopes(items, with_subitems.boards, undefined)[1].item_ids).toEqual([1]);
  });
});

describe("chart widget: Subitems of X-axis", () => {
  const with_subitems: DashboardWidgetData = {
    ...data,
    boards: [
      {
        ...data.boards[0],
        groups: [
          { id: 100, name: "Kids Fiction", color: "#579bfc" },
          { id: 101, name: "Classics", color: "#a25ddc" },
        ],
        subitem_columns: [
          { id: "90", label: "Stage", type: "status", options: status_options },
          { id: "91", label: "Hours", type: "number", options: [] },
        ],
        subitems: [
          { ...item(11, "Edit", { "90": "a", "91": 2 }), parent_id: 1 },
          { ...item(12, "Print", { "90": "a", "91": 3 }), parent_id: 1 },
          { ...item(13, "Ship", { "90": "b", "91": 4 }, 101), parent_id: 2 },
        ],
      },
    ],
  };
  // War and Peace sits in the second group.
  with_subitems.boards[0].items = with_subitems.boards[0].items.map((entry) => (entry.id === 2 ? { ...entry, group_id: 101 } : entry));

  test("a subitem column on the X-axis counts subitems by their own labels", () => {
    const chart = buildChart(with_subitems, { x_axis: "subitem:status:stage" }, no_filter);
    expect(chart.categories.map((category) => category.label)).toEqual(["Done", "Working on it"]);
    expect(chart.series[0].data).toEqual([2, 1]);
    expect(chart.x_label).toBe("Stage");
    expect(chart.y_label).toBe("Subitems");
  });

  test("the Y-axis sums subitem numbers, and filters and groups run on the parents", () => {
    const settings = { x_axis: "subitem:status:stage", y_columns: [{ column: "number:hours", aggregate: "sum" as const }] };
    expect(buildChart(with_subitems, settings, no_filter).series[0].data).toEqual([5, 4]);
    expect(buildChart(with_subitems, settings, { ...no_filter, search_query: "war" }).series[0].data).toEqual([4]);
    expect(buildChart(with_subitems, { ...settings, group_ids: [chartGroupKey(1, 100)] }, no_filter).series[0].data).toEqual([5]);
  });

  test("the level swaps in the subitem columns only for a subitem X-axis", () => {
    expect(chartLevel(with_subitems.boards, { x_axis: "status:status" }).is_subitems).toBe(false);
    const level = chartLevel(with_subitems.boards, { x_axis: "subitem:status:stage" });
    expect(level.x_axis).toBe("status:stage");
    expect(level.boards[0].columns.map((column) => column.label)).toEqual(["Stage", "Hours"]);
  });
});

describe("chart widget: big boards", () => {
  const STATUS_KEYS = ["a", "b", ""];

  /** A board of `count` items, a status and a price each, some without a status. */
  const bigData = (count: number): DashboardWidgetData => ({
    boards: [
      board(
        9,
        "Big board",
        Array.from({ length: count }, (_, index) =>
          item(index + 1, `Item ${index}`, { ...(STATUS_KEYS[index % 3] ? { "10": STATUS_KEYS[index % 3] } : {}), "20": index % 10, "30": [String(index % 4)] })
        )
      ),
    ],
    people: [],
    is_truncated: false,
    max_items: 50000,
  });

  test("30,000 items add up to the right numbers, quickly", () => {
    const big = bigData(30000);
    const started = performance.now();
    const chart = buildChart(big, { y_columns: [{ column: "__count__", aggregate: "count" }, { column: "number:price", aggregate: "sum" }] }, no_filter);
    const elapsed = performance.now() - started;

    expect(chart.categories.map((category) => category.label)).toEqual(["Done", "Working on it"]);
    expect(chart.series[0].data).toEqual([10000, 10000]);
    // Prices 0..9 repeat every 10 items, status every 3: each status holds every price 1,000 times.
    expect(chart.series[1].data).toEqual([45000, 45000]);
    expect(chart.item_count).toBe(20000);
    // Generous bound, a slow CI machine included. The engine used to scan options per item.
    expect(elapsed).toBeLessThan(1500);
  });

  test("equal payload, settings and filter give the same result object, a change recomputes", () => {
    const big = bigData(3000);
    const first = buildChart(big, { x_axis: "people:owner" }, no_filter);
    // Identity checks as booleans: `toBe` deep compares on a mismatch, slow on results this big.
    expect(buildChart(big, { x_axis: "people:owner" }, { ...no_filter }) === first).toBe(true);
    expect(buildFunnel(big, {}, no_filter) === buildFunnel(big, {}, no_filter)).toBe(true);

    const searched = buildChart(big, { x_axis: "people:owner" }, { ...no_filter, search_query: "item 1" });
    expect(searched === first).toBe(false);
    expect(searched.item_count).toBeLessThan(first.item_count);

    // A refreshed payload is new data: nothing is reused from the old one.
    expect(buildChart(bigData(3000), { x_axis: "people:owner" }, no_filter) === first).toBe(false);
  });

  test("filtering reuses the board's items, it never copies them", () => {
    const big = bigData(100);
    const all = filteredItems(big.boards, no_filter);
    const searched = filteredItems(big.boards, { ...no_filter, search_query: "item 9" });
    expect(searched.every((entry) => all.includes(entry))).toBe(true);
    expect(searched[0].board === big.boards[0]).toBe(true);
  });
});
