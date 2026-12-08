import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import TimeTrackingLogPanel from "@/components/board/table/menus/TimeTrackingLogPanel";
import type { TimeTrackingLog, TimeTrackingLogApi, TimeTrackingSession } from "@/components/board/table/types";

const ana = { id: "41", initials: "AL", name: "Ana Lopez", color: "#579bfc" };

function session(overrides: Partial<TimeTrackingSession> = {}): TimeTrackingSession {
  return {
    id: "1",
    user: { id: "41", name: "Ana Lopez", avatar_url: null },
    started_at: new Date(2026, 10, 19, 11, 11).toISOString(),
    ended_at: new Date(2026, 10, 19, 11, 20, 22).toISOString(),
    duration_seconds: 562,
    is_manual: false,
    ...overrides,
  };
}

function makeLog(sessions: TimeTrackingSession[]): TimeTrackingLog {
  return {
    sessions,
    value: { seconds: sessions.reduce((sum, entry) => sum + entry.duration_seconds, 0), running_since: null },
    can_edit: true,
    can_manage_others: false,
    max_session_seconds: 86400,
  };
}

function makeApi(initial: TimeTrackingLog): TimeTrackingLogApi {
  return {
    load: vi.fn(() => Promise.resolve(initial)),
    add: vi.fn(() => Promise.resolve(initial)),
    update: vi.fn(() => Promise.resolve(initial)),
    remove: vi.fn(() => Promise.resolve(makeLog([]))),
    clear: vi.fn(() => Promise.resolve(makeLog([]))),
    exportToExcel: vi.fn(() => Promise.resolve()),
  };
}

function renderPanel(api: TimeTrackingLogApi) {
  return render(
    <TimeTrackingLogPanel node_id="7" column_id="9" api={api} people={[ana]} current_user_id="41" can_edit_cell onClose={vi.fn()} />
  );
}

describe("TimeTrackingLogPanel", () => {
  beforeEach(() => {
    // jsdom has no hit testing, PopoverPanel asks for it to hide the panel behind sticky headers.
    if (!document.elementsFromPoint) document.elementsFromPoint = () => [];
  });

  test("lists every session with its date, times and duration, manual ones marked", async () => {
    const api = makeApi(makeLog([session({ id: "2", is_manual: true, duration_seconds: 1800 }), session()]));
    renderPanel(api);

    expect(await screen.findByText("00:09:22")).toBeInTheDocument();
    expect(screen.getByText("00:30:00").closest(".time-log__row")).toHaveClass("time-log__row--manual");
    expect(screen.getAllByText("Nov 19")).toHaveLength(2);
    expect(screen.getAllByText(/11:11 AM - 11:20 AM/)).toHaveLength(2);
    expect(api.load).toHaveBeenCalledWith("7", "9");
  });

  test("adds a session manually with an idempotency key", async () => {
    const api = makeApi(makeLog([]));
    renderPanel(api);

    fireEvent.click(await screen.findByRole("button", { name: /Add session manually/ }));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "09:00" } });
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "10:30" } });
    expect(screen.getByText("01:30:00")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(api.add).toHaveBeenCalledTimes(1));
    const input = vi.mocked(api.add).mock.calls[0][2];
    expect(new Date(input.ended_at).getTime() - new Date(input.started_at).getTime()).toBe(5400 * 1000);
    expect(input.client_request_id).toBeTruthy();
    expect(input.user_id).toBeUndefined();
  });

  test("blocks a session whose end is before its start", async () => {
    renderPanel(makeApi(makeLog([])));

    fireEvent.click(await screen.findByRole("button", { name: /Add session manually/ }));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "10:00" } });
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "09:00" } });

    expect(screen.getByText("The end time must be later than the start time.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });

  test("edits a session from its row", async () => {
    const api = makeApi(makeLog([session()]));
    renderPanel(api);

    fireEvent.click(await screen.findByTitle("Click to edit"));
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "11:41" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
    const [, , session_id, input] = vi.mocked(api.update).mock.calls[0];
    expect(session_id).toBe("1");
    expect(new Date(input.ended_at).getTime() - new Date(input.started_at).getTime()).toBe(30 * 60 * 1000);
  });

  test("asks before deleting a session", async () => {
    const api = makeApi(makeLog([session()]));
    renderPanel(api);

    fireEvent.click(await screen.findByRole("button", { name: /Delete session/ }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete this session?" });
    expect(api.remove).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(api.remove).toHaveBeenCalledWith("7", "9", "1"));
    expect(await screen.findByText("No sessions yet")).toBeInTheDocument();
  });

  test("hides editing for someone else's session when not a board owner", async () => {
    renderPanel(makeApi(makeLog([session({ user: { id: "99", name: "Ben Ortiz", avatar_url: null } })])));

    await screen.findByText("00:09:22");
    expect(screen.queryByRole("button", { name: /Delete session/ })).not.toBeInTheDocument();
    expect(screen.queryByTitle("Click to edit")).not.toBeInTheDocument();
  });
});
