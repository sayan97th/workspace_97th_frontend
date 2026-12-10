import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// Two tabs of the same browser share the inbox bubble over a BroadcastChannel: clearing the
// inbox in one tab clears the bubble in the other at once, before any server push.

vi.mock("@/services/feed.service", () => ({ feedService: { getUnreadCount: vi.fn(() => new Promise(() => {})) } }));

import {
  adjustFeedUnreadCount,
  getFeedUnreadCount,
  onFeedUnreadRemoteChange,
  resetFeedUnreadCount,
  setFeedUnreadCount,
  subscribeFeedUnreadCount,
} from "@/hooks/feedUnreadStore";

const CHANNEL_NAME = "blueprint:feed-unread";

let other_tab: BroadcastChannel;
let received: unknown[];
let stop_store: () => void;

beforeEach(() => {
  resetFeedUnreadCount();
  // Subscribing opens this tab's channel.
  stop_store = subscribeFeedUnreadCount(() => {});
  received = [];
  other_tab = new BroadcastChannel(CHANNEL_NAME);
  other_tab.onmessage = (event) => received.push(event.data);
});

afterEach(() => {
  stop_store();
  other_tab.close();
});

describe.runIf(typeof BroadcastChannel !== "undefined")("inbox bubble across tabs", () => {
  test("a close in this tab reaches the other tabs", async () => {
    setFeedUnreadCount(4);
    adjustFeedUnreadCount(-1);

    await vi.waitFor(() => expect(received).toEqual([{ unread_count: 4 }, { unread_count: 3 }]));
  });

  test("a clear in another tab clears this bubble and tells the inbox", async () => {
    setFeedUnreadCount(4);
    const remote_listener = vi.fn();
    const stop = onFeedUnreadRemoteChange(remote_listener);

    other_tab.postMessage({ unread_count: 0 });

    await vi.waitFor(() => expect(getFeedUnreadCount()).toBe(0));
    expect(remote_listener).toHaveBeenCalledTimes(1);
    stop();
  });

  test("a count received from another tab is not echoed back", async () => {
    setFeedUnreadCount(2);
    await vi.waitFor(() => expect(received).toHaveLength(1));

    other_tab.postMessage({ unread_count: 5 });
    await vi.waitFor(() => expect(getFeedUnreadCount()).toBe(5));
    // Give a would-be echo time to arrive.
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(received).toEqual([{ unread_count: 2 }]);
  });

  test("messages that are not a count are ignored", async () => {
    setFeedUnreadCount(3);

    other_tab.postMessage({ unread_count: "lots" });
    other_tab.postMessage("hello");
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(getFeedUnreadCount()).toBe(3);
  });

  test("signing out resets only this tab, the other tabs keep their own session", async () => {
    setFeedUnreadCount(3);
    await vi.waitFor(() => expect(received).toHaveLength(1));

    resetFeedUnreadCount();
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(getFeedUnreadCount()).toBe(0);
    expect(received).toEqual([{ unread_count: 3 }]);
  });
});
