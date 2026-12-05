"use client";
import React, { useEffect, useState } from "react";
import type { WidgetBodyProps } from "./types";

/** Shown until the editor picks their own time zones. */
export const DEFAULT_TIME_ZONES = ["America/New_York", "Europe/London", "Asia/Tokyo"];

export const cityOf = (time_zone: string): string => time_zone.split("/").pop()?.replace(/_/g, " ") ?? time_zone;

/** Whether it is daytime (6:00 to 17:59) in a zone, for the sun or moon badge. */
const isDaytime = (date: Date, time_zone: string): boolean => {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: time_zone }).format(date));
  return hour >= 6 && hour < 18;
};

/**
 * World clock widget: the local time of the viewer and of the cities the editor picked, so a
 * distributed team sees at a glance who is in working hours.
 */
const ClockWidget: React.FC<WidgetBodyProps> = ({ widget }) => {
  const [now, setNow] = useState(() => new Date());
  const local_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const chosen = widget.settings.time_zones?.length ? widget.settings.time_zones : DEFAULT_TIME_ZONES;
  const zones = [local_zone, ...chosen.filter((zone) => zone !== local_zone)];

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <ul className="clock-widget">
      {zones.map((zone) => {
        let time = "";
        let day = "";
        try {
          time = now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", timeZone: zone });
          day = now.toLocaleDateString(undefined, { weekday: "short", timeZone: zone });
        } catch {
          return null;
        }
        const is_day = isDaytime(now, zone);
        return (
          <li key={zone} className="clock-widget__row" data-day={is_day || undefined}>
            <span className="clock-widget__badge" aria-hidden="true">
              {is_day ? "☀" : "☾"}
            </span>
            <span className="clock-widget__city">
              {cityOf(zone)}
              {zone === local_zone && <small>You</small>}
            </span>
            <span className="clock-widget__day">{day}</span>
            <strong className="clock-widget__time">{time}</strong>
          </li>
        );
      })}
    </ul>
  );
};

export default ClockWidget;
