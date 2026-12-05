"use client";
import React, { useMemo } from "react";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import { buildBattery } from "../widgetData";
import { WidgetEmpty, useDataWidgetGate } from "./WidgetState";
import type { WidgetBodyProps } from "./types";

/**
 * Battery widget, like monday.com's: how far along the connected boards are, one bar split
 * by the labels of a status column, with the share of "Done" items in front.
 */
const BatteryWidget: React.FC<WidgetBodyProps> = ({ widget }) => {
  const gate = useDataWidgetGate("battery");
  const { data, filter } = useDashboardWidgetContext();
  const result = useMemo(() => (data ? buildBattery(data, widget.settings, filter) : null), [data, widget.settings, filter]);

  if (gate) return gate;
  if (!result) return null;
  if (!result.column_label) {
    return <WidgetEmpty kind="battery" title="No status column" hint="Add a Status column to a connected board to track progress." />;
  }
  if (result.total === 0) return <WidgetEmpty kind="battery" title="No items yet" />;

  return (
    <div className="battery-widget">
      <div className="battery-widget__summary">
        <strong>{result.done_percent}%</strong>
        <span>done</span>
        <small>
          {result.total.toLocaleString()} items · {result.column_label}
        </small>
      </div>

      <div className="battery-widget__bar" role="img" aria-label={`${result.done_percent}% done`}>
        {result.segments
          .filter((segment) => segment.count > 0)
          .map((segment) => (
            <span
              key={segment.key}
              className="battery-widget__segment"
              style={{ flexBasis: `${segment.percent}%`, background: segment.color }}
              title={`${segment.label}: ${segment.count} (${Math.round(segment.percent)}%)`}
            />
          ))}
      </div>

      <ul className="battery-widget__legend">
        {result.segments
          .filter((segment) => segment.count > 0)
          .map((segment) => (
          <li key={segment.key}>
            <span className="battery-widget__dot" style={{ background: segment.color }} />
            <span className="battery-widget__legend-label">{segment.label}</span>
              <span className="battery-widget__legend-count">{Math.round(segment.percent)}%</span>
            </li>
          ))}
      </ul>
    </div>
  );
};

export default BatteryWidget;
