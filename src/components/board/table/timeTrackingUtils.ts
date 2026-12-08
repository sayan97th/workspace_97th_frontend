import { format } from "date-fns";
import type { TimeTrackingValue } from "./types";

/** A Time Tracking cell value, `{seconds: 0, running_since: null}` for an empty or malformed one. */
export function readTimeTrackingValue(value: unknown): TimeTrackingValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { seconds: 0, running_since: null };
  const raw = value as Partial<TimeTrackingValue>;
  return {
    seconds: Math.max(0, Math.floor(Number(raw.seconds) || 0)),
    running_since: typeof raw.running_since === "string" && raw.running_since ? raw.running_since : null,
    running_user_id: raw.running_user_id ?? null,
  };
}

/** Seconds the running stretch has counted so far, 0 while stopped. */
export function runningSeconds(value: TimeTrackingValue, now: number): number {
  if (!value.running_since) return 0;
  const started = new Date(value.running_since).getTime();
  return Number.isNaN(started) ? 0 : Math.max(0, Math.floor((now - started) / 1000));
}

/** monday.com's cell total: "2h 41m 53s", "41m 53s", "0m 0s". */
export function formatTrackedTotal(total_seconds: number): string {
  const seconds = Math.max(0, Math.floor(total_seconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return hours > 0 ? `${hours}h ${minutes}m ${rest}s` : `${minutes}m ${rest}s`;
}

/** A session's duration as the log shows it, "00:09:22". */
export function formatClockDuration(total_seconds: number): string {
  const seconds = Math.max(0, Math.floor(total_seconds));
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
}

/** The pieces a session form edits, in the browser's own time zone. */
export interface SessionDraft {
  date: string;
  start_time: string;
  end_time: string;
}

/** A session's start and end as form fields ("2026-12-08", "09:00", "10:30"). */
export function draftFromRange(started_at: string, ended_at: string): SessionDraft {
  const start = new Date(started_at);
  const end = new Date(ended_at);
  return { date: format(start, "yyyy-MM-dd"), start_time: format(start, "HH:mm"), end_time: format(end, "HH:mm") };
}

/** A fresh "Add session manually" form: today, the last hour up to now. */
export function draftForNow(): SessionDraft {
  const end = new Date();
  end.setSeconds(0, 0);
  const start = new Date(end.getTime() - 60 * 60 * 1000);
  if (format(start, "yyyy-MM-dd") !== format(end, "yyyy-MM-dd")) start.setHours(0, 0, 0, 0);
  return { date: format(end, "yyyy-MM-dd"), start_time: format(start, "HH:mm"), end_time: format(end, "HH:mm") };
}

/** A local date and time field pair as a Date, null while incomplete. */
function localDate(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  const result = new Date(year, month - 1, day, hours, minutes, 0, 0);
  return Number.isNaN(result.getTime()) ? null : result;
}

/** What a draft resolves to, or why it cannot be saved. */
export type DraftOutcome = { started_at: Date; ended_at: Date; duration_seconds: number; error: null } | { error: string };

/**
 * Checks a draft against the same rules the API applies: end after start, not in the future,
 * no longer than `max_seconds`. `day_offset` keeps an edited session that crossed midnight
 * ending on its own next day.
 */
export function resolveDraft(draft: SessionDraft, max_seconds: number, day_offset = 0): DraftOutcome {
  const started_at = localDate(draft.date, draft.start_time);
  const ended_at = localDate(draft.date, draft.end_time);
  if (!started_at || !ended_at) return { error: "Pick a date, a start time and an end time." };
  if (day_offset > 0) ended_at.setDate(ended_at.getDate() + day_offset);

  if (ended_at.getTime() <= started_at.getTime()) return { error: "The end time must be later than the start time." };
  if (ended_at.getTime() > Date.now() + 60_000) return { error: "Sessions cannot end in the future." };
  const duration_seconds = Math.round((ended_at.getTime() - started_at.getTime()) / 1000);
  if (duration_seconds > max_seconds) return { error: "A session cannot be longer than 24 hours." };

  return { started_at, ended_at, duration_seconds, error: null };
}

/** Whole days between a session's start and end dates, 1 for one that crossed midnight. */
export function sessionDayOffset(started_at: string, ended_at: string): number {
  const start = new Date(started_at);
  const end = new Date(ended_at);
  const start_day = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const end_day = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  return Math.max(0, Math.round((end_day - start_day) / 86_400_000));
}

/** An id for one "Add session manually" submit, so a retried request is not counted twice. */
export function newClientRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
