"use client";
import React, { useId } from "react";
import type { FunnelResult, FunnelStage } from "@/components/dashboard/widgets/widgetData";
import { formatCompact } from "@/components/dashboard/widgets/widgetData";
import "./funnel-chart.scss";

export type FunnelChartProps = {
  result: FunnelResult;
  width: number;
  height: number;
  show_values?: boolean;
  /** The stage picked by a click, the others fade. */
  selected_key?: string | null;
  /** A click on a stage. Stages are not clickable without it. */
  onSelectStage?: (stage: FunnelStage) => void;
};

const AXIS_GUTTER = 44;
const CONVERSION_WIDTH = 132;
const TOP_PAD = 30;
const BOTTOM_PAD = 30;
const BAR_MAX_WIDTH = 48;
const BAR_MIN_WIDTH = 14;
const CONVERSION_COLOR = "#00a960";

/** Width of a "75.1%" badge, close enough for 11px text without measuring. */
const badgeWidth = (text: string) => text.length * 6.4 + 16;

const formatPercent = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)}%`;

/**
 * monday style funnel: one bar per stage, a soft band joins each bar to the next so the
 * drop between stages reads at a glance, a badge on each step with the share that made it
 * through, and the conversion from the first stage to the last on the right.
 * Plain SVG, so exports (PNG, SVG, print) carry exactly what is on screen.
 */
const FunnelChart: React.FC<FunnelChartProps> = ({ result, width, height, show_values = true, selected_key = null, onSelectStage }) => {
  const stages = result.stages;
  const has_selection = selected_key !== null && stages.some((stage) => stage.key === selected_key);
  const arrow_id = `funnel-arrow-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const has_conversion = stages.length > 1 && width > 420;
  const plot_left = AXIS_GUTTER;
  const plot_right = width - (has_conversion ? CONVERSION_WIDTH : 12);
  const plot_width = Math.max(plot_right - plot_left, 40);
  const plot_top = TOP_PAD;
  const plot_bottom = height - BOTTOM_PAD;
  const plot_height = Math.max(plot_bottom - plot_top, 40);

  const max_value = Math.max(...stages.map((stage) => stage.value), 0) || 1;
  const count = stages.length;
  const bar_width = Math.max(BAR_MIN_WIDTH, Math.min(BAR_MAX_WIDTH, (plot_width / Math.max(count, 1)) * 0.32));
  const step = count > 1 ? (plot_width - bar_width) / (count - 1) : 0;
  const barX = (index: number) => (count > 1 ? plot_left + step * index : plot_left + (plot_width - bar_width) / 2);
  const barY = (value: number) => plot_bottom - (value / max_value) * plot_height;
  const ticks = [0, max_value / 2, max_value];
  const label_width = Math.max(step - 8, bar_width + 24);
  const last_label = stages[count - 1]?.label ?? "";

  return (
    <svg className="funnel-chart" data-selectable={onSelectStage ? "" : undefined} data-has-selection={has_selection || undefined} width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Funnel by ${result.column_label ?? "status"}`}>
      <defs>
        <marker id={arrow_id} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M1 1 L5 5 L1 9" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </marker>
      </defs>

      <g className="funnel-chart__grid">
        {ticks.map((tick) => {
          const y = barY(tick);
          return (
            <g key={tick}>
              <line x1={plot_left} x2={plot_right} y1={y} y2={y} />
              <text x={plot_left - 8} y={y} dy="0.32em" textAnchor="end">
                {formatCompact(tick)}
              </text>
            </g>
          );
        })}
      </g>

      {/* Bands first, so the bars and badges sit on top of them. */}
      {stages.slice(0, -1).map((stage, index) => {
        const next = stages[index + 1];
        const x1 = barX(index) + bar_width;
        const x2 = barX(index + 1);
        return (
          <polygon
            key={`band-${stage.key}`}
            className="funnel-chart__band"
            points={`${x1},${barY(stage.value)} ${x2},${barY(next.value)} ${x2},${plot_bottom} ${x1},${plot_bottom}`}
            fill={stage.color}
            fillOpacity={0.22}
          />
        );
      })}

      {stages.map((stage, index) => {
        const x = barX(index);
        const y = barY(stage.value);
        const bar_height = Math.max(plot_bottom - y, stage.value > 0 ? 2 : 0);
        return (
          <g
            key={stage.key}
            className="funnel-chart__stage"
            style={{ animationDelay: `${index * 50}ms` }}
            data-selected={stage.key === selected_key || undefined}
            {...(onSelectStage
              ? {
                  role: "button",
                  tabIndex: 0,
                  "aria-pressed": stage.key === selected_key,
                  "aria-label": `Show the items of ${stage.label}`,
                  onClick: () => onSelectStage(stage),
                  onKeyDown: (event: React.KeyboardEvent) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    onSelectStage(stage);
                  },
                }
              : {})}
          >
            <title>{`${stage.label}: ${stage.value.toLocaleString()} (${stage.item_count} ${stage.item_count === 1 ? "item" : "items"})`}</title>
            <rect className="funnel-chart__bar" x={x} y={plot_bottom - bar_height} width={bar_width} height={bar_height} rx={3} fill={stage.color} />
            {show_values && (
              <text className="funnel-chart__value" x={x + bar_width / 2} y={plot_bottom - bar_height - 8} textAnchor="middle">
                {formatCompact(stage.value)}
              </text>
            )}
            <foreignObject x={x + bar_width / 2 - label_width / 2} y={plot_bottom + 6} width={label_width} height={20}>
              <div className="funnel-chart__label" title={stage.label}>
                {stage.label}
              </div>
            </foreignObject>
          </g>
        );
      })}

      {stages.map((stage, index) => {
        if (stage.percent_of_previous === null) return null;
        const text = formatPercent(stage.percent_of_previous);
        const badge_width = badgeWidth(text);
        const tip_x = barX(index) - 6;
        const y = Math.min(barY(stage.value), plot_bottom - 12);
        const left = tip_x - badge_width;
        return (
          <g key={`badge-${stage.key}`} className="funnel-chart__badge">
            <path d={`M${left + 3} ${y - 10} H${tip_x - 6} L${tip_x} ${y} L${tip_x - 6} ${y + 10} H${left + 3} Q${left} ${y + 10} ${left} ${y + 7} V${y - 7} Q${left} ${y - 10} ${left + 3} ${y - 10} Z`} />
            <text x={left + (badge_width - 6) / 2} y={y} dy="0.34em" textAnchor="middle">
              {text}
            </text>
          </g>
        );
      })}

      {has_conversion && (
        <g className="funnel-chart__conversion" transform={`translate(${plot_right + CONVERSION_WIDTH / 2}, 0)`}>
          <line x1={0} x2={0} y1={plot_top} y2={(plot_top + plot_bottom) / 2 - 38} markerStart={`url(#${arrow_id})`} />
          <line x1={0} x2={0} y1={(plot_top + plot_bottom) / 2 + 38} y2={plot_bottom} markerEnd={`url(#${arrow_id})`} />
          <text className="funnel-chart__conversion-value" y={(plot_top + plot_bottom) / 2 - 6} textAnchor="middle" fill={CONVERSION_COLOR}>
            {`${formatPercent(result.conversion).replace("%", " %")}`}
          </text>
          <foreignObject x={-CONVERSION_WIDTH / 2 + 6} y={(plot_top + plot_bottom) / 2 + 2} width={CONVERSION_WIDTH - 12} height={34}>
            <div className="funnel-chart__conversion-label">Conversion to {last_label}</div>
          </foreignObject>
        </g>
      )}
    </svg>
  );
};

export default FunnelChart;
