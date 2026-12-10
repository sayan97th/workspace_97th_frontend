"use client";

import { useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { getToken } from "@/lib/api-client";
import { listenOnPrivateChannel, subscribeToConnectionState } from "@/lib/echo";
import type { FeedUpdateDto } from "@/types/feed";
import {
  adjustFeedUnreadCount,
  applyServerFeedUnreadCount,
  refreshFeedUnreadCount,
  resetFeedUnreadCount,
  scheduleFeedUnreadRefresh,
} from "./feedUnreadStore";

/** While the websocket is down the bubble is refetched this often, like the notifications fallback. */
const OFFLINE_POLL_MS = 30_000;

/**
 * Whether a live update moves the viewer's count. Matches the server's rule:
 * unread, not their own, and it `@mentions` them or replies to their update.
 */
export function countsForViewer(dto: FeedUpdateDto, viewer_id: number): boolean {
  if (!dto.is_unread || dto.actor.id === viewer_id) return false;
  return dto.is_mentioned || dto.thread?.actor.id === viewer_id;
}

/**
 * Keeps the inbox bubble in step with the server without a refresh, the
 * monday.com behavior. Mount it once (the top bar does), every other surface
 * only reads `useFeedUnreadCount`.
 *
 * - `feed_unread_count` on `feed.{user_id}`: the server's number after any
 *   read, unread, hide, delete or restore, from this tab or any other device.
 * - `new_feed_update`: a new update for the viewer bumps the bubble at once,
 *   a refetch then confirms it (hidden boards, for example, never count).
 * - Reconnect, tab focus and `online` refetch, since pushes sent while the
 *   socket was down are lost. While it is down a slow poll stands in.
 */
export function useFeedUnreadSync(): void {
  const { user } = useAuth();
  const user_id = user?.id;

  useEffect(() => {
    if (!user_id) {
      resetFeedUnreadCount();
      return;
    }
    void refreshFeedUnreadCount();
  }, [user_id]);

  useEffect(() => {
    const token = getToken();
    if (!user_id || !token) return;

    const channel_name = `feed.${user_id}`;
    const stop_count = listenOnPrivateChannel<{ unread_count: number }>(token, channel_name, ".feed_unread_count", (payload) => {
      if (typeof payload?.unread_count === "number") applyServerFeedUnreadCount(payload.unread_count);
    });
    const stop_updates = listenOnPrivateChannel<FeedUpdateDto>(token, channel_name, ".new_feed_update", (payload) => {
      if (!countsForViewer(payload, user_id)) return;
      adjustFeedUnreadCount(1);
      scheduleFeedUnreadRefresh(1500);
    });

    return () => {
      stop_count();
      stop_updates();
    };
  }, [user_id]);

  useEffect(() => {
    const token = getToken();
    if (!user_id || !token) return;

    let poll_interval: ReturnType<typeof setInterval> | null = null;
    let was_connected = true;

    const stopPolling = () => {
      if (poll_interval) clearInterval(poll_interval);
      poll_interval = null;
    };

    const stop_state = subscribeToConnectionState(token, (state) => {
      const is_connected = state === "connected";
      if (is_connected) {
        stopPolling();
        if (!was_connected) scheduleFeedUnreadRefresh(0);
      } else if (!poll_interval && state !== "connecting" && state !== "initialized") {
        poll_interval = setInterval(() => void refreshFeedUnreadCount(), OFFLINE_POLL_MS);
      }
      was_connected = is_connected;
    });

    const catchUp = () => {
      if (document.visibilityState === "visible") scheduleFeedUnreadRefresh(200);
    };
    document.addEventListener("visibilitychange", catchUp);
    window.addEventListener("focus", catchUp);
    window.addEventListener("online", catchUp);

    return () => {
      stop_state();
      stopPolling();
      document.removeEventListener("visibilitychange", catchUp);
      window.removeEventListener("focus", catchUp);
      window.removeEventListener("online", catchUp);
    };
  }, [user_id]);
}
