import { afterEach, describe, expect, test, vi } from "vitest";
import {
  draftFromRange,
  formatClockDuration,
  formatTrackedTotal,
  readTimeTrackingValue,
  resolveDraft,
  runningSeconds,
  sessionDayOffset,
} from "@/components/board/table/timeTrackingUtils";

afterEach(() => {
  vi.useRealTimers();
});

describe("time tracking formatting", () => {
  test("the cell total reads like monday.com", () => {
    expect(formatTrackedTotal(0)).toBe("0m 0s");
    expect(formatTrackedTotal(2513)).toBe("41m 53s");
    expect(formatTrackedTotal(9713)).toBe("2h 41m 53s");
  });

  test("a session duration is a clock", () => {
    expect(formatClockDuration(562)).toBe("00:09:22");
    expect(formatClockDuration(23400)).toBe("06:30:00");
  });

  test("a malformed value reads as an empty, stopped timer", () => {
    expect(readTimeTrackingValue(null)).toEqual({ seconds: 0, running_since: null });
    expect(readTimeTrackingValue({ seconds: "12.7", running_since: "" })).toEqual({ seconds: 12, running_since: null, running_user_id: null });
  });

  test("a running timer counts from its start", () => {
    const start = "2026-12-08T09:00:00.000Z";
    expect(runningSeconds({ seconds: 0, running_since: start }, Date.parse("2026-12-08T09:01:30.000Z"))).toBe(90);
    expect(runningSeconds({ seconds: 0, running_since: null }, Date.now())).toBe(0);
  });
});

describe("session drafts", () => {
  test("a valid draft works out its duration", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 8, 12, 0));
    const outcome = resolveDraft({ date: "2026-12-08", start_time: "09:00", end_time: "10:30" }, 86400);
    expect(outcome.error).toBeNull();
    if (outcome.error === null) expect(outcome.duration_seconds).toBe(5400);
  });

  test("the end must come after the start", () => {
    expect(resolveDraft({ date: "2026-12-01", start_time: "10:00", end_time: "09:00" }, 86400).error).toBe("The end time must be later than the start time.");
  });

  test("a session cannot end in the future", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 8, 12, 0));
    expect(resolveDraft({ date: "2026-12-08", start_time: "11:00", end_time: "13:00" }, 86400).error).toBe("Sessions cannot end in the future.");
  });

  test("a session that crossed midnight keeps ending on the next day", () => {
    const started_at = new Date(2026, 11, 1, 23, 0).toISOString();
    const ended_at = new Date(2026, 11, 2, 1, 0).toISOString();
    expect(sessionDayOffset(started_at, ended_at)).toBe(1);
    const draft = draftFromRange(started_at, ended_at);
    const outcome = resolveDraft(draft, 86400, 1);
    expect(outcome.error).toBeNull();
    if (outcome.error === null) expect(outcome.duration_seconds).toBe(7200);
  });
});
