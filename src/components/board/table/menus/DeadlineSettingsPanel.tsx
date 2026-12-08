"use client";

import type { CSSProperties } from "react";
import ToggleSwitch from "../../toolbar/ToggleSwitch";
import { CheckIcon } from "@/icons/workspace-icons";
import DeadlineIndicator from "../cells/DeadlineIndicator";
import { contrastFg } from "../colorUtils";
import { countdownFill, defaultDoneLabelIds, type DeadlineState } from "../deadlineUtils";
import type { DateDeadline, DeadlineStatusColumn } from "../types";
import "./deadline-settings.scss";

/** The icons a deadline cell can show, from a week out to done, previewed at the top of the panel. */
const PREVIEW_STATES: DeadlineState[] = [
  { phase: "upcoming", days_left: 7, fill: countdownFill(7), label: "7 days left" },
  { phase: "upcoming", days_left: 5, fill: countdownFill(5), label: "5 days left" },
  { phase: "upcoming", days_left: 3, fill: countdownFill(3), label: "3 days left" },
  { phase: "upcoming", days_left: 1, fill: countdownFill(1), label: "1 day left" },
  { phase: "today", days_left: 0, fill: 1, label: "Due today" },
  { phase: "overdue", days_left: -1, fill: 1, label: "Overdue" },
  { phase: "done", days_left: 0, fill: 1, label: "Done" },
];

interface DeadlineSettingsPanelProps {
  deadline?: DateDeadline;
  /** The Status columns of the same table the deadline can follow. */
  status_columns: DeadlineStatusColumn[];
  onChange: (deadline: DateDeadline) => void;
}

/**
 * A Date column's "Set as deadline", monday's Deadline mode: turns on the countdown pie next to
 * every date, and picks the Status column (and its labels) that mark an item done.
 * Every change saves right away.
 */
export default function DeadlineSettingsPanel({ deadline, status_columns, onChange }: DeadlineSettingsPanelProps) {
  const is_enabled = !!deadline?.enabled;
  const status_column = status_columns.find((column) => column.id === deadline?.status_column_id) ?? null;
  const done_label_ids = deadline?.done_label_ids ?? [];

  /** Following a Status column starts from its "Done" label, like monday.com. */
  const followColumn = (column: DeadlineStatusColumn | null): DateDeadline => ({
    enabled: true,
    status_column_id: column?.id ?? null,
    done_label_ids: column ? defaultDoneLabelIds(column.options) : [],
  });

  const toggleEnabled = () => {
    if (is_enabled) return onChange({ enabled: false, status_column_id: deadline?.status_column_id ?? null, done_label_ids });
    onChange(status_column ? { enabled: true, status_column_id: status_column.id, done_label_ids } : followColumn(status_columns[0] ?? null));
  };

  const toggleDoneLabel = (label_id: string) => {
    const next = done_label_ids.includes(label_id) ? done_label_ids.filter((id) => id !== label_id) : [...done_label_ids, label_id];
    onChange({ enabled: true, status_column_id: status_column?.id ?? null, done_label_ids: next });
  };

  return (
    <div className="action-menu column-menu__form deadline-settings w-[300px]">
      <div className="deadline-settings__preview" aria-hidden={!is_enabled} data-off={!is_enabled || undefined}>
        {PREVIEW_STATES.map((state) => (
          <DeadlineIndicator key={state.label} state={state} />
        ))}
      </div>
      <button type="button" role="menuitemcheckbox" aria-checked={is_enabled} onClick={toggleEnabled} className="action-menu__item">
        <span className="action-menu__label">Set as deadline</span>
        <ToggleSwitch is_on={is_enabled} size="sm" />
      </button>

      {is_enabled && (
        <>
          <div className="action-menu__divider" role="separator" />
          <div className="column-menu__label">Done status column</div>
          {status_columns.length === 0 ? (
            <div className="column-menu__help">No Status column on this board.</div>
          ) : (
            <div role="radiogroup" aria-label="Done status column">
              {status_columns.map((column) => {
                const is_selected = column.id === status_column?.id;
                return (
                  <button
                    key={column.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={is_selected}
                    onClick={() => !is_selected && onChange(followColumn(column))}
                    className="action-menu__item"
                  >
                    <span className="action-menu__label" title={column.title}>{column.title}</span>
                    <span className="column-menu__check column-menu__check--trailing" data-hidden={!is_selected || undefined} aria-hidden="true">
                      <CheckIcon size={14} />
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {status_column && (
            <>
              <div className="column-menu__label">Done when</div>
              <div className="deadline-settings__labels" role="group" aria-label="Done labels">
                {status_column.options
                  .filter((option) => option.label.trim() !== "")
                  .map((option) => {
                    const is_done = done_label_ids.includes(option.id);
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={is_done}
                        onClick={() => toggleDoneLabel(option.id)}
                        className="deadline-settings__label"
                        data-on={is_done || undefined}
                        style={{ "--label-color": option.color, "--label-fg": contrastFg(option.color) } as CSSProperties}
                      >
                        {is_done && <CheckIcon size={12} />}
                        <span>{option.label}</span>
                      </button>
                    );
                  })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
