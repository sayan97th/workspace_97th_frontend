"use client";

import { useState, type CSSProperties } from "react";
import { CheckIcon } from "@/icons/workspace-icons";
import ToggleSwitch from "../../toolbar/ToggleSwitch";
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
  /** Called on every change: the switch and, while on, each Status column or done label pick. */
  onChange: (deadline: DateDeadline) => void;
}

/**
 * The "Deadline mode" flyout of a Date or Timeline column, monday's "Set as deadline": a switch
 * that turns the countdown icons on or off, then the Status column and the labels that mean done.
 * Every change saves right away. While off, the picks wait and are saved with the switch, and
 * turning it off keeps the last setup for next time.
 */
export default function DeadlineSettingsPanel({ deadline, status_columns, onChange }: DeadlineSettingsPanelProps) {
  const [draft, setDraft] = useState<DateDeadline>(() => {
    const saved_status = status_columns.find((column) => column.id === deadline?.status_column_id) ?? null;
    const first_status = saved_status ?? status_columns[0] ?? null;
    return {
      enabled: !!deadline?.enabled,
      status_column_id: first_status?.id ?? null,
      done_label_ids: saved_status ? (deadline?.done_label_ids ?? []) : first_status ? defaultDoneLabelIds(first_status.options) : [],
      people_column_id: null,
    };
  });
  const status_column = status_columns.find((column) => column.id === draft.status_column_id) ?? null;
  const done_label_ids = draft.done_label_ids;
  const is_complete = !!status_column && done_label_ids.length > 0;

  /** Keeps the pick and saves it while the mode is on. An on setup with no done label is not saved. */
  const commit = (next: DateDeadline) => {
    setDraft(next);
    const next_status = status_columns.some((column) => column.id === next.status_column_id);
    if (next.enabled && next_status && next.done_label_ids.length > 0) onChange(next);
  };

  /** Following a Status column starts from its "Done" label, like monday.com. */
  const followColumn = (column: DeadlineStatusColumn) => commit({ ...draft, status_column_id: column.id, done_label_ids: defaultDoneLabelIds(column.options) });

  const toggleDoneLabel = (label_id: string) =>
    commit({ ...draft, done_label_ids: done_label_ids.includes(label_id) ? done_label_ids.filter((id) => id !== label_id) : [...done_label_ids, label_id] });

  const toggleEnabled = () => {
    if (draft.enabled) {
      setDraft({ ...draft, enabled: false });
      onChange({ ...draft, enabled: false });
    } else if (is_complete) {
      commit({ ...draft, enabled: true });
    }
  };

  return (
    <div className="action-menu column-menu__form deadline-settings w-[300px]">
      <div className="deadline-settings__preview" aria-hidden="true">
        {PREVIEW_STATES.map((state) => (
          <DeadlineIndicator key={state.label} state={state} />
        ))}
      </div>
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={draft.enabled}
        aria-disabled={!draft.enabled && !is_complete}
        disabled={!draft.enabled && !is_complete}
        onClick={toggleEnabled}
        className="action-menu__item deadline-settings__switch"
      >
        <span className="action-menu__label">Deadline mode</span>
        <ToggleSwitch is_on={draft.enabled} size="sm" />
      </button>
      <div className="action-menu__divider" role="separator" />
      <div className="column-menu__label">Status column</div>
      {status_columns.length === 0 ? (
        <div className="column-menu__help">No Status column on this board.</div>
      ) : (
        <div role="radiogroup" aria-label="Status column">
          {status_columns.map((column) => {
            const is_selected = column.id === status_column?.id;
            return (
              <button
                key={column.id}
                type="button"
                role="menuitemradio"
                aria-checked={is_selected}
                onClick={() => !is_selected && followColumn(column)}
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

      {status_column && done_label_ids.length === 0 && <div className="column-menu__help">Pick at least one done label.</div>}
    </div>
  );
}
