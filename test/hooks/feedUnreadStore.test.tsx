import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";

const { getUnreadCount } = vi.hoisted(() => ({ getUnreadCount: vi.fn<() => Promise<number>>() }));
vi.mock("@/services/feed.service", () => ({ feedService: { getUnreadCount } }));

import {
  adjustFeedUnreadCount,
  applyServerFeedUnreadCount,
  getFeedUnreadCount,
  onFeedUnreadRemoteChange,
  refreshFeedUnreadCount,
  resetFeedUnreadCount,
  setFeedUnreadCount,
  useFeedUnreadCount,
} from "@/hooks/feedUnreadStore";
import { countsForViewer } from "@/hooks/useFeedUnreadSync";
import { countThreadUnreadForViewer } from "@/hooks/feedThreads";
import CountBubble from "@/components/common/CountBubble";
import { mapFeedUpdateDto, type FeedUpdateDto } from "@/types/feed";

const VIEWER_ID = 1;

const dto = (id: string, overrides: Partial<FeedUpdateDto> = {}): FeedUpdateDto => ({
  id,
  thread_id: id,
  actor: { id: 2, name: "Anna Patterson", avatar_url: null },
  body: `Body of ${id}`,
  created_at: "2026-12-09T10:00:00Z",
  board: { id: 4, name: "Launch", parent_name: null },
  item: { id: 9, name: "Kickoff deck" },
  link: `/boards/4/pulses/9?comment=${id}`,
  view_count: 0,
  is_reply: false,
  is_unread: true,
  is_mentioned: false,
  is_bookmarked: false,
  mentioned_user_ids: [],
  mentions: [],
  pinned: false,
  is_following_item: false,
  is_following_board: false,
  activity: [],
  activity_total: 0,
  like_count: 0,
  liked_by_me: false,
  likers: [],
  reactions: [],
  ...overrides,
});

/** jsdom has no `AnimationEvent`, so React listens for the prefixed name there. */
const finishAnimation = (element: Element) =>
  act(() => {
    fireEvent(element, new Event(typeof AnimationEvent === "undefined" ? "webkitAnimationEnd" : "animationend", { bubbles: true }));
  });

/** Mirrors the top bar: one bubble fed by the shared store. */
function TopBarBubble() {
  return <CountBubble count={useFeedUnreadCount()} />;
}

beforeEach(() => {
  vi.useFakeTimers();
  getUnreadCount.mockReset();
  resetFeedUnreadCount();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("feed unread store", () => {
  test("every reader sees a close made anywhere, so the bubble clears without a refresh", () => {
    const { container } = render(<TopBarBubble />);
    act(() => setFeedUnreadCount(4));
    expect(container.textContent).toBe("4");

    act(() => adjustFeedUnreadCount(-1));
    expect(container.textContent).toBe("3");

    act(() => setFeedUnreadCount(0));
    const bubble = container.querySelector(".count-bubble");
    expect(bubble?.className).toContain("count-bubble--leave");
    // Leaving keeps the last number instead of flashing a 0.
    expect(bubble?.textContent).toBe("3");

    finishAnimation(bubble!);
    expect(container.querySelector(".count-bubble")).toBeNull();
  });

  test("the count never goes below zero", () => {
    setFeedUnreadCount(1);
    adjustFeedUnreadCount(-5);
    expect(getFeedUnreadCount()).toBe(0);
  });

  test("a server push right after a local close refetches instead of flickering back", async () => {
    setFeedUnreadCount(3);
    adjustFeedUnreadCount(-1);
    getUnreadCount.mockResolvedValue(2);

    applyServerFeedUnreadCount(3);
    expect(getFeedUnreadCount()).toBe(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(getUnreadCount).toHaveBeenCalledTimes(1);
    expect(getFeedUnreadCount()).toBe(2);
  });

  test("a server push applies once the tab has been quiet, and tells the inbox", () => {
    const remote_listener = vi.fn();
    const stop = onFeedUnreadRemoteChange(remote_listener);
    setFeedUnreadCount(3);
    vi.advanceTimersByTime(2000);

    applyServerFeedUnreadCount(0);

    expect(getFeedUnreadCount()).toBe(0);
    expect(remote_listener).toHaveBeenCalledTimes(1);
    stop();
  });

  test("a refetch that raced a local change is dropped", async () => {
    setFeedUnreadCount(4);
    vi.advanceTimersByTime(2000);
    let resolve_count: (count: number) => void = () => {};
    getUnreadCount.mockReturnValueOnce(new Promise((resolve) => (resolve_count = resolve))).mockResolvedValue(3);

    const refresh = refreshFeedUnreadCount();
    adjustFeedUnreadCount(-1);
    resolve_count(4);
    await refresh;

    expect(getFeedUnreadCount()).toBe(3);
  });
});

describe("what moves the bubble", () => {
  test("a live update counts only when it mentions the viewer or replies to their update", () => {
    expect(countsForViewer(dto("ic-1", { is_mentioned: true }), VIEWER_ID)).toBe(true);
    expect(countsForViewer(dto("ic-2", { is_reply: true, thread: dto("ic-1", { actor: { id: VIEWER_ID, name: "Me", avatar_url: null } }) }), VIEWER_ID)).toBe(
      true
    );
    // Any other workspace update is unread on All account updates, but never in the bubble.
    expect(countsForViewer(dto("ic-3"), VIEWER_ID)).toBe(false);
    expect(countsForViewer(dto("ic-4", { is_mentioned: true, actor: { id: VIEWER_ID, name: "Me", avatar_url: null } }), VIEWER_ID)).toBe(false);
    expect(countsForViewer(dto("ic-5", { is_mentioned: true, is_unread: false }), VIEWER_ID)).toBe(false);
  });

  test("closing a card drops the bubble only by the entries that concern the viewer", () => {
    const card = mapFeedUpdateDto(
      dto("ic-1", {
        actor: { id: VIEWER_ID, name: "Me", avatar_url: null },
        is_unread: false,
        replies: [
          dto("ic-2", { thread_id: "ic-1", is_reply: true }),
          dto("ic-3", { thread_id: "ic-1", is_reply: true, is_unread: false }),
          dto("ic-4", { thread_id: "ic-1", is_reply: true, actor: { id: VIEWER_ID, name: "Me", avatar_url: null } }),
        ],
      })
    );
    expect(countThreadUnreadForViewer(card, VIEWER_ID)).toBe(1);

    const account_card = mapFeedUpdateDto(dto("ic-9", { replies: [dto("ic-10", { thread_id: "ic-9", is_reply: true })] }));
    expect(countThreadUnreadForViewer(account_card, VIEWER_ID)).toBe(0);
  });
});

describe("CountBubble", () => {
  test("pops in on the first update, bumps on more, settles on a read and caps at 99+", () => {
    const { container, rerender } = render(<CountBubble count={0} />);
    expect(container.firstChild).toBeNull();

    rerender(<CountBubble count={2} />);
    expect(container.querySelector(".count-bubble")?.className).toContain("count-bubble--enter");

    rerender(<CountBubble count={5} />);
    expect(container.querySelector(".count-bubble")?.className).toContain("count-bubble--up");

    rerender(<CountBubble count={4} />);
    expect(container.querySelector(".count-bubble")?.className).toContain("count-bubble--down");

    rerender(<CountBubble count={250} />);
    expect(container.textContent).toBe("99+");
    expect(container.querySelector(".count-bubble")?.getAttribute("aria-hidden")).toBe("true");
  });
});
