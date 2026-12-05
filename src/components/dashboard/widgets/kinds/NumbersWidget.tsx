"use client";
import React, { useMemo } from "react";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import useElementSize from "../useElementSize";
import { buildNumbers, formatNumber } from "../widgetData";
import { useDataWidgetGate } from "./WidgetState";
import type { WidgetBodyProps } from "./types";

/**
 * Numbers widget, like monday.com's: one big figure (sum, average, median, min, max of a
 * numbers column, or the count of items) across the connected boards, with its unit.
 * The figure scales with the widget so it always fills the card.
 */
const NumbersWidget: React.FC<WidgetBodyProps> = ({ widget }) => {
  const gate = useDataWidgetGate("numbers");
  const { data, filter } = useDashboardWidgetContext();
  const { attach, ...size } = useElementSize<HTMLDivElement>();
  const settings = widget.settings;
  const result = useMemo(() => (data ? buildNumbers(data, settings, filter) : null), [data, settings, filter]);

  if (gate) return gate;
  if (!result) return null;

  const decimals = Math.max(0, Math.min(4, settings.decimals ?? 0));
  const figure = formatNumber(result.value, decimals);
  const unit = settings.unit?.trim() ?? "";
  const shown = unit ? (settings.unit_position === "right" ? `${figure} ${unit}` : `${unit}${figure}`) : figure;
  // Big enough to read from across the room, never wider than the card.
  const font_size = Math.max(22, Math.min(size.height * 0.5, (size.width * 1.6) / Math.max(shown.length, 3), 88));

  return (
    <div ref={attach} className="numbers-widget" style={{ "--numbers-accent": settings.accent ?? "#0073ea" } as React.CSSProperties}>
      <span className="numbers-widget__value" style={{ fontSize: font_size }} title={result.value.toLocaleString()}>
        {shown}
      </span>
      <span className="numbers-widget__label">
        {result.label}
        {result.label !== "Items" && <small> · {result.item_count.toLocaleString()} items</small>}
      </span>
    </div>
  );
};

export default NumbersWidget;
