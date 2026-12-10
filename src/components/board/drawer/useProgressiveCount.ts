"use client";
import { useCallback, useEffect, useState } from "react";

/** How far below the visible area the next page starts rendering, so scrolling never meets a gap. */
const PRELOAD_MARGIN = "600px 0px";

type UseProgressiveCountOptions = {
  /** How many entries the list holds. */
  total: number;
  /** Entries rendered at first, and added each time the end comes near. */
  page_size: number;
  /** Selector of the scrolling element the list sits in, found from the sentinel. Omit for the window. */
  root_selector?: string;
  /** Starts over from the first page when it changes, e.g. another item opened in the drawer. */
  reset_key: string | null;
  /** At least this many stay rendered, e.g. to reach a deep linked update further down. */
  min_count?: number;
  /** False renders every entry at once. */
  is_enabled?: boolean;
};

type ProgressiveCount = {
  /** How many entries to render from the top of the list. */
  visible_count: number;
  /** Put on an empty element after the rendered entries: the next page renders once it nears the view. */
  attachSentinel: (node: HTMLElement | null) => void;
  has_more: boolean;
};

/**
 * Renders a long list (an item's updates and history, which can run into the hundreds,
 * each one rich text with images) a page at a time: the first page right away, the next
 * one as the viewer scrolls toward the end. Opening the drawer stays fast however long
 * the history is.
 */
export function useProgressiveCount({
  total,
  page_size,
  root_selector,
  reset_key,
  min_count = 0,
  is_enabled = true,
}: UseProgressiveCountOptions): ProgressiveCount {
  const [window_state, setWindowState] = useState({ reset_key, limit: page_size });
  let limit = window_state.limit;
  // Another list: start over from the first page (adjusting state while rendering, no extra pass).
  if (window_state.reset_key !== reset_key) {
    limit = page_size;
    setWindowState({ reset_key, limit: page_size });
  }

  // Without IntersectionObserver nothing would load the next page, so everything renders.
  const is_windowed = is_enabled && typeof IntersectionObserver !== "undefined";
  const effective_limit = Math.max(limit, min_count);
  const has_more = is_windowed && total > effective_limit;
  const visible_count = is_windowed ? Math.min(total, effective_limit) : total;

  const [sentinel, setSentinel] = useState<HTMLElement | null>(null);
  const attachSentinel = useCallback((node: HTMLElement | null) => setSentinel(node), []);

  // Watched again after each page (`effective_limit`), so a list still shorter than the view keeps filling.
  useEffect(() => {
    if (!sentinel || !has_more) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setWindowState((current) => ({ ...current, limit: Math.max(current.limit, effective_limit) + page_size }));
      },
      { root: root_selector ? sentinel.closest(root_selector) : null, rootMargin: PRELOAD_MARGIN }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [sentinel, has_more, effective_limit, page_size, root_selector]);

  return { visible_count, attachSentinel, has_more };
}
