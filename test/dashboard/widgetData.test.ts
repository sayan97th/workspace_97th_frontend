import { describe, expect, test } from "vitest";
import type { DashboardDataBoard, DashboardWidgetData } from "@/types/dashboard";
import {
  BOARD_DIMENSION,
  buildBattery,
  buildChart,
  buildDated,
  buildFiles,
  buildNumbers,
  filteredItems,
} from "@/components/dashboard/widgets/widgetData";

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

const no_filter = { search_query: "", person_ids: [] };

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
    expect(filteredItems(data.boards, { search_query: "war", person_ids: [] }).map((entry) => entry.name)).toEqual(["War and Peace"]);
    expect(filteredItems(data.boards, { search_query: "", person_ids: ["7"] }).map((entry) => entry.name)).toEqual(["The Book Thief"]);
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
});
