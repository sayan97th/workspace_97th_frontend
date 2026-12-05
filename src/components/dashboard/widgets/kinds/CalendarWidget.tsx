"use client";
import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import { buildDated, formatDateKey, parseDateKey, type DatedItem } from "../widgetData";
import { WidgetEmpty, useDataWidgetGate } from "./WidgetState";
import type { WidgetBodyProps } from "./types";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Items one day shows before "+N more". */
const MAX_PER_DAY = 3;

type CalendarMode = "month" | "week";

const startOfWeek = (date: Date) => {
  const start = new Date(date);
  start.setDate(start.getDate() - start.getDay());
  return start;
};

const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/**
 * Calendar widget, like monday.com's: every dated item of the connected boards on a month or
 * week grid, colored by status (or group, or board) with the legend underneath. Timeline
 * items show on every day they span. Clicking an item opens it on its board.
 */
const CalendarWidget: React.FC<WidgetBodyProps> = ({ widget, header_slot }) => {
  const gate = useDataWidgetGate("calendar");
  const { data, filter } = useDashboardWidgetContext();
  const [anchor, setAnchor] = useState(() => new Date());
  const [mode, setMode] = useState<CalendarMode>("month");
  const [expanded_day, setExpandedDay] = useState<string | null>(null);

  const result = useMemo(() => (data ? buildDated(data, widget.settings, filter) : null), [data, widget.settings, filter]);

  const days = useMemo(() => {
    if (mode === "week") {
      const start = startOfWeek(anchor);
      return Array.from({ length: 7 }, (_, index) => addDays(start, index));
    }
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const start = startOfWeek(first);
    const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    const total = Math.ceil((last.getDate() + first.getDay()) / 7) * 7;
    return Array.from({ length: total }, (_, index) => addDays(start, index));
  }, [anchor, mode]);

  const by_day = useMemo(() => {
    const map = new Map<string, DatedItem[]>();
    if (!result || days.length === 0) return map;
    const first_key = formatDateKey(days[0]);
    const last_key = formatDateKey(days[days.length - 1]);
    result.entries.forEach((entry) => {
      if (entry.end < first_key || entry.start > last_key) return;
      let cursor = parseDateKey(entry.start < first_key ? first_key : entry.start);
      const end = entry.end > last_key ? last_key : entry.end;
      // A timeline can be long: it shows on each of its days inside the visible range only.
      while (formatDateKey(cursor) <= end) {
        const key = formatDateKey(cursor);
        map.set(key, [...(map.get(key) ?? []), entry]);
        cursor = addDays(cursor, 1);
      }
    });
    return map;
  }, [result, days]);

  const move = (direction: 1 | -1) => {
    setExpandedDay(null);
    setAnchor((current) =>
      mode === "week" ? addDays(current, 7 * direction) : new Date(current.getFullYear(), current.getMonth() + direction, 1)
    );
  };

  const today_key = formatDateKey(new Date());
  const period_label =
    mode === "week"
      ? `${days[0].toLocaleDateString(undefined, { month: "short", day: "numeric" })} - ${days[6].toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`
      : anchor.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const controls = (
    <div className="calendar-widget__controls">
      <button type="button" className="widget-chip-button" onClick={() => setAnchor(new Date())}>
        Today
      </button>
      <button type="button" className="widget-icon-button" onClick={() => move(-1)} aria-label="Previous">
        <ChevronLeft size={16} />
      </button>
      <button type="button" className="widget-icon-button" onClick={() => move(1)} aria-label="Next">
        <ChevronRight size={16} />
      </button>
      <span className="calendar-widget__period">{period_label}</span>
      <select className="widget-select" value={mode} onChange={(event) => setMode(event.target.value as CalendarMode)} aria-label="Calendar range">
        <option value="month">Month</option>
        <option value="week">Week</option>
      </select>
    </div>
  );

  if (gate) return gate;
  if (!result) return null;
  if (!result.column_label) {
    return <WidgetEmpty kind="calendar" title="No date columns" hint="Add a Date or Timeline column to a connected board." />;
  }

  return (
    <div className="calendar-widget" data-mode={mode}>
      {header_slot && createPortal(controls, header_slot)}
      <div className="calendar-widget__weekdays">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="calendar-widget__grid" style={{ gridTemplateRows: `repeat(${days.length / 7}, minmax(0, 1fr))` }}>
        {days.map((day) => {
          const key = formatDateKey(day);
          const entries = by_day.get(key) ?? [];
          const is_outside = mode === "month" && day.getMonth() !== anchor.getMonth();
          const is_open = expanded_day === key;
          const visible = is_open ? entries : entries.slice(0, mode === "week" ? 12 : MAX_PER_DAY);
          return (
            <div key={key} className="calendar-widget__day" data-outside={is_outside || undefined} data-today={key === today_key || undefined} data-open={is_open || undefined}>
              <span className="calendar-widget__date">{String(day.getDate()).padStart(2, "0")}</span>
              <div className="calendar-widget__events">
                {visible.map((entry) => (
                  <Link
                    key={entry.id}
                    href={`/boards/${entry.item.board.id}/pulses/${entry.item.id}`}
                    className="calendar-widget__event"
                    style={{ background: entry.color }}
                    title={`${entry.item.name} | ${entry.item.board.label}`}
                  >
                    {entry.item.name} <span>| {entry.item.board.label}</span>
                  </Link>
                ))}
                {entries.length > visible.length && (
                  <button type="button" className="calendar-widget__more" onClick={() => setExpandedDay(key)}>
                    +{entries.length - visible.length} more
                  </button>
                )}
                {is_open && (
                  <button type="button" className="calendar-widget__more" onClick={() => setExpandedDay(null)}>
                    Show less
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {result.legend.length > 0 && (
        <ul className="widget-legend">
          {result.legend.map((bucket) => (
            <li key={bucket.key}>
              <span style={{ background: bucket.color }} />
              {bucket.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default CalendarWidget;
