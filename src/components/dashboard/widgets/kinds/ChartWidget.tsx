"use client";
import React, { useMemo } from "react";
import type { ApexOptions } from "apexcharts";
import BoardChart from "@/components/board/chart/BoardChart";
import FunnelChart from "@/components/board/chart/FunnelChart";
import { CHART_BAR_RADIUS, CHART_COLORS } from "@/components/board/chart/chartDesign";
import { useTheme } from "@/context/ThemeContext";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import useElementSize from "../useElementSize";
import { buildChart, buildFunnel, formatCompact } from "../widgetData";
import { WidgetEmpty, useDataWidgetGate } from "./WidgetState";
import type { WidgetBodyProps } from "./types";

const BENCHMARK_COLOR = "#e2445c";

/**
 * Chart widget, like monday.com's: bar, stacked bar, line, pie or donut of the connected
 * boards' items, on an X axis (a status, people, date... column, the groups or the boards).
 * The Y axis counts items or adds up one or more numbers columns: several columns draw one
 * bar each per category (grouped, or stacked on "Stacked"), e.g. Estimate next to Actual.
 */
const ApexChartWidget: React.FC<WidgetBodyProps> = ({ widget }) => {
  const gate = useDataWidgetGate("chart");
  const { data, filter } = useDashboardWidgetContext();
  const { resolved_theme } = useTheme();
  const is_dark = resolved_theme === "dark";
  const { attach, ...size } = useElementSize<HTMLDivElement>();
  const settings = widget.settings;
  const chart_type = settings.chart_type ?? "bar";
  const is_pie = chart_type === "pie" || chart_type === "donut";
  const benchmark = is_pie ? null : (settings.benchmark_value ?? null);
  const benchmark_label = settings.benchmark_label?.trim() || "Benchmark";

  const result = useMemo(() => (data ? buildChart(data, settings, filter) : null), [data, settings, filter]);

  const options = useMemo<ApexOptions | null>(() => {
    if (!result) return null;
    const labels = result.categories.map((category) => category.label);
    const is_single = result.series.length <= 1;
    // A lone series colors each bar by its category, several series keep one color each.
    const distributed = !is_pie && is_single && !result.is_multi_measure && labels.length > 1 && chart_type !== "line";
    const colors = is_pie || distributed ? result.categories.map((category) => category.color) : result.series.map((series) => series.color);
    const show_labels = settings.show_labels ?? true;
    const highest = Math.max(0, ...result.series.flatMap((entry) => entry.data.map((value) => value ?? 0)));

    return {
      chart: {
        type: chart_type === "stacked_bar" ? "bar" : (chart_type as "bar" | "line" | "pie" | "donut"),
        stacked: chart_type === "stacked_bar",
        toolbar: { show: false },
        fontFamily: "inherit",
        foreColor: CHART_COLORS.axis_text,
        background: "transparent",
        animations: { speed: 250 },
        parentHeightOffset: 0,
      },
      // The benchmark, a dashed target line across the chart with its value at the end.
      ...(benchmark !== null
        ? {
            annotations: {
              yaxis: [
                {
                  y: benchmark,
                  borderColor: BENCHMARK_COLOR,
                  strokeDashArray: 5,
                  borderWidth: 1.5,
                  label: {
                    text: `${benchmark_label}: ${formatCompact(benchmark)}`,
                    position: "right",
                    textAnchor: "end",
                    borderColor: BENCHMARK_COLOR,
                    style: { background: BENCHMARK_COLOR, color: "#fff", fontSize: "11px", fontWeight: 600, padding: { left: 6, right: 6, top: 2, bottom: 3 } },
                  },
                },
              ],
            },
          }
        : {}),
      theme: { mode: is_dark ? "dark" : "light" },
      colors,
      ...(is_pie
        ? { labels }
        : {
            xaxis: {
              categories: labels,
              labels: { style: { colors: CHART_COLORS.axis_text, fontSize: "12px" }, trim: true, hideOverlappingLabels: true },
              axisBorder: { color: CHART_COLORS.grid },
              axisTicks: { show: false },
              title: { text: result.x_label, style: { color: CHART_COLORS.axis_text, fontWeight: 500, fontSize: "12px" } },
            },
            yaxis: {
              labels: { style: { colors: CHART_COLORS.axis_text, fontSize: "12px" }, formatter: (value: number) => formatCompact(value) },
              // Keep the benchmark line in view when it sits above every bar.
              ...(benchmark !== null && benchmark > highest ? { max: Math.ceil(benchmark * 1.1) } : {}),
              title: { text: result.y_label, style: { color: CHART_COLORS.axis_text, fontWeight: 500, fontSize: "12px" } },
            },
          }),
      grid: { borderColor: CHART_COLORS.grid, strokeDashArray: 3, yaxis: { lines: { show: !is_pie } }, padding: { left: 8, right: 8 } },
      legend: {
        // Bars colored per category already name them on the X axis, a legend would repeat them.
        show: is_pie ? labels.length > 1 && labels.length <= 12 : result.series.length > 1 && result.series.length <= 12,
        horizontalAlign: "center",
        position: "bottom",
        fontSize: "12.5px",
        labels: { colors: CHART_COLORS.axis_text },
        markers: { size: 6 },
        itemMargin: { horizontal: 8, vertical: 2 },
      },
      dataLabels: {
        enabled: show_labels,
        formatter: (value: string | number | number[]) =>
          typeof value !== "number" ? "" : is_pie ? `${value.toFixed(0)}%` : formatCompact(value),
        offsetY: is_pie || chart_type === "stacked_bar" ? 0 : -18,
        style: { fontSize: "11.5px", fontWeight: 600, colors: is_pie || chart_type === "stacked_bar" ? ["#fff"] : [is_dark ? "#d5d8df" : "#323338"] },
        dropShadow: { enabled: false },
      },
      // Grouped bars keep a small gap between the bars of one category, like monday's.
      stroke:
        result.is_multi_measure && chart_type === "bar"
          ? { show: true, width: 4, colors: ["transparent"] }
          : { curve: "smooth", width: chart_type === "line" ? 2.5 : 0 },
      plotOptions: {
        bar: {
          columnWidth: result.is_multi_measure && chart_type === "bar" ? (labels.length > 6 ? "80%" : "62%") : labels.length > 8 ? "70%" : "48%",
          borderRadius: CHART_BAR_RADIUS,
          borderRadiusApplication: "end",
          distributed,
          dataLabels: { position: chart_type === "stacked_bar" ? "center" : "top" },
        },
        pie: { donut: { size: chart_type === "donut" ? "62%" : "0%", labels: { show: chart_type === "donut", total: { show: true, label: "Total" } } } },
      },
      ...(chart_type === "line" ? { markers: { size: 4, strokeWidth: 2, hover: { size: 6 } } } : {}),
      tooltip: {
        theme: is_dark ? "dark" : "light",
        shared: result.series.length > 1 && !is_pie,
        intersect: false,
        y: { formatter: (value: number | null) => (value === null || value === undefined ? "No value" : value.toLocaleString()) },
      },
    };
  }, [result, chart_type, is_pie, is_dark, settings.show_labels, benchmark, benchmark_label]);

  if (gate) return gate;
  if (!result || !options) return null;
  if (result.categories.length === 0) {
    return <WidgetEmpty kind="chart" title="Nothing to chart" hint="No items match this widget's data yet." />;
  }

  const series: ApexOptions["series"] = is_pie
    ? (result.series[0]?.data ?? []).map((value) => value ?? 0)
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
      <div ref={attach} className="chart-widget__canvas" data-chart-canvas="">
        {size.height > 40 && (
          <BoardChart
            key={`${chart_type}-${size.width}`}
            type={chart_type === "stacked_bar" ? "bar" : (chart_type as "bar" | "line" | "pie" | "donut")}
            options={options}
            series={series}
            height={size.height}
          />
        )}
      </div>
    </div>
  );
};

/** Funnel chart: status labels as stages, each counting the items that reached it, see `buildFunnel`. */
const FunnelWidget: React.FC<WidgetBodyProps> = ({ widget }) => {
  const gate = useDataWidgetGate("chart");
  const { data, filter } = useDashboardWidgetContext();
  const { attach, ...size } = useElementSize<HTMLDivElement>();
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
          <FunnelChart result={result} width={size.width} height={size.height} show_values={widget.settings.show_labels ?? true} />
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
