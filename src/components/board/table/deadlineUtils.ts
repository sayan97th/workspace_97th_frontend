import type { CellValue, DateDeadline, PersonDef, StatusDef } from "./types";
import { splitDateTime } from "./dateUtils";
import { isDoneStatusLabel } from "./progressTracking";

/*
 * Deadline mode, monday style: a Date column set as a deadline draws a small icon next to each
 * date. A pie fills in quarters as the date gets closer (empty a week or more away, full on the
 * day), a red alert replaces it once the date has passed and a green check once the item's
 * Status reads done.
 */

/** How many days ahead the countdown pie starts to fill. Further dates show an empty ring. */
export const DEADLINE_WINDOW_DAYS = 7;

export type DeadlinePhase = "done" | "overdue" | "today" | "upcoming";

export interface DeadlineState {
  phase: DeadlinePhase;
  /** Whole calendar days from today to the date, negative once it has passed. */
  days_left: number;
  /** Share of the pie filled, 0 to 1 in quarter steps. */
  fill: number;
  /** Short hover text, e.g. "3 days left" or "Overdue by 2 days". */
  label: string;
}

const MS_PER_DAY = 86_400_000;

/** Calendar days between two local dates, counted on UTC midnights so a daylight saving change never skews it. */
const calendarDaysBetween = (from: Date, to: Date): number =>
  Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / MS_PER_DAY);

const pluralDays = (count: number): string => `${count} ${count === 1 ? "day" : "days"}`;

/** The pie's fill for a date `days_left` away: full on the day, then one quarter less every two days, empty from a week out. */
export function countdownFill(days_left: number): number {
  if (days_left <= 0) return 1;
  if (days_left >= DEADLINE_WINDOW_DAYS) return 0;
  return Math.ceil((DEADLINE_WINDOW_DAYS - days_left) / 2) / 4;
}

/**
 * Where a deadline stands. A date with a time is overdue once that time has passed, a date
 * alone only from the next day on, like monday.com. Null when the cell holds no date.
 */
export function deadlineStateOf(value: string | undefined, is_done: boolean, now: Date = new Date()): DeadlineState | null {
  const { date_iso, time } = splitDateTime(value);
  const parts = date_iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [year, month, day] = parts;
  const due = new Date(year, month - 1, day, time?.hours ?? 23, time?.minutes ?? 59, time ? 0 : 59);
  const days_left = calendarDaysBetween(now, due);

  if (is_done) return { phase: "done", days_left, fill: 1, label: "Done" };
  if (days_left < 0) return { phase: "overdue", days_left, fill: 1, label: `Overdue by ${pluralDays(-days_left)}` };
  if (days_left === 0) {
    return now > due ? { phase: "overdue", days_left, fill: 1, label: "Overdue" } : { phase: "today", days_left, fill: 1, label: "Due today" };
  }
  return { phase: "upcoming", days_left, fill: countdownFill(days_left), label: `${pluralDays(days_left)} left` };
}

/** True when the row's Status cell that the deadline follows holds one of its done labels. */
export function isDeadlineDone(deadline: DateDeadline | undefined, values: Record<string, CellValue>): boolean {
  if (!deadline?.status_column_id) return false;
  const status_value = values[deadline.status_column_id];
  return typeof status_value === "string" && status_value !== "" && deadline.done_label_ids.includes(status_value);
}

/** The labels a deadline counts as done when none were picked: monday's default, the label named "Done". */
export const defaultDoneLabelIds = (options: StatusDef[]): string[] => options.filter((option) => isDoneStatusLabel(option.label)).map((option) => option.id);

/** The names in the row's owner People cell, when the deadline names one. People no longer on the board are skipped. */
export function deadlineOwnerNames(deadline: DateDeadline | undefined, values: Record<string, CellValue>, people: PersonDef[]): string[] {
  if (!deadline?.people_column_id) return [];
  const owner_value = values[deadline.people_column_id];
  const owner_ids = Array.isArray(owner_value) ? (owner_value as unknown[]).map(String) : typeof owner_value === "string" && owner_value ? [owner_value] : [];
  return owner_ids.flatMap((owner_id) => people.find((person) => person.id === owner_id)?.name ?? []);
}
