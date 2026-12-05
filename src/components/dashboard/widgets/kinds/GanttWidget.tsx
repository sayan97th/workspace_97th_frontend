"use client";
import React, { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import { DATE_TYPES, buildDated, formatDateKey, parseDateKey } from "../widgetData";
import { WidgetEmpty, useDataWidgetGate } from "./WidgetState";
import type { WidgetBodyProps } from "./types";

const DAY_WIDTH = 28;
const DAY_MS = 86_400_000;
/** Days of margin drawn before the first item and after the last one. */
const PADDING_DAYS = 7;

const daysBetween = (start: string, end: string) => Math.round((parseDateKey(end).getTime() - parseDateKey(start).getTime()) / DAY_MS);

/**
 * Gantt widget, like monday.com's: every item with a timeline (or a date) on the connected
 * boards as a bar on a shared time axis, grouped by board and colored by group or status,
 * with a line for today. The view opens scrolled to today.
 */
const GanttWidget: React.FC<WidgetBodyProps> = ({ widget }) => {
  const gate = useDataWidgetGate("gantt");
  const { data, filter, source } = useDashboardWidgetContext();
  const scroll_ref = useRef<HTMLDivElement>(null);
  // Timelines first: a widget without a timeline column falls back to dates.
  const result = useMemo(
    () => (data ? buildDated(data, { color_by: "group", ...widget.settings }, filter, [...DATE_TYPES].reverse()) : null),
    [data, widget.settings, filter]
  );

  const range = useMemo(() => {
    if (!result || result.entries.length === 0) return null;
    const today = formatDateKey(new Date());
    const first = result.entries.reduce((min, entry) => (entry.start < min ? entry.start : min), today);
    const last = result.entries.reduce((max, entry) => (entry.end > max ? entry.end : max), today);
    const start = parseDateKey(first);
    start.setDate(start.getDate() - PADDING_DAYS);
    const end = parseDateKey(last);
    end.setDate(end.getDate() + PADDING_DAYS);
    return { start: formatDateKey(start), days: daysBetween(formatDateKey(start), formatDateKey(end)) + 1 };
  }, [result]);

  const months = useMemo(() => {
    if (!range) return [];
    const list: { key: string; label: string; offset: number; days: number }[] = [];
    for (let index = 0; index < range.days; index += 1) {
      const day = parseDateKey(range.start);
      day.setDate(day.getDate() + index);
      const key = `${day.getFullYear()}-${day.getMonth()}`;
      const last = list[list.length - 1];
      if (last && last.key === key) last.days += 1;
      else list.push({ key, label: day.toLocaleDateString(undefined, { month: "long", year: "numeric" }), offset: index, days: 1 });
    }
    return list;
  }, [range]);

  const today_offset = range ? daysBetween(range.start, formatDateKey(new Date())) : 0;

  // Opens on today when something is scheduled around it, otherwise on the nearest items.
  const focus_offset = useMemo(() => {
    if (!range || !result) return 0;
    const today = formatDateKey(new Date());
    const near_today = result.entries.some((entry) => Math.abs(daysBetween(today, entry.start)) <= 30 || (entry.start <= today && entry.end >= today));
    if (near_today) return today_offset;
    const upcoming = result.entries.find((entry) => entry.start >= today);
    const target = upcoming ?? result.entries[result.entries.length - 1];
    return daysBetween(range.start, target.start);
  }, [range, result, today_offset]);

  useEffect(() => {
    const element = scroll_ref.current;
    if (!element || !range) return;
    element.scrollLeft = Math.max(0, focus_offset * DAY_WIDTH - element.clientWidth / 3);
  }, [range, focus_offset]);

  if (gate) return gate;
  if (!result) return null;
  if (!result.column_label) {
    return <WidgetEmpty kind="gantt" title="No timeline columns" hint={source === "board_view" ? "Add a Timeline or Date column to this board." : "Add a Timeline or Date column to a connected board."} />;
  }
  if (!range) return <WidgetEmpty kind="gantt" title="Nothing scheduled" hint={`No items have a ${result.column_label} yet.`} />;

  const width = range.days * DAY_WIDTH;
  const rows_by_board = new Map<number, typeof result.entries>();
  result.entries.forEach((entry) => rows_by_board.set(entry.item.board.id, [...(rows_by_board.get(entry.item.board.id) ?? []), entry]));

  return (
    <div className="gantt-widget">
      <div ref={scroll_ref} className="gantt-widget__scroll">
        <div className="gantt-widget__canvas" style={{ width: width + 220 }}>
          <div className="gantt-widget__header">
            <span className="gantt-widget__corner">Item</span>
            <div className="gantt-widget__months" style={{ width }}>
              {months.map((month) => (
                <span key={month.key} style={{ left: month.offset * DAY_WIDTH, width: month.days * DAY_WIDTH }}>
                  {month.label}
                </span>
              ))}
            </div>
          </div>

          {Array.from(rows_by_board.entries()).map(([board_id, entries]) => (
            <div key={board_id} className="gantt-widget__board">
              <div className="gantt-widget__board-name">{entries[0].item.board.label}</div>
              {entries.map((entry) => {
                const offset = daysBetween(range.start, entry.start);
                const span = daysBetween(entry.start, entry.end) + 1;
                return (
                  <div key={entry.id} className="gantt-widget__row">
                    <Link href={`/boards/${board_id}/pulses/${entry.item.id}`} className="gantt-widget__label" title={entry.item.name}>
                      <span style={{ background: entry.color }} />
                      {entry.item.name}
                    </Link>
                    <div className="gantt-widget__track" style={{ width }}>
                      <span
                        className="gantt-widget__bar"
                        style={{ left: offset * DAY_WIDTH + 2, width: Math.max(span * DAY_WIDTH - 4, 10), background: entry.color }}
                        title={`${entry.item.name}: ${entry.start}${entry.end !== entry.start ? ` to ${entry.end}` : ""}`}
                      >
                        {span > 3 && entry.item.name}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

          <span className="gantt-widget__today" style={{ left: 220 + today_offset * DAY_WIDTH + DAY_WIDTH / 2 }} aria-hidden="true" />
        </div>
      </div>
    </div>
  );
};

export default GanttWidget;
