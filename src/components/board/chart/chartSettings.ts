import type { DashboardAggregate, DashboardDataBoard, DashboardDateBucket, DashboardWidgetSettings } from "@/types/dashboard";
import { COUNT_SERIES, GROUP_DIMENSION, columnKey } from "@/components/dashboard/widgets/widgetData";
import { CHART_GROUP_SENTINEL, type BoardChartConfig } from "./types";

/** What a brand new Chart tab starts from: the widget engine picks the columns from the board. */
export const DEFAULT_CHART_SETTINGS: DashboardWidgetSettings = {
  chart_type: "bar",
  date_bucket: "month",
  show_labels: true,
  show_empty_values: false,
  sort_by: "default",
};

const LEGACY_AGGREGATES: DashboardAggregate[] = ["count", "sum", "average"];

/**
 * A Chart tab's settings on the widget engine. Version 2 configs carry them as they are.
 * Charts saved before point at columns by id (`group_by_column_id`...), which become the
 * widget engine's column keys here, so an old chart opens exactly as it was configured.
 */
export const toChartSettings = (config: Partial<BoardChartConfig> | null | undefined, board: DashboardDataBoard | null): DashboardWidgetSettings => {
  if (!config) return DEFAULT_CHART_SETTINGS;
  if ((config.version ?? 1) >= 2 && config.widget) return { ...DEFAULT_CHART_SETTINGS, ...config.widget };

  const keyOf = (column_id: string | null | undefined): string | null => {
    if (!column_id) return null;
    if (column_id === CHART_GROUP_SENTINEL) return GROUP_DIMENSION;
    const column = board?.columns.find((entry) => entry.id === String(column_id));
    return column ? columnKey(column) : null;
  };

  const aggregate: DashboardAggregate = LEGACY_AGGREGATES.includes(config.aggregate_fn as DashboardAggregate) ? (config.aggregate_fn as DashboardAggregate) : "count";
  const value_column = keyOf(config.value_column_id);
  const date_bucket: DashboardDateBucket = config.date_bucket === "day" || config.date_bucket === "week" ? config.date_bucket : "month";

  return {
    ...DEFAULT_CHART_SETTINGS,
    chart_type: config.chart_type ?? "bar",
    x_axis: keyOf(config.group_by_column_id),
    split_by: keyOf(config.split_by_column_id),
    aggregate,
    value_column,
    date_bucket,
    y_columns: [aggregate === "count" || !value_column ? { column: COUNT_SERIES, aggregate: "count" } : { column: value_column, aggregate }],
  };
};
