"use client";
import React, { useEffect, useState } from "react";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import { WidgetEmpty } from "./WidgetState";
import type { WidgetBodyProps } from "./types";

const UNITS = [
  { key: "days", label: "Days", ms: 86_400_000 },
  { key: "hours", label: "Hours", ms: 3_600_000 },
  { key: "minutes", label: "Minutes", ms: 60_000 },
  { key: "seconds", label: "Seconds", ms: 1000 },
] as const;

/** Splits a duration into days, hours, minutes and seconds. */
export const splitDuration = (ms: number): Record<(typeof UNITS)[number]["key"], number> => {
  let rest = Math.max(0, ms);
  const parts = { days: 0, hours: 0, minutes: 0, seconds: 0 };
  UNITS.forEach((unit) => {
    parts[unit.key] = Math.floor(rest / unit.ms);
    rest -= parts[unit.key] * unit.ms;
  });
  return parts;
};

/**
 * Countdown widget: days, hours, minutes and seconds left until a date set in its settings
 * (a launch, a deadline), ticking every second.
 */
const CountdownWidget: React.FC<WidgetBodyProps> = ({ widget }) => {
  const { can_edit } = useDashboardWidgetContext();
  const [now, setNow] = useState(() => Date.now());
  const target_at = widget.settings.target_at;
  const target = target_at ? new Date(target_at).getTime() : NaN;

  useEffect(() => {
    if (!Number.isFinite(target)) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [target]);

  if (!Number.isFinite(target)) {
    return (
      <WidgetEmpty
        kind="countdown"
        title="No date set"
        hint={can_edit ? "Pick the date to count down to in this widget's settings." : undefined}
      />
    );
  }

  const left = target - now;
  const parts = splitDuration(left);
  const target_label = new Date(target).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="countdown-widget" data-finished={left <= 0 || undefined}>
      <div className="countdown-widget__tiles">
        {UNITS.map((unit) => (
          <div key={unit.key} className="countdown-widget__tile">
            <strong>{String(parts[unit.key]).padStart(2, "0")}</strong>
            <span>{unit.label}</span>
          </div>
        ))}
      </div>
      <p className="countdown-widget__target">{left <= 0 ? `Reached on ${target_label}` : `Until ${target_label}`}</p>
    </div>
  );
};

export default CountdownWidget;
