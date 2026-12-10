import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { VIEWER_ID, makeFeedDto, makeViewerThreadDto } from "../support/feedFixtures";
import type { FeedUpdateDto } from "@/types/feed";
import { default_feed_filters, type FeedFilters } from "@/data/update-feed-data";

// The inbox modal and the top bar bubble share one count: every action in the inbox moves the
// bubble at once, the way monday.com clears it while the viewer works through their updates.

type Handler = (payload: unknown) => void;

const socket = vi.hoisted(() => ({ handler: null as null | Handler }));
const auth = vi.hoisted(() => ({
  user: { id: 57, full_name: "Tester QA", first_name: "Tester", last_name: "QA", profile_photo_url: null } as Record<string, unknown> | null,
}));
const service = vi.hoisted(() => ({
  listUpdates: vi.fn(),
  listBoards: vi.fn(),
  getUnreadCount: vi.fn(),
  closeThread: vi.fn(),
  reopenClosed: vi.fn(),
  markUnseen: vi.fn(),
  markSeen: vi.fn(),
  markAllSeen: vi.fn(),
}));

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock("@/lib/api-client", () => ({ getToken: () => "token" }));
vi.mock("@/services/feed.service", () => ({ feedService: service }));
vi.mock("@/lib/echo", () => ({
  listenOnPrivateChannel: (_token: string, _channel: string, _event: string, handler: Handler) => {
    socket.handler = handler;
    return () => {
      socket.handler = null;
    };
  },
}));

import { useFeedUpdates } from "@/hooks/useFeedUpdates";
import { applyServerFeedUnreadCount, getFeedUnreadCount, resetFeedUnreadCount, setFeedUnreadCount, useFeedUnreadCount } from "@/hooks/feedUnreadStore";

/** The inbox's default view: unread updates only. Module level so it stays the same object between renders. */
const UNREAD_ONLY: FeedFilters = { ...default_feed_filters, unread_only: true };

const page = (data: FeedUpdateDto[]) => ({ data, meta: { next_cursor: null, has_more: false } });

/** Opens the inbox on `cards` with the bubble at `count`. */
const openInbox = async (cards: FeedUpdateDto[], count: number, filters: FeedFilters = UNREAD_ONLY, tab: "all" | "account" = "all") => {
  service.listUpdates.mockResolvedValue(page(cards));
  const hook = renderHook(() => ({ feed: useFeedUpdates({ tab, filters }), bubble: useFeedUnreadCount() }));
  await waitFor(() => expect(hook.result.current.feed.is_loading).toBe(false));
  act(() => setFeedUnreadCount(count));
  return hook;
};

beforeEach(() => {
  auth.user = { id: VIEWER_ID, full_name: "Tester QA", first_name: "Tester", last_name: "QA", profile_photo_url: null };
  socket.handler = null;
  Object.values(service).forEach((mock) => mock.mockReset());
  service.listBoards.mockResolvedValue([]);
  // The batched recount after a close stays in flight, so each test reads only the optimistic change.
  service.getUnreadCount.mockImplementation(() => new Promise(() => {}));
  resetFeedUnreadCount();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("inbox actions move the shared bubble", () => {
  test("closing a card drops the bubble by its unread replies and the card leaves the list", async () => {
    const hook = await openInbox([makeViewerThreadDto("ic-1", 2), makeViewerThreadDto("ic-5", 1)], 3);
    service.closeThread.mockResolvedValue({ data: makeViewerThreadDto("ic-1", 0), closed_comment_ids: [2, 3] });

    await act(() => hook.result.current.feed.markThreadRead("ic-1"));

    expect(hook.result.current.bubble).toBe(1);
    expect(hook.result.current.feed.unread_count).toBe(1);
    expect(hook.result.current.feed.updates.map((card) => card.id)).toEqual(["ic-5"]);
    expect(service.closeThread).toHaveBeenCalledWith("ic-1", true);
  });

  test("the bubble drops before the server answers, like monday.com", async () => {
    const hook = await openInbox([makeViewerThreadDto("ic-1", 4)], 4);
    service.closeThread.mockImplementation(() => new Promise(() => {}));

    act(() => {
      void hook.result.current.feed.markThreadRead("ic-1");
    });

    expect(hook.result.current.bubble).toBe(0);
  });

  test("closing every card clears the bubble", async () => {
    const hook = await openInbox([makeViewerThreadDto("ic-1", 3), makeViewerThreadDto("ic-5", 1)], 4);
    service.closeThread.mockResolvedValue({ data: makeViewerThreadDto("ic-1", 0), closed_comment_ids: [] });

    await act(() => hook.result.current.feed.markThreadRead("ic-1"));
    await act(() => hook.result.current.feed.markThreadRead("ic-5"));

    expect(hook.result.current.bubble).toBe(0);
    expect(hook.result.current.feed.updates).toHaveLength(0);
  });

  test("undo the last close brings the card and its count back, reopening only what the close read", async () => {
    const hook = await openInbox([makeViewerThreadDto("ic-1", 2)], 2);
    service.closeThread.mockResolvedValue({ data: makeViewerThreadDto("ic-1", 0), closed_comment_ids: [11, 12] });
    service.reopenClosed.mockResolvedValue(makeViewerThreadDto("ic-1", 2));

    let undo: (() => Promise<void>) | null = null;
    await act(async () => {
      undo = await hook.result.current.feed.markThreadRead("ic-1");
    });
    expect(hook.result.current.bubble).toBe(0);

    await act(() => undo!());

    expect(hook.result.current.bubble).toBe(2);
    expect(hook.result.current.feed.updates.map((card) => card.id)).toEqual(["ic-1"]);
    expect(service.reopenClosed).toHaveBeenCalledWith("ic-1", [11, 12]);
  });

  test("a close the server refuses puts the card and the count back", async () => {
    const hook = await openInbox([makeViewerThreadDto("ic-1", 2)], 2);
    service.closeThread.mockRejectedValue(new Error("offline"));

    await act(async () => {
      await expect(hook.result.current.feed.markThreadRead("ic-1")).rejects.toThrow("offline");
    });

    expect(hook.result.current.bubble).toBe(2);
    expect(hook.result.current.feed.updates.map((card) => card.id)).toEqual(["ic-1"]);
  });

  test("a failed undo closes the card again and keeps the lower count", async () => {
    const hook = await openInbox([makeViewerThreadDto("ic-1", 2)], 2);
    service.closeThread.mockResolvedValue({ data: makeViewerThreadDto("ic-1", 0), closed_comment_ids: [11, 12] });
    service.reopenClosed.mockRejectedValue(new Error("offline"));

    let undo: (() => Promise<void>) | null = null;
    await act(async () => {
      undo = await hook.result.current.feed.markThreadRead("ic-1");
    });
    await act(async () => {
      await expect(undo!()).rejects.toThrow("offline");
    });

    expect(hook.result.current.bubble).toBe(0);
    expect(hook.result.current.feed.updates).toHaveLength(0);
  });

  test("closing a card that is already read changes nothing", async () => {
    const hook = await openInbox([makeViewerThreadDto("ic-1", 0)], 1, default_feed_filters);

    let undo: unknown = "not called";
    await act(async () => {
      undo = await hook.result.current.feed.markThreadRead("ic-1");
    });

    expect(undo).toBeNull();
    expect(service.closeThread).not.toHaveBeenCalled();
    expect(hook.result.current.bubble).toBe(1);
  });

  test("on All account updates, closing a card that never concerned the viewer leaves the bubble alone", async () => {
    const stranger_thread = makeFeedDto("ic-1", { replies: [makeFeedDto("ic-2", { thread_id: "ic-1", is_reply: true })] });
    const hook = await openInbox([stranger_thread], 2, UNREAD_ONLY, "account");
    service.closeThread.mockResolvedValue({ data: stranger_thread, closed_comment_ids: [1, 2] });

    await act(() => hook.result.current.feed.markThreadRead("ic-1"));

    expect(hook.result.current.bubble).toBe(2);
  });

  test("Mark all updates as read takes the server's count", async () => {
    const hook = await openInbox([makeViewerThreadDto("ic-1", 2), makeViewerThreadDto("ic-5", 1)], 3);
    service.markAllSeen.mockResolvedValue({ marked_count: 3, unread_count: 0 });

    await act(() => hook.result.current.feed.markAllSeen());

    expect(hook.result.current.bubble).toBe(0);
    expect(hook.result.current.feed.updates).toHaveLength(0);
  });

  test("Close All on one board keeps the count of the other boards", async () => {
    const on_other_board = makeViewerThreadDto("ic-5", 1, { board: { id: 8, name: "Ops", parent_name: null } });
    const hook = await openInbox([makeViewerThreadDto("ic-1", 2), on_other_board], 3);
    service.markAllSeen.mockResolvedValue({ marked_count: 2, unread_count: 1 });

    let marked = 0;
    await act(async () => {
      marked = await hook.result.current.feed.markBoardRead("4");
    });

    expect(marked).toBe(2);
    expect(hook.result.current.bubble).toBe(1);
    expect(hook.result.current.feed.updates.map((card) => card.id)).toEqual(["ic-5"]);
  });

  test("reopening a read thread brings its replies back into the bubble", async () => {
    const hook = await openInbox([makeViewerThreadDto("ic-1", 0)], 0, default_feed_filters);
    service.markUnseen.mockResolvedValue(makeViewerThreadDto("ic-1", 3));

    await act(() => hook.result.current.feed.markThreadUnread("ic-1"));

    expect(hook.result.current.bubble).toBe(3);
    expect(service.markUnseen).toHaveBeenCalledWith("ic-1", true);
  });

  test("a live update reaching the open inbox never counts twice, the sync hook owns the bubble", async () => {
    const hook = await openInbox([], 0);

    act(() => socket.handler?.(makeFeedDto("ic-9", { is_mentioned: true })));

    expect(hook.result.current.bubble).toBe(0);
    expect(hook.result.current.feed.pending_count).toBe(1);
  });
});

describe("per board badges", () => {
  test("a count changed on another device reloads the board list once", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openInbox([], 3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    service.listBoards.mockClear();

    act(() => {
      applyServerFeedUnreadCount(1);
      applyServerFeedUnreadCount(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900);
    });

    expect(getFeedUnreadCount()).toBe(0);
    expect(service.listBoards).toHaveBeenCalledTimes(1);
  });

  test("a caller that never shows the list does not load boards", async () => {
    renderHook(() => useFeedUpdates({ tab: "all", load_updates: false }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(service.listUpdates).not.toHaveBeenCalled();
    expect(service.listBoards).not.toHaveBeenCalled();
  });
});
