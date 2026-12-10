"use client";

import { useSyncExternalStore } from "react";
import { feedService } from "@/services/feed.service";

/**
 * The one source of truth for the Update Feed (Inbox) unread count, the red
 * bubble on the top bar's inbox button and the phone tab bar.
 *
 * Before this store the bubble and the inbox modal each kept their own copy
 * of the count, so closing cards in the modal never reached the bubble until
 * a refresh. Now every surface reads and writes this module:
 *
 * - The inbox changes it optimistically on every close, "Mark all", undo.
 * - `useFeedUnreadSync` (mounted once by the top bar) keeps it live: the
 *   server's `feed_unread_count` push, new updates, reconnects, tab focus.
 * - Other tabs of the same browser get each change at once over a
 *   `BroadcastChannel`, other devices through the server push.
 */

const CHANNEL_NAME = "blueprint:feed-unread";

/** A server push that lands this soon after a local optimistic change may predate it, so a refetch settles the number instead. */
const LOCAL_CHANGE_GRACE_MS = 1500;

/** Default delay for a batched refetch, so a burst of reads costs one request. */
const REFRESH_DELAY_MS = 600;

type Listener = () => void;

let unread_count = 0;
let version = 0;
let last_local_change_at = 0;
let refresh_timeout: ReturnType<typeof setTimeout> | null = null;
let tab_channel: BroadcastChannel | null = null;

const listeners = new Set<Listener>();
const remote_listeners = new Set<Listener>();

function getTabChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!tab_channel) {
    tab_channel = new BroadcastChannel(CHANNEL_NAME);
    tab_channel.onmessage = (event: MessageEvent<{ unread_count?: unknown }>) => {
      const next = event.data?.unread_count;
      if (typeof next === "number") commit(next, { share: false, is_remote: true });
    };
  }
  return tab_channel;
}

function commit(next: number, { share, is_remote }: { share: boolean; is_remote: boolean }): void {
  const safe_next = Math.max(0, Math.round(next));
  if (!is_remote) last_local_change_at = Date.now();
  if (safe_next === unread_count) return;

  unread_count = safe_next;
  version += 1;
  listeners.forEach((listener) => listener());
  if (is_remote) remote_listeners.forEach((listener) => listener());
  if (share) getTabChannel()?.postMessage({ unread_count: safe_next });
}

export function getFeedUnreadCount(): number {
  return unread_count;
}

export function subscribeFeedUnreadCount(listener: Listener): () => void {
  getTabChannel();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Runs when the count changes outside this tab's own actions (a server push,
 * another tab), so the inbox can refetch what depends on it, such as the per
 * board badges.
 */
export function onFeedUnreadRemoteChange(listener: Listener): () => void {
  remote_listeners.add(listener);
  return () => remote_listeners.delete(listener);
}

/** Sets the count to a number the server just answered with (Mark all, Close All). */
export function setFeedUnreadCount(count: number): void {
  commit(count, { share: true, is_remote: false });
}

/** Optimistic change by `delta`: a close is `-n`, its undo `+n`. */
export function adjustFeedUnreadCount(delta: number): void {
  if (delta !== 0) commit(unread_count + delta, { share: true, is_remote: false });
}

/**
 * The server's `feed_unread_count` push. Applied as is, unless this tab
 * changed the count a moment ago: the push may describe the state before that
 * change, so a refetch settles it instead of letting the bubble flicker.
 */
export function applyServerFeedUnreadCount(count: number): void {
  if (Date.now() - last_local_change_at < LOCAL_CHANGE_GRACE_MS) {
    scheduleFeedUnreadRefresh();
    return;
  }
  commit(count, { share: true, is_remote: true });
}

/**
 * Refetches the count. A result is dropped when the count changed while the
 * request was in flight, since it may predate that change, and another
 * refetch is queued instead.
 */
export async function refreshFeedUnreadCount(): Promise<void> {
  const started_version = version;
  const started_at = Date.now();
  try {
    const count = await feedService.getUnreadCount();
    if (version !== started_version || last_local_change_at > started_at) {
      scheduleFeedUnreadRefresh();
      return;
    }
    commit(count, { share: true, is_remote: true });
  } catch {
    // The bubble keeps its last known value, the next refresh tries again.
  }
}

/** Batches refetches: many calls inside `delay_ms` cost one request. */
export function scheduleFeedUnreadRefresh(delay_ms: number = REFRESH_DELAY_MS): void {
  if (refresh_timeout) clearTimeout(refresh_timeout);
  refresh_timeout = setTimeout(() => {
    refresh_timeout = null;
    void refreshFeedUnreadCount();
  }, delay_ms);
}

/** Back to zero on sign out, so the next account never sees the previous one's bubble. */
export function resetFeedUnreadCount(): void {
  if (refresh_timeout) clearTimeout(refresh_timeout);
  refresh_timeout = null;
  commit(0, { share: false, is_remote: false });
  // A reset is not an action of the viewer, the first push of the next session must not wait for a grace period.
  last_local_change_at = 0;
}

/** The live unread count, re-rendering whenever any surface changes it. */
export function useFeedUnreadCount(): number {
  return useSyncExternalStore(subscribeFeedUnreadCount, getFeedUnreadCount, () => 0);
}
