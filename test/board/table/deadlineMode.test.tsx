import { describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { countdownFill, deadlineOwnerNames, deadlineStateOf, defaultDoneLabelIds, isDeadlineDone } from "@/components/board/table/deadlineUtils";
import DeadlineIndicator, { LiveDeadlineIndicator } from "@/components/board/table/cells/DeadlineIndicator";
import DeadlineSettingsPanel from "@/components/board/table/menus/DeadlineSettingsPanel";
import type { DateDeadline, DeadlineStatusColumn, PersonDef } from "@/components/board/table/types";

// Wednesday, Dec 2 2026 at 10:00, local time.
const NOW = new Date(2026, 11, 2, 10, 0);

describe("deadline countdown", () => {
  test("the pie fills a quarter every two days, empty from a week out", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 12].map(countdownFill)).toEqual([1, 0.75, 0.75, 0.5, 0.5, 0.25, 0.25, 0, 0]);
  });

  test("dates ahead count the days left", () => {
    expect(deadlineStateOf("2026-12-04", false, NOW)).toMatchObject({ phase: "upcoming", days_left: 2, fill: 0.75, label: "2 days left" });
    expect(deadlineStateOf("2026-12-03", false, NOW)).toMatchObject({ phase: "upcoming", days_left: 1, label: "1 day left" });
    expect(deadlineStateOf("2026-12-08", false, NOW)).toMatchObject({ phase: "upcoming", fill: 0.25 });
  });

  test("a date alone is due all day and overdue from the next day", () => {
    expect(deadlineStateOf("2026-12-02", false, NOW)).toMatchObject({ phase: "today", label: "Due today" });
    expect(deadlineStateOf("2026-11-24", false, NOW)).toMatchObject({ phase: "overdue", days_left: -8, label: "Overdue by 8 days" });
    expect(deadlineStateOf("2026-12-01", false, NOW)).toMatchObject({ label: "Overdue by 1 day" });
  });

  test("a date with a time is overdue once that time passes", () => {
    expect(deadlineStateOf("2026-12-02T09:30", false, NOW)).toMatchObject({ phase: "overdue", label: "Overdue" });
    expect(deadlineStateOf("2026-12-02T17:00", false, NOW)).toMatchObject({ phase: "today" });
  });

  test("done wins over every other state, and an empty cell has none", () => {
    expect(deadlineStateOf("2026-11-20", true, NOW)).toMatchObject({ phase: "done", label: "Done" });
    expect(deadlineStateOf("", false, NOW)).toBeNull();
  });

  test("done reads the followed Status cell", () => {
    const deadline: DateDeadline = { enabled: true, status_column_id: "s1", done_label_ids: ["done"] };
    expect(isDeadlineDone(deadline, { s1: "done" })).toBe(true);
    expect(isDeadlineDone(deadline, { s1: "working" })).toBe(false);
    expect(isDeadlineDone({ ...deadline, status_column_id: null }, { s1: "done" })).toBe(false);
  });

  test("owner names come from the deadline's People column", () => {
    const people: PersonDef[] = [
      { id: "1", initials: "AG", name: "Ana Gomez", color: "#579bfc" },
      { id: "2", initials: "LP", name: "Luis Perez", color: "#ff7575" },
    ];
    const deadline: DateDeadline = { enabled: true, status_column_id: null, done_label_ids: [], people_column_id: "p1" };
    expect(deadlineOwnerNames(deadline, { p1: ["2", "1", "9"] }, people)).toEqual(["Luis Perez", "Ana Gomez"]);
    expect(deadlineOwnerNames({ ...deadline, people_column_id: null }, { p1: ["1"] }, people)).toEqual([]);
  });

  test("the default done label is the one named Done", () => {
    expect(defaultDoneLabelIds([{ id: "a", label: "Working on it", color: "#fdab3d" }, { id: "b", label: " done ", color: "#00c875" }])).toEqual(["b"]);
  });
});

describe("DeadlineIndicator", () => {
  test("names its state for screen readers", () => {
    render(<DeadlineIndicator state={{ phase: "upcoming", days_left: 3, fill: 0.5, label: "3 days left" }} />);
    expect(screen.getByRole("img", { name: "3 days left" })).toHaveAttribute("data-phase", "upcoming");
  });
});

describe("LiveDeadlineIndicator", () => {
  test("moves on by itself as time passes, no refresh needed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 2, 16, 58));
    try {
      render(<LiveDeadlineIndicator value="2026-12-02T17:00" is_done={false} owner_names={["Ana Gomez"]} />);
      expect(screen.getByRole("img", { name: "Due today. Owner: Ana Gomez" })).toHaveAttribute("data-phase", "today");
      act(() => {
        vi.advanceTimersByTime(3 * 60_000);
      });
      expect(screen.getByRole("img")).toHaveAttribute("data-phase", "overdue");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("DeadlineSettingsPanel", () => {
  const status_columns: DeadlineStatusColumn[] = [
    {
      id: "s1",
      title: "Status",
      options: [
        { id: "working", label: "Working on it", color: "#fdab3d" },
        { id: "done", label: "Done", color: "#00c875" },
      ],
    },
    { id: "s2", title: "Review", options: [{ id: "approved", label: "Approved", color: "#00c875" }] },
  ];

  const toggle = () => fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Deadline mode" }));

  test("the switch turns it on with the first Status column and its Done label", () => {
    const onChange = vi.fn();
    render(<DeadlineSettingsPanel status_columns={status_columns} onChange={onChange} />);
    expect(screen.getByRole("menuitemradio", { name: "Status" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByText(/People column/)).toBeNull();
    toggle();
    expect(onChange).toHaveBeenCalledWith({ enabled: true, status_column_id: "s1", done_label_ids: ["done"], people_column_id: null });
  });

  test("the switch turns it off and keeps the setup", () => {
    const onChange = vi.fn();
    render(<DeadlineSettingsPanel deadline={{ enabled: true, status_column_id: "s1", done_label_ids: ["done", "working"] }} status_columns={status_columns} onChange={onChange} />);
    expect(screen.getByRole("menuitemcheckbox", { name: "Deadline mode" })).toHaveAttribute("aria-checked", "true");
    toggle();
    expect(onChange).toHaveBeenLastCalledWith({ enabled: false, status_column_id: "s1", done_label_ids: ["done", "working"], people_column_id: null });
  });

  test("while on, every edit saves right away, an empty done list is never saved", () => {
    const onChange = vi.fn();
    render(<DeadlineSettingsPanel deadline={{ enabled: true, status_column_id: "s1", done_label_ids: ["done"] }} status_columns={status_columns} onChange={onChange} />);
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Working on it" }));
    expect(onChange).toHaveBeenLastCalledWith({ enabled: true, status_column_id: "s1", done_label_ids: ["done", "working"], people_column_id: null });
    onChange.mockClear();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Review" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText("Pick at least one done label.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Approved" }));
    expect(onChange).toHaveBeenLastCalledWith({ enabled: true, status_column_id: "s2", done_label_ids: ["approved"], people_column_id: null });
  });

  test("while off, edits wait for the switch", () => {
    const onChange = vi.fn();
    render(<DeadlineSettingsPanel deadline={{ enabled: false, status_column_id: "s1", done_label_ids: ["done"] }} status_columns={status_columns} onChange={onChange} />);
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Working on it" }));
    expect(onChange).not.toHaveBeenCalled();
    toggle();
    expect(onChange).toHaveBeenCalledWith({ enabled: true, status_column_id: "s1", done_label_ids: ["done", "working"], people_column_id: null });
  });
});
