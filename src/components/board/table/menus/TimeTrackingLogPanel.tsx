"use client";

import { format } from "date-fns";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { getApiErrorMessage } from "@/lib/api-error";
import ConfirmDeleteDialog from "@/components/ui/modal/ConfirmDeleteDialog";
import type { PersonDef, TimeTrackingLog, TimeTrackingLogApi, TimeTrackingSession } from "../types";
import {
  draftForNow,
  draftFromRange,
  formatClockDuration,
  newClientRequestId,
  resolveDraft,
  runningSeconds,
  sessionDayOffset,
  type SessionDraft,
} from "../timeTrackingUtils";
import AvatarBadge from "./AvatarBadge";
import PopoverPanel from "./PopoverPanel";
import "./time-tracking-log.scss";

interface TimeTrackingLogPanelProps {
  node_id: string;
  column_id: string;
  api: TimeTrackingLogApi;
  /** The board's people, for avatars and the person picker of board owners. */
  people: PersonDef[];
  current_user_id: string | null;
  /** False when the table itself is read only for this cell, the server's own answer can only narrow it further. */
  can_edit_cell: boolean;
  onClose: () => void;
}

type Mode = { kind: "idle" } | { kind: "add" } | { kind: "edit"; session_id: string };

/**
 * The Time Tracking Log, monday.com style: every session of a Time Tracking cell with its person,
 * date, start and end and duration, newest first. "Add session manually" and a click on a
 * session open the same small form, Clear and the per row trash ask first, Export to Excel
 * downloads the log. Sessions typed in or changed by hand read in red. Every change answers
 * with the whole log, and the cell total follows through the table's own items.
 */
export default function TimeTrackingLogPanel({ node_id, column_id, api, people, current_user_id, can_edit_cell, onClose }: TimeTrackingLogPanelProps) {
  const [log, setLog] = useState<TimeTrackingLog | null>(null);
  const [load_error, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const [notice, setNotice] = useState<string | null>(null);
  const [pending_delete, setPendingDelete] = useState<TimeTrackingSession | null>(null);
  const [is_clear_open, setIsClearOpen] = useState(false);
  const [is_exporting, setIsExporting] = useState(false);

  // The confirm dialogs are portaled outside the panel, a click in them must not close it.
  const is_dialog_open = pending_delete !== null || is_clear_open;
  const handleClose = useCallback(() => {
    if (!is_dialog_open) onClose();
  }, [is_dialog_open, onClose]);

  const [load_attempt, setLoadAttempt] = useState(0);
  useEffect(() => {
    let is_current = true;
    api
      .load(node_id, column_id)
      .then((next) => {
        if (is_current) setLog(next);
      })
      .catch((error) => {
        if (is_current) setLoadError(getApiErrorMessage(error, "Couldn't load the time tracking log."));
      });
    return () => {
      is_current = false;
    };
  }, [api, node_id, column_id, load_attempt]);

  const retryLoad = () => {
    setLoadError(null);
    setLoadAttempt((attempt) => attempt + 1);
  };

  const can_edit = can_edit_cell && Boolean(log?.can_edit);
  const can_manage_others = can_edit && Boolean(log?.can_manage_others);
  const canChange = (session: TimeTrackingSession) => can_edit && (can_manage_others || !session.user || session.user.id === current_user_id);

  const people_by_id = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const pickable_people = useMemo(() => people.filter((person) => !person.is_deactivated && !person.is_outside_board), [people]);

  const run = async (request: () => Promise<TimeTrackingLog>, fallback: string) => {
    setNotice(null);
    try {
      setLog(await request());
      return true;
    } catch (error) {
      setNotice(getApiErrorMessage(error, fallback));
      return false;
    }
  };

  const handleExport = async () => {
    setIsExporting(true);
    setNotice(null);
    try {
      await api.exportToExcel(node_id, column_id);
    } catch (error) {
      setNotice(getApiErrorMessage(error, "Couldn't export the time tracking log."));
    } finally {
      setIsExporting(false);
    }
  };

  const sessions = log?.sessions ?? [];
  const max_seconds = log?.max_session_seconds ?? 86_400;

  return (
    <PopoverPanel onClose={handleClose} unstyled className="left-1/2 top-[calc(100%+8px)] -translate-x-1/2">
      <div className="time-log" role="dialog" aria-label="Time Tracking Log">
        <header className="time-log__header">
          <h3 className="time-log__title">Time Tracking Log</h3>
          <div className="time-log__header-actions">
            {can_edit && sessions.length > 0 && (
              <button type="button" className="time-log__text-button" onClick={() => setIsClearOpen(true)}>
                Clear
              </button>
            )}
            <button type="button" className="time-log__text-button" onClick={() => void handleExport()} disabled={is_exporting || sessions.length === 0}>
              {is_exporting ? "Exporting..." : "Export to Excel"}
            </button>
          </div>
        </header>

        {can_edit && mode.kind !== "add" && (
          <div className="time-log__add-row">
            <button type="button" className="time-log__add-button" onClick={() => setMode({ kind: "add" })} disabled={!log}>
              <PlusIcon />
              Add session manually
            </button>
          </div>
        )}

        {mode.kind === "add" && log && (
          <SessionForm
            initial={draftForNow()}
            max_seconds={max_seconds}
            people={can_manage_others ? pickable_people : null}
            initial_user_id={current_user_id}
            submit_label="Add"
            onCancel={() => setMode({ kind: "idle" })}
            onSubmit={async (range, user_id, client_request_id) => {
              const saved = await run(
                () =>
                  api.add(node_id, column_id, {
                    started_at: range.started_at.toISOString(),
                    ended_at: range.ended_at.toISOString(),
                    user_id: user_id && user_id !== current_user_id ? user_id : undefined,
                    client_request_id,
                  }),
                "Couldn't add the session."
              );
              if (saved) setMode({ kind: "idle" });
            }}
          />
        )}

        {notice && (
          <p className="time-log__notice" role="alert">
            {notice}
          </p>
        )}

        <div className="time-log__list">
          {!log && !load_error && <LoadingRows />}
          {load_error && (
            <div className="time-log__empty">
              <span>{load_error}</span>
              <button type="button" className="time-log__text-button" onClick={retryLoad}>
                Try again
              </button>
            </div>
          )}

          {log?.value.running_since && <RunningRow running_since={log.value.running_since} person={people_by_id.get(String(log.value.running_user_id ?? ""))} />}

          {log && sessions.length === 0 && !log.value.running_since && mode.kind !== "add" && <div className="time-log__empty">No sessions yet</div>}

          {sessions.map((session) =>
            mode.kind === "edit" && mode.session_id === session.id ? (
              <SessionForm
                key={session.id}
                initial={draftFromRange(session.started_at, session.ended_at)}
                original={session}
                max_seconds={max_seconds}
                people={null}
                initial_user_id={session.user?.id ?? null}
                submit_label="Save"
                onCancel={() => setMode({ kind: "idle" })}
                onSubmit={async (range) => {
                  const saved = await run(
                    () => api.update(node_id, column_id, session.id, { started_at: range.started_at.toISOString(), ended_at: range.ended_at.toISOString() }),
                    "Couldn't save the session."
                  );
                  if (saved) setMode({ kind: "idle" });
                }}
              />
            ) : (
              <SessionRow
                key={session.id}
                session={session}
                person={session.user ? people_by_id.get(session.user.id) : undefined}
                can_change={canChange(session)}
                onEdit={() => {
                  setNotice(null);
                  setMode({ kind: "edit", session_id: session.id });
                }}
                onDelete={() => setPendingDelete(session)}
              />
            )
          )}
        </div>
      </div>

      <ConfirmDeleteDialog
        is_open={pending_delete !== null}
        title="Delete this session?"
        description="Its time will be taken off the item's total."
        targets={pending_delete ? [{ id: pending_delete.id, label: sessionLabel(pending_delete), meta: formatClockDuration(pending_delete.duration_seconds) }] : []}
        is_permanent
        confirm_label="Delete"
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pending_delete) return;
          const next = await api.remove(node_id, column_id, pending_delete.id);
          setLog(next);
          setNotice(null);
          if (mode.kind === "edit" && mode.session_id === pending_delete.id) setMode({ kind: "idle" });
          setPendingDelete(null);
        }}
      />

      <ConfirmDeleteDialog
        is_open={is_clear_open}
        title="Clear the time tracking log?"
        description="Every session is deleted and the total goes back to zero. A running timer stops without counting."
        targets={[{ id: "all", label: `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`, meta: formatClockDuration(log?.value.seconds ?? 0) }]}
        is_permanent
        confirm_label="Clear"
        loading_label="Clearing..."
        onClose={() => setIsClearOpen(false)}
        onConfirm={async () => {
          const next = await api.clear(node_id, column_id);
          setLog(next);
          setNotice(null);
          setMode({ kind: "idle" });
          setIsClearOpen(false);
        }}
      />
    </PopoverPanel>
  );
}

/** "Nov 19, 11:11 AM - 11:21 AM", for the delete confirmation. */
function sessionLabel(session: TimeTrackingSession): string {
  const start = new Date(session.started_at);
  const end = new Date(session.ended_at);
  return `${format(start, "MMM d")}, ${format(start, "h:mm a")} - ${format(end, "h:mm a")}`;
}

function PersonAvatar({ person, user, size = 28 }: { person?: PersonDef; user?: TimeTrackingSession["user"]; size?: number }) {
  if (!person && !user) {
    return (
      <span className="time-log__avatar-placeholder" style={{ width: size, height: size }} title="Tracked before the log existed" aria-hidden="true">
        <ClockIcon />
      </span>
    );
  }
  const name = person?.name ?? user?.name ?? "";
  const initials =
    person?.initials ??
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("");
  return (
    <AvatarBadge
      initials={initials || "?"}
      color={person?.color ?? "#579bfc"}
      avatar_url={person?.avatar_url ?? user?.avatar_url}
      name={name}
      size={size}
      overlap={false}
      has_ring={false}
      is_deactivated={person?.is_deactivated}
    />
  );
}

interface SessionRowProps {
  session: TimeTrackingSession;
  person?: PersonDef;
  can_change: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

function SessionRow({ session, person, can_change, onEdit, onDelete }: SessionRowProps) {
  const start = new Date(session.started_at);
  const end = new Date(session.ended_at);
  const crosses_midnight = sessionDayOffset(session.started_at, session.ended_at) > 0;
  const time_text = (
    <>
      <span className="time-log__date">{format(start, "MMM d")}</span>
      <span className="time-log__range">
        {format(start, "h:mm a")} - {format(end, "h:mm a")}
        {crosses_midnight && <sup className="time-log__next-day">+1</sup>}
      </span>
    </>
  );

  return (
    <div className={`time-log__row${session.is_manual ? " time-log__row--manual" : ""}`}>
      <PersonAvatar person={person} user={session.user} />
      {can_change ? (
        <button type="button" className="time-log__row-main" onClick={onEdit} title={session.is_manual ? "Added or edited manually. Click to edit" : "Click to edit"}>
          {time_text}
        </button>
      ) : (
        <div className="time-log__row-main" title={session.is_manual ? "Added or edited manually" : undefined}>
          {time_text}
        </div>
      )}
      <span className="time-log__duration">{formatClockDuration(session.duration_seconds)}</span>
      {can_change ? (
        <button type="button" className="time-log__icon-button" onClick={onDelete} aria-label={`Delete session ${sessionLabel(session)}`}>
          <TrashIcon />
        </button>
      ) : (
        <span className="time-log__icon-spacer" aria-hidden="true" />
      )}
    </div>
  );
}

/** The timer that is counting right now, it becomes a session when stopped. */
function RunningRow({ running_since, person }: { running_since: string; person?: PersonDef }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const start = new Date(running_since);

  return (
    <div className="time-log__row time-log__row--running">
      <PersonAvatar person={person} />
      <div className="time-log__row-main">
        <span className="time-log__date">{format(start, "MMM d")}</span>
        <span className="time-log__range">
          {format(start, "h:mm a")} - <span className="time-log__live-dot" aria-hidden="true" />
          Now
        </span>
      </div>
      <span className="time-log__duration">{formatClockDuration(runningSeconds({ seconds: 0, running_since }, now))}</span>
      <span className="time-log__icon-spacer" aria-hidden="true" />
    </div>
  );
}

interface SessionFormProps {
  initial: SessionDraft;
  /** The session being edited, its seconds are kept when its times were left as they were. */
  original?: TimeTrackingSession;
  max_seconds: number;
  /** Who the time can be logged for, null hides the person picker. */
  people: PersonDef[] | null;
  initial_user_id: string | null;
  submit_label: string;
  onSubmit: (range: { started_at: Date; ended_at: Date }, user_id: string | null, client_request_id: string) => Promise<void>;
  onCancel: () => void;
}

/** "Add session manually" and session editing: date, start, end, the duration worked out live. */
function SessionForm({ initial, original, max_seconds, people, initial_user_id, submit_label, onSubmit, onCancel }: SessionFormProps) {
  const [draft, setDraft] = useState<SessionDraft>(initial);
  const [user_id, setUserId] = useState<string | null>(initial_user_id);
  const [is_saving, setIsSaving] = useState(false);
  const client_request_id = useRef(newClientRequestId()).current;
  const field_id = useId();
  const today = format(new Date(), "yyyy-MM-dd");
  const day_offset = original ? sessionDayOffset(original.started_at, original.ended_at) : 0;

  const is_unchanged = original !== undefined && draft.date === initial.date && draft.start_time === initial.start_time && draft.end_time === initial.end_time;
  const outcome = resolveDraft(draft, max_seconds, day_offset);
  const preview_seconds = is_unchanged && original ? original.duration_seconds : outcome.error === null ? outcome.duration_seconds : null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (is_unchanged) {
      onCancel();
      return;
    }
    if (outcome.error !== null || is_saving) return;
    setIsSaving(true);
    try {
      await onSubmit(outcome, user_id, client_request_id);
    } finally {
      setIsSaving(false);
    }
  };

  const update = (patch: Partial<SessionDraft>) => setDraft((current) => ({ ...current, ...patch }));

  return (
    <form
      className="time-log__form"
      onSubmit={(event) => void handleSubmit(event)}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onCancel();
        }
      }}
    >
      {people && (
        <div className="time-log__field time-log__field--person">
          <label className="time-log__field-label" htmlFor={`${field_id}-person`}>
            Person
          </label>
          <select id={`${field_id}-person`} className="time-log__input" value={user_id ?? ""} onChange={(event) => setUserId(event.target.value || null)}>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="time-log__form-grid">
        <div className="time-log__field">
          <label className="time-log__field-label" htmlFor={`${field_id}-date`}>
            Date
          </label>
          <input id={`${field_id}-date`} className="time-log__input" type="date" value={draft.date} max={today} onChange={(event) => update({ date: event.target.value })} required autoFocus />
        </div>
        <div className="time-log__field">
          <label className="time-log__field-label" htmlFor={`${field_id}-start`}>
            Start
          </label>
          <input id={`${field_id}-start`} className="time-log__input" type="time" value={draft.start_time} onChange={(event) => update({ start_time: event.target.value })} required />
        </div>
        <div className="time-log__field">
          <label className="time-log__field-label" htmlFor={`${field_id}-end`}>
            End{day_offset > 0 ? " (+1)" : ""}
          </label>
          <input id={`${field_id}-end`} className="time-log__input" type="time" value={draft.end_time} onChange={(event) => update({ end_time: event.target.value })} required />
        </div>
      </div>
      <div className="time-log__form-footer">
        <span className={`time-log__form-status${outcome.error !== null && !is_unchanged ? " time-log__form-status--error" : ""}`} aria-live="polite">
          {preview_seconds !== null ? (
            <>
              Duration <strong>{formatClockDuration(preview_seconds)}</strong>
            </>
          ) : (
            outcome.error
          )}
        </span>
        <div className="time-log__form-actions">
          <button type="button" className="time-log__secondary-button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="time-log__primary-button" disabled={is_saving || (outcome.error !== null && !is_unchanged)}>
            {is_saving ? "Saving..." : submit_label}
          </button>
        </div>
      </div>
    </form>
  );
}

function LoadingRows() {
  return (
    <div aria-busy="true" aria-label="Loading sessions">
      {[0, 1, 2].map((index) => (
        <div key={index} className="time-log__row time-log__row--skeleton">
          <span className="time-log__skeleton time-log__skeleton--avatar" />
          <span className="time-log__skeleton time-log__skeleton--wide" />
          <span className="time-log__skeleton time-log__skeleton--short" />
        </div>
      ))}
    </div>
  );
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4 5.5h12M8 5.5V4h4v1.5M5.5 5.5l.7 10.2c.05.7.6 1.3 1.3 1.3h5c.7 0 1.25-.6 1.3-1.3l.7-10.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.5 8.5v5M11.5 8.5v5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 4.8V8l2.2 1.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
