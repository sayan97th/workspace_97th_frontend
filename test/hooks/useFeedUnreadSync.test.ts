import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { VIEWER_ID, makeFeedDto, makeFeedReplyDto, viewer_actor } from "../support/feedFixtures";

// How the top bar keeps the inbox bubble live: the server's `feed_unread_count` push, new
// updates on `feed.{user_id}`, and the REST catch ups when the socket cannot be trusted.

type Handler = (payload: unknown) => void;

const socket = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  channels: [] as string[],
  connection_handler: null as null | ((state: string) => void),
  stopped: [] as string[],
}));
const auth = vi.hoisted(() => ({ user: { id: 57 } as { id: number } | null }));
const service = vi.hoisted(() => ({ getUnreadCount: vi.fn<() => Promise<number>>() }));

vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: auth.user }) }));
vi.mock("@/lib/api-client", () => ({ getToken: () => "token" }));
vi.mock("@/services/feed.service", () => ({ feedService: service }));
vi.mock("@/lib/echo", () => ({
  listenOnPrivateChannel: (_token: string, channel: string, event: string, handler: Handler) => {
    socket.channels.push(channel);
    socket.handlers.set(event, handler);
    return () => {
      socket.handlers.delete(event);
      socket.stopped.push(event);
    };
  },
  subscribeToConnectionState: (_token: string, handler: (state: string) => void) => {
    socket.connection_handler = handler;
    handler("connected");
    return () => {
      socket.connection_handler = null;
    };
  },
}));

import { countsForViewer, useFeedUnreadSync } from "@/hooks/useFeedUnreadSync";
import { adjustFeedUnreadCount, getFeedUnreadCount, resetFeedUnreadCount } from "@/hooks/feedUnreadStore";

const push = (event: string, payload: unknown) => act(() => socket.handlers.get(event)?.(payload));

/** Lets queued timers and the promises they start settle. */
const flush = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

const mount = async () => {
  const hook = renderHook(() => useFeedUnreadSync());
  await flush(0);
  return hook;
};

beforeEach(() => {
  vi.useFakeTimers();
  auth.user = { id: VIEWER_ID };
  socket.handlers.clear();
  socket.channels = [];
  socket.stopped = [];
  service.getUnreadCount.mockReset().mockResolvedValue(0);
  resetFeedUnreadCount();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useFeedUnreadSync", () => {
  test("loads the count on sign in and listens on the viewer's own feed channel", async () => {
    service.getUnreadCount.mockResolvedValue(4);
    await mount();

    expect(getFeedUnreadCount()).toBe(4);
    expect(new Set(socket.channels)).toEqual(new Set([`feed.${VIEWER_ID}`]));
    expect([...socket.handlers.keys()].sort()).toEqual([".feed_unread_count", ".new_feed_update"]);
  });

  test("the server's count push sets the bubble, as when the inbox is cleared on another device", async () => {
    service.getUnreadCount.mockResolvedValue(4);
    await mount();

    push(".feed_unread_count", { unread_count: 0 });

    expect(getFeedUnreadCount()).toBe(0);
  });

  test("a malformed push is ignored", async () => {
    service.getUnreadCount.mockResolvedValue(3);
    await mount();

    push(".feed_unread_count", { unread_count: "zero" });
    push(".feed_unread_count", null);

    expect(getFeedUnreadCount()).toBe(3);
  });

  test("a new update that concerns the viewer bumps the bubble at once, then a refetch confirms it", async () => {
    service.getUnreadCount.mockResolvedValue(1);
    await mount();
    service.getUnreadCount.mockResolvedValue(2);

    push(".new_feed_update", makeFeedDto("ic-1", { is_mentioned: true }));
    expect(getFeedUnreadCount()).toBe(2);

    service.getUnreadCount.mockClear();
    await flush(1600);
    expect(service.getUnreadCount).toHaveBeenCalledTimes(1);
    expect(getFeedUnreadCount()).toBe(2);
  });

  test("an update that does not concern the viewer never moves the bubble", async () => {
    service.getUnreadCount.mockResolvedValue(1);
    await mount();
    service.getUnreadCount.mockClear();

    push(".new_feed_update", makeFeedDto("ic-1"));
    await flush(2000);

    expect(getFeedUnreadCount()).toBe(1);
    expect(service.getUnreadCount).not.toHaveBeenCalled();
  });

  test("the refetch after a live bump corrects it when the server does not count the update", async () => {
    service.getUnreadCount.mockResolvedValue(0);
    await mount();

    // A reply on a board the viewer hid from the inbox: the payload looks concerning, the server says no.
    push(".new_feed_update", makeFeedReplyDto("ic-2", "ic-1", { thread: makeFeedDto("ic-1", { actor: viewer_actor }) }));
    expect(getFeedUnreadCount()).toBe(1);

    await flush(1600);
    expect(getFeedUnreadCount()).toBe(0);
  });

  test("signing out clears the bubble so the next account never sees it", async () => {
    service.getUnreadCount.mockResolvedValue(6);
    const hook = await mount();

    auth.user = null;
    hook.rerender();
    await flush(0);

    expect(getFeedUnreadCount()).toBe(0);
    expect(socket.handlers.size).toBe(0);
  });

  test("coming back to the tab refetches, since pushes sent while away may be lost", async () => {
    service.getUnreadCount.mockResolvedValue(2);
    await mount();
    service.getUnreadCount.mockResolvedValue(0);

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await flush(300);

    expect(getFeedUnreadCount()).toBe(0);
  });

  test("while the socket is down a slow poll keeps the bubble right, and reconnecting stops it", async () => {
    service.getUnreadCount.mockResolvedValue(3);
    await mount();

    act(() => socket.connection_handler?.("unavailable"));
    service.getUnreadCount.mockClear().mockResolvedValue(1);

    await flush(30_000);
    expect(service.getUnreadCount).toHaveBeenCalledTimes(1);
    expect(getFeedUnreadCount()).toBe(1);

    act(() => socket.connection_handler?.("connected"));
    await flush(0);
    expect(service.getUnreadCount).toHaveBeenCalledTimes(2);

    service.getUnreadCount.mockClear();
    await flush(90_000);
    expect(service.getUnreadCount).not.toHaveBeenCalled();
  });

  test("a socket that is only connecting does not start the poll", async () => {
    await mount();
    act(() => socket.connection_handler?.("connecting"));
    service.getUnreadCount.mockClear();

    await flush(60_000);

    expect(service.getUnreadCount).not.toHaveBeenCalled();
  });

  test("unmounting stops listening, so a closed shell never moves the bubble", async () => {
    const hook = await mount();
    hook.unmount();

    expect(socket.stopped.sort()).toEqual([".feed_unread_count", ".new_feed_update"]);
    expect(socket.connection_handler).toBeNull();
  });

  test("a push right after the viewer's own close does not undo it, the refetch settles it", async () => {
    service.getUnreadCount.mockResolvedValue(3);
    await mount();

    act(() => adjustFeedUnreadCount(-2));
    service.getUnreadCount.mockResolvedValue(1);
    // Sent by the server before it saw this close.
    push(".feed_unread_count", { unread_count: 3 });
    expect(getFeedUnreadCount()).toBe(1);

    await flush(700);
    expect(getFeedUnreadCount()).toBe(1);
  });
});

describe("countsForViewer", () => {
  test("follows the server's rule for what reaches the bubble", () => {
    expect(countsForViewer(makeFeedDto("a", { is_mentioned: true }), VIEWER_ID)).toBe(true);
    expect(countsForViewer(makeFeedReplyDto("b", "root", { thread: makeFeedDto("root", { actor: viewer_actor }) }), VIEWER_ID)).toBe(true);
    expect(countsForViewer(makeFeedReplyDto("c", "root", { thread: makeFeedDto("root") }), VIEWER_ID)).toBe(false);
    expect(countsForViewer(makeFeedDto("d", { is_mentioned: true, actor: viewer_actor }), VIEWER_ID)).toBe(false);
    expect(countsForViewer(makeFeedDto("e", { is_mentioned: true, is_unread: false }), VIEWER_ID)).toBe(false);
    expect(countsForViewer(makeFeedDto("f"), VIEWER_ID)).toBe(false);
  });
});
