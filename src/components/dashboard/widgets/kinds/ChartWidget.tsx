"use client";
import React, { useDeferredValue, useEffect, useMemo, useRef } from "react";
import type { ApexOptions } from "apexcharts";
import BoardChart from "@/components/board/chart/BoardChart";
import FunnelChart from "@/components/board/chart/FunnelChart";
import { CHART_BAR_RADIUS, CHART_COLORS, fadeChartColor } from "@/components/board/chart/chartDesign";
import { useTheme } from "@/context/ThemeContext";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import useElementSize from "../useElementSize";
import type { DashboardBenchmarkLine } from "@/types/dashboard";
import { buildChart, buildFunnel, chartBenchmarks, chartShape, formatCompact, sameChartSelection, type ChartResult, type ChartSelection } from "../widgetData";
import { WidgetEmpty, useDataWidgetGate } from "./WidgetState";
import type { WidgetBodyProps } from "./types";

/** A chart redraws from scratch at a new size: while a widget is being resized it waits for the drag to settle. */
const CHART_RESIZE_DELAY_MS = 120;

/** Default color of a benchmark line, monday's red. */
const BENCHMARK_COLOR = "#e2445c";

type ApexType = "bar" | "line" | "area" | "pie" | "donut" | "bubble";

/**
 * Past this many drawn points (categories times series) a chart skips its entry animation and
 * per point labels: on a big board they cost more than they show, and the chart appears at once.
 */
const LARGE_CHART_POINTS = 150;

/** Past this many categories the bars get no rounded corners and markers shrink, cheaper SVG paths. */
const DENSE_CATEGORIES = 120;

/** What a click hit, as ApexCharts reports it. */
type ApexPoint = { seriesIndex: number; dataPointIndex: number };

/**
 * The segment under a click: a category, and on split charts the series too. Pie slices and
 * bubbles colored per category carry the category in another index than bars do.
 */
const pointSelection = (result: ChartResult, point: ApexPoint, family: string, by_category: boolean): ChartSelection | null => {
  const is_category_series = family === "bubble" && by_category;
  const category = result.categories[is_category_series ? point.seriesIndex : point.dataPointIndex];
  if (!category) return null;
  const series = family === "pie" || is_category_series ? null : (result.series[point.seriesIndex] ?? null);
  if (result.has_split && series) {
    return { category_key: category.key, series_key: series.key, label: `${category.label} / ${series.name}`, color: series.color };
  }
  const color = family === "pie" || by_category || !series ? category.color : series.color;
  return { category_key: category.key, series_key: null, label: category.label, color };
};

/**
 * Chart widget, like monday.com's: every type of the chart gallery (bar, column, line, area,
 * pie, donut, bubble, stacked and 100% stacked) on an X axis (a status, people, date...
 * column, the groups or the boards). The Y axis counts items or adds up one or more numbers
 * columns: several columns draw one bar each per category, e.g. Estimate next to Actual.
 */
const ApexChartWidget: React.FC<WidgetBodyProps> = ({ widget, chart_selection = null, onChartSelect }) => {
  const gate = useDataWidgetGate("chart");
  const { data: live_data, filter: live_filter } = useDashboardWidgetContext();
  // A big board takes a moment to add up: typing in a filter stays instant, the chart follows.
  const data = useDeferredValue(live_data);
  const filter = useDeferredValue(live_filter);
  const { resolved_theme } = useTheme();
  const is_dark = resolved_theme === "dark";
  const { attach, ...size } = useElementSize<HTMLDivElement>(CHART_RESIZE_DELAY_MS);
  const settings = widget.settings;
  const chart_type = settings.chart_type ?? "bar";
  const shape = chartShape(chart_type);
  const is_pie = shape.family === "pie";
  const is_bubble = shape.family === "bubble";
  // Stacked lines draw as unfilled stacked areas: ApexCharts stacks areas, not lines.
  const is_stacked_line = shape.family === "line" && shape.stack !== "none";
  const apex_type: ApexType = is_pie ? (shape.is_donut ? "donut" : "pie") : shape.family === "funnel" ? "bar" : is_stacked_line ? "area" : shape.family;
  const benchmarks = useMemo(
    () => (is_pie || shape.stack === "percent" ? [] : chartBenchmarks(settings).filter((line): line is DashboardBenchmarkLine & { value: number } => typeof line.value === "number")),
    [settings, is_pie, shape.stack]
  );

  const result = useMemo(() => (data ? buildChart(data, settings, filter) : null), [data, settings, filter]);
  const is_selectable = !!onChartSelect;
  // ApexCharts keeps the handlers of its first render: they read the latest values from here.
  const select_ref = useRef({ result, onChartSelect, chart_selection });
  useEffect(() => {
    select_ref.current = { result, onChartSelect, chart_selection };
  }, [result, onChartSelect, chart_selection]);

  const options = useMemo<ApexOptions | null>(() => {
    if (!result) return null;
    const labels = result.categories.map((category) => category.label);
    const is_single = result.series.length <= 1;
    const point_count = labels.length * Math.max(result.series.length, 1);
    const is_large = point_count > LARGE_CHART_POINTS;
    const is_dense = labels.length > DENSE_CATEGORIES;
    const is_bar = shape.family === "bar";
    const is_stacked = shape.stack !== "none";
    const is_percent = shape.stack === "percent";
    // A lone series colors each bar (or bubble) by its category, several series keep one color each.
    const by_category = (is_bar || is_bubble) && is_single && !result.is_multi_measure && labels.length > 1;
    const selection = chart_selection;
    const selected_index = selection ? result.categories.findIndex((category) => category.key === selection.category_key) : -1;
    const selected_series = selection?.series_key ? result.series.findIndex((entry) => entry.key === selection.series_key) : -1;
    const has_selection = selected_index >= 0;
    // A picked segment keeps its color, every other one washes out, like monday's.
    const isPicked = (series_index: number, data_index: number) => data_index === selected_index && (selected_series < 0 || series_index === selected_series);
    const base_colors = is_pie || by_category ? result.categories.map((category) => category.color) : result.series.map((series) => series.color);
    const colors =
      !has_selection || shape.family === "line" || shape.family === "area"
        ? base_colors
        : is_pie || by_category
          ? base_colors.map((color, index) => (index === selected_index ? color : fadeChartColor(color)))
          : is_bubble
            ? base_colors.map((color, index) => (selected_series < 0 || index === selected_series ? color : fadeChartColor(color)))
            : base_colors.map(
                (color, series_index) =>
                  ({ dataPointIndex }: { dataPointIndex: number }) =>
                    isPicked(series_index, dataPointIndex) ? color : fadeChartColor(color)
              );

    const pick = (point: ApexPoint) => {
      const current = select_ref.current;
      if (!current.result || !current.onChartSelect || point.dataPointIndex < 0 || point.seriesIndex < 0) return;
      const next = pointSelection(current.result, point, shape.family, by_category);
      if (!next) return;
      current.onChartSelect(sameChartSelection(next, current.chart_selection) ? null : next);
    };
    // Bars, slices and bubbles report the clicked mark, lines and areas the hovered point.
    const is_point_family = shape.family === "line" || shape.family === "area";
    const events = !is_selectable
      ? {}
      : is_point_family
        ? {
            click: (_event: unknown, _chart: unknown, config: { seriesIndex?: number; dataPointIndex?: number }) =>
              pick({ seriesIndex: Math.max(config.seriesIndex ?? 0, 0), dataPointIndex: config.dataPointIndex ?? -1 }),
          }
        : { dataPointSelection: (_event: unknown, _chart: unknown, config: ApexPoint) => pick(config) };
    const show_labels = settings.show_labels ?? true;
    const highest = is_stacked
      ? Math.max(0, ...labels.map((_, index) => result.series.reduce((sum, entry) => sum + (entry.data[index] ?? 0), 0)))
      : Math.max(0, ...result.series.flatMap((entry) => entry.data.map((value) => value ?? 0)));
    const top_benchmark = Math.max(0, ...benchmarks.map((line) => line.value));
    const value_max = top_benchmark > highest ? Math.ceil(top_benchmark * 1.1) : undefined;
    const axis_style = { colors: CHART_COLORS.axis_text, fontSize: "12px" };
    const title_style = { color: CHART_COLORS.axis_text, fontWeight: 500, fontSize: "12px" };
    const formatValue = (value: number) => (is_percent ? `${Math.round(value)}%` : formatCompact(value));

    const annotations = benchmarks.map((line) => {
      const color = line.color || BENCHMARK_COLOR;
      return {
        [shape.is_horizontal ? "x" : "y"]: line.value,
        borderColor: color,
        strokeDashArray: 5,
        borderWidth: 1.5,
        label: {
          text: `${line.label?.trim() || "Benchmark"}: ${formatCompact(line.value)}`,
          position: shape.is_horizontal ? "top" : "right",
          textAnchor: "end",
          borderColor: color,
          orientation: "horizontal",
          style: { background: color, color: "#fff", fontSize: "11px", fontWeight: 600, padding: { left: 6, right: 6, top: 2, bottom: 3 } },
        },
      };
    });

    const category_axis = {
      labels: { style: axis_style, trim: true, hideOverlappingLabels: true },
      axisBorder: { color: CHART_COLORS.grid },
      axisTicks: { show: false },
      title: { text: result.x_label, style: title_style },
    };
    const value_axis = {
      labels: { style: axis_style, formatter: formatValue },
      title: { text: is_percent ? "Share" : result.y_label, style: title_style },
      ...(value_max !== undefined && !is_percent ? { max: value_max } : {}),
    };

    const axes = is_pie
      ? { labels }
      : is_bubble
        ? {
            // Bubbles sit on numbered slots, one per category, named by the labels below them.
            xaxis: {
              type: "numeric" as const,
              min: 0,
              max: labels.length + 1,
              tickAmount: labels.length + 1,
              labels: { style: axis_style, formatter: (value: string) => labels[Math.round(Number(value)) - 1] ?? "" },
              axisBorder: { color: CHART_COLORS.grid },
              axisTicks: { show: false },
              title: { text: result.x_label, style: title_style },
              tooltip: { enabled: false },
            },
            yaxis: { ...value_axis, min: 0 },
          }
        : shape.is_horizontal
          ? {
              // "Column" charts lay the bars on their side: categories go down the Y axis.
              xaxis: { ...category_axis, categories: labels, labels: { style: axis_style, formatter: (value: string) => formatValue(Number(value)) }, title: value_axis.title, ...(value_max !== undefined && !is_percent ? { max: value_max } : {}) },
              yaxis: { labels: { style: axis_style, maxWidth: 180 }, title: { text: result.x_label, style: title_style } },
            }
          : { xaxis: { ...category_axis, categories: labels }, yaxis: value_axis };

    return {
      chart: {
        type: apex_type,
        stacked: is_stacked,
        ...(is_percent ? { stackType: "100%" as const } : {}),
        toolbar: { show: false },
        zoom: { enabled: false },
        fontFamily: "inherit",
        foreColor: CHART_COLORS.axis_text,
        background: "transparent",
        animations: is_large ? { enabled: false } : { speed: 250 },
        parentHeightOffset: 0,
        events,
      },
      // The picked segment is drawn by `colors`, never by ApexCharts' own darker "active" state.
      states: { active: { allowMultipleDataPointsSelection: false, filter: { type: "none" } } },
      ...(annotations.length > 0 ? { annotations: shape.is_horizontal ? { xaxis: annotations } : { yaxis: annotations } } : {}),
      theme: { mode: is_dark ? "dark" : "light" },
      colors,
      ...axes,
      grid: {
        borderColor: CHART_COLORS.grid,
        strokeDashArray: 3,
        xaxis: { lines: { show: shape.is_horizontal } },
        yaxis: { lines: { show: !is_pie && !shape.is_horizontal } },
        padding: { left: 8, right: 8 },
      },
      legend: {
        // Bars colored per category already name them on the axis, a legend would repeat them.
        show: is_pie ? labels.length > 1 && labels.length <= 12 : !by_category && result.series.length > 1 && result.series.length <= 12,
        horizontalAlign: "center",
        position: "bottom",
        fontSize: "12.5px",
        labels: { colors: CHART_COLORS.axis_text },
        markers: { size: 6 },
        itemMargin: { horizontal: 8, vertical: 2 },
      },
      dataLabels: {
        // Pie slices keep their labels: a pie never has more slices than it can name.
        enabled: show_labels && !is_bubble && (is_pie || !is_large),
        formatter: (value: string | number | number[]) => (typeof value !== "number" ? "" : is_pie || is_percent ? `${Math.round(value)}%` : formatCompact(value)),
        offsetY: is_bar && !is_stacked && !shape.is_horizontal ? -18 : 0,
        offsetX: is_bar && !is_stacked && shape.is_horizontal ? 22 : 0,
        style: {
          fontSize: "11.5px",
          fontWeight: 600,
          colors: is_pie || (is_bar && is_stacked) ? ["#fff"] : [is_dark ? "#d5d8df" : "#323338"],
        },
        background: { enabled: shape.family === "line" || shape.family === "area", borderWidth: 0, opacity: 0.85, foreColor: is_dark ? "#d5d8df" : "#323338" },
        dropShadow: { enabled: false },
      },
      // Grouped bars keep a small gap between the bars of one category, like monday's.
      stroke:
        is_bar && result.is_multi_measure && !is_stacked
          ? { show: true, width: 4, colors: ["transparent"] }
          : { curve: shape.curve, width: shape.family === "line" ? 2.5 : shape.family === "area" ? 2 : is_pie ? 1 : 0, ...(is_pie ? { colors: [is_dark ? "#1f2a2a" : "#fff"] } : {}) },
      fill: is_stacked_line
        ? { type: "solid", opacity: 0 }
        : shape.family === "area"
          ? is_stacked
            ? { type: "solid", opacity: 0.55 }
            : { type: "gradient", gradient: { shadeIntensity: 0, opacityFrom: 0.45, opacityTo: 0.05, stops: [0, 95] } }
          : { opacity: is_bubble ? 0.8 : 1 },
      plotOptions: {
        bar: {
          horizontal: shape.is_horizontal,
          columnWidth: result.is_multi_measure && !is_stacked ? (labels.length > 6 ? "80%" : "62%") : labels.length > 8 ? "70%" : "48%",
          barHeight: labels.length > 8 ? "70%" : "52%",
          borderRadius: is_dense ? 0 : CHART_BAR_RADIUS,
          borderRadiusApplication: "end",
          borderRadiusWhenStacked: "last",
          distributed: by_category && is_bar,
          dataLabels: { position: is_stacked ? "center" : "top" },
        },
        bubble: { minBubbleRadius: 6, maxBubbleRadius: Math.max(14, Math.min(48, (size.width || 600) / Math.max(labels.length, 1) / 2.4)) },
        pie: { donut: { size: shape.is_donut ? "62%" : "0%", labels: { show: shape.is_donut, total: { show: true, label: "Total" } } } },
      },
      markers:
        shape.family === "line" || shape.family === "area"
          ? {
              size: is_dense ? 0 : shape.family === "line" ? 4 : 3,
              strokeWidth: 2,
              hover: { size: shape.family === "line" ? 6 : 5 },
              // The picked point grows on every series it covers.
              discrete: has_selection
                ? result.series.flatMap((entry, series_index) =>
                    isPicked(series_index, selected_index)
                      ? [{ seriesIndex: series_index, dataPointIndex: selected_index, size: 7, fillColor: entry.color, strokeColor: is_dark ? "#1f2a2a" : "#fff" }]
                      : []
                  )
                : [],
            }
          : { size: 0 },
      tooltip: {
        theme: is_dark ? "dark" : "light",
        shared: result.series.length > 1 && !is_pie && !is_bubble,
        intersect: is_bubble,
        // Never pass `x: undefined`: ApexCharts would drop its default `tooltip.x` and crash reading `x.show`.
        ...(is_bubble ? { x: { formatter: (value: number) => labels[Math.round(value) - 1] ?? "" } } : {}),
        y: { formatter: (value: number | null) => (value === null || value === undefined ? "No value" : value.toLocaleString()) },
        ...(is_bubble ? { z: { title: "" } } : {}),
      },
    } as ApexOptions;
  }, [result, shape, apex_type, is_pie, is_bubble, is_stacked_line, is_dark, settings.show_labels, benchmarks, size.width, chart_selection, is_selectable]);

  if (gate) return gate;
  if (!result || !options) return null;
  if (result.categories.length === 0) {
    return <WidgetEmpty kind="chart" title="Nothing to chart" hint="No items match this widget's data yet." />;
  }

  const by_category_bubbles = is_bubble && result.series.length <= 1 && !result.is_multi_measure;
  const series: ApexOptions["series"] = is_pie
    ? (result.series[0]?.data ?? []).map((value) => value ?? 0)
    : is_bubble
      ? by_category_bubbles
        ? result.categories.map((category, index) => {
            const value = result.series[0]?.data[index] ?? 0;
            return { name: category.label, data: [{ x: index + 1, y: value, z: value }] };
          })
        : result.series.map((entry) => ({ name: entry.name, data: entry.data.map((value, index) => ({ x: index + 1, y: value ?? 0, z: value ?? 0 })) }))
      : result.series.map((entry) => ({ name: entry.name, data: entry.data }));

  return (
    <div className="chart-widget">
      {result.is_multi_measure ? (
        <ul className="chart-widget__totals" aria-label="Totals">
          {result.series.map((entry) => (
            <li key={entry.key}>
              <span className="chart-widget__dot" style={{ background: entry.color }} />
              <span>{entry.name}</span>
              <strong>{formatCompact(entry.total)}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <div className="chart-widget__total">
          <strong>{formatCompact(result.total)}</strong>
          <span>{result.y_label === "Items" ? "items" : result.y_label.toLowerCase()}</span>
        </div>
      )}
      <div ref={attach} className="chart-widget__canvas" data-chart-canvas="" data-selectable={is_selectable || undefined}>
        {size.height > 40 && <BoardChart key={`${chart_type}-${size.width}`} type={apex_type} options={options} series={series} height={size.height} />}
      </div>
    </div>
  );
};

/** Funnel chart: status labels as stages, each counting the items that reached it, see `buildFunnel`. */
const FunnelWidget: React.FC<WidgetBodyProps> = ({ widget, chart_selection = null, onChartSelect }) => {
  const gate = useDataWidgetGate("chart");
  const { data: live_data, filter: live_filter } = useDashboardWidgetContext();
  const data = useDeferredValue(live_data);
  const filter = useDeferredValue(live_filter);
  const { attach, ...size } = useElementSize<HTMLDivElement>(CHART_RESIZE_DELAY_MS);
  const result = useMemo(() => (data ? buildFunnel(data, widget.settings, filter) : null), [data, widget.settings, filter]);

  if (gate) return gate;
  if (!result) return null;
  if (!result.column_label) return <WidgetEmpty kind="chart" title="No status column" hint="Add a Status column to build a funnel." />;
  if (result.stages.length === 0) return <WidgetEmpty kind="chart" title="No stages" hint="Pick the labels to show as stages." />;

  return (
    <div className="chart-widget">
      <div className="chart-widget__total">
        <strong>{formatCompact(result.stages[0].value)}</strong>
        <span>{result.y_label === "Items" ? "items" : result.y_label.toLowerCase()}</span>
      </div>
      <div ref={attach} className="chart-widget__canvas" data-chart-canvas="">
        {size.height > 40 && size.width > 80 && (
          <FunnelChart
            result={result}
            width={size.width}
            height={size.height}
            show_values={widget.settings.show_labels ?? true}
            selected_key={chart_selection?.category_key ?? null}
            onSelectStage={
              onChartSelect
                ? (stage) => {
                    const next: ChartSelection = { category_key: stage.key, series_key: null, label: stage.label, color: stage.color };
                    onChartSelect(sameChartSelection(next, chart_selection) ? null : next);
                  }
                : undefined
            }
          />
        )}
      </div>
    </div>
  );
};

/**
 * Chart widget, like monday.com's. Funnels have their own renderer, every other type runs on
 * ApexCharts.
 */
const ChartWidget: React.FC<WidgetBodyProps> = (props) =>
  props.widget.settings.chart_type === "funnel" ? <FunnelWidget {...props} /> : <ApexChartWidget {...props} />;

export default ChartWidget;
