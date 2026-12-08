"use client";

import { useEffect, useState } from "react";
import TimeTrackingLogPanel from "../menus/TimeTrackingLogPanel";
import { formatTrackedTotal, readTimeTrackingValue, runningSeconds } from "../timeTrackingUtils";
import type { ColumnCenterCellProps } from "./ColumnCenterCells";
import "./time-tracking-cell.scss";

/**
 * A Time Tracking cell, monday.com style: a blue Play (Pause while running) button and the total
 * ("2h 41m 53s"), counting live while the timer runs. Clicking the total opens the Time Tracking
 * Log, where sessions are listed, added, edited and deleted. Without a log (the standalone
 * demo) the total toggles the timer too.
 */
export default function TimeTrackingCell({ node_id, column, value, state, actions, is_menu_open, openMenu }: ColumnCenterCellProps) {
  const tracked = readTimeTrackingValue(value);
  const is_running = tracked.running_since !== null;
  const can_edit = !state.read_only && Boolean(actions.canEditCell(node_id, column.id));
  const log_api = actions.getTimeTrackingLogApi();

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!is_running) return;
    const tick = () => setNow(Date.now());
    const first_tick = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first_tick);
      clearInterval(timer);
    };
  }, [is_running]);

  const total = tracked.seconds + runningSeconds(tracked, now);

  const toggleTimer = () => {
    if (!can_edit) return;
    actions.setCellValue(
      node_id,
      column.id,
      is_running
        ? { seconds: total, running_since: null, action: "stop" }
        : { seconds: tracked.seconds, running_since: new Date().toISOString(), action: "start" }
    );
  };

  return (
    <div className={`time-tracking-cell${is_running ? " time-tracking-cell--running" : ""}${is_menu_open ? " time-tracking-cell--open" : ""}`}>
      <button
        type="button"
        className="time-tracking-cell__toggle"
        onClick={toggleTimer}
        disabled={!can_edit}
        aria-label={is_running ? "Stop timer" : "Start timer"}
        title={is_running ? "Stop timer" : "Start timer"}
      >
        {is_running ? <PauseIcon /> : <PlayIcon />}
      </button>
      <button
        type="button"
        className="time-tracking-cell__total"
        onClick={log_api ? openMenu : toggleTimer}
        aria-haspopup={log_api ? "dialog" : undefined}
        aria-expanded={log_api ? is_menu_open : undefined}
        title={log_api ? "Time Tracking Log" : undefined}
      >
        {formatTrackedTotal(total)}
      </button>

      {is_menu_open && log_api && (
        <TimeTrackingLogPanel
          node_id={node_id}
          column_id={column.id}
          api={log_api}
          people={state.people}
          current_user_id={state.current_user_id}
          can_edit_cell={can_edit}
          onClose={actions.closeCellMenu}
        />
      )}
    </div>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path d="M5 3.2v9.6c0 .5.55.8.97.53l7.4-4.8a.63.63 0 0 0 0-1.06l-7.4-4.8A.63.63 0 0 0 5 3.2Z" fill="currentColor" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <rect x="4" y="3" width="2.8" height="10" rx="0.8" fill="currentColor" />
      <rect x="9.2" y="3" width="2.8" height="10" rx="0.8" fill="currentColor" />
    </svg>
  );
}
