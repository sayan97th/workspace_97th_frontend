import { describe, expect, test } from "vitest";
import type { DashboardDataBoard } from "@/types/dashboard";
import { DEFAULT_CHART_SETTINGS, toChartSettings } from "@/components/board/chart/chartSettings";

const board: DashboardDataBoard = {
  id: 1,
  label: "Design",
  columns: [
    { id: "5", label: "Status", type: "status", options: [] },
    { id: "6", label: "Estimate", type: "number", options: [] },
  ],
  groups: [],
  items: [],
};

describe("Chart tab settings", () => {
  test("a new chart starts from the defaults, empty values hidden", () => {
    expect(toChartSettings({}, board)).toMatchObject({ ...DEFAULT_CHART_SETTINGS, show_empty_values: false });
  });

  test("a chart saved before multi series keeps its columns", () => {
    const settings = toChartSettings(
      { chart_type: "stacked_bar", group_by_column_id: "5", split_by_column_id: "__group__", aggregate_fn: "sum", value_column_id: "6", date_bucket: "day" },
      board
    );
    expect(settings).toMatchObject({
      chart_type: "stacked_bar",
      x_axis: "status:status",
      split_by: "__group__",
      value_column: "number:estimate",
      date_bucket: "day",
      y_columns: [{ column: "number:estimate", aggregate: "sum" }],
    });
  });

  test("version 2 settings are read as saved", () => {
    const widget = { chart_type: "bar" as const, y_columns: [{ column: "number:estimate", aggregate: "sum" as const }], show_empty_values: true };
    expect(toChartSettings({ version: 2, widget }, board)).toMatchObject(widget);
  });
});
