"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { dashboardService } from "@/services/dashboard.service";
import { isWidgetDataNotModified, type DashboardScope, type DashboardWidgetData } from "@/types/dashboard";

/** Coming back to the tab refreshes the widgets, at most this often. */
const FOCUS_REFRESH_MS = 30_000;

type LoadOptions = {
  /** Background refreshes send the version held, so an unchanged board costs a tiny answer and no redraw. */
  is_background: boolean;
};

/**
 * The board data every widget of a dashboard reads, fetched once for all of them and again
 * when the connected boards change (`boards_key`) or the viewer comes back to the tab.
 *
 * Built for big boards (30,000+ items, megabytes of JSON):
 * - a background refresh sends the payload `version` it holds, and while nothing changed the
 *   API answers "not modified": the data object stays the same, so no widget recomputes;
 * - a newer request cancels the one still in flight, so an old payload never downloads,
 *   parses and redraws for nothing;
 * - "Refresh data" always reloads everything.
 *
 * `target_scope` must be memoized by the caller, a new object reloads the data.
 */
const useDashboardWidgetData = (target_scope: DashboardScope, boards_key: string, is_enabled: boolean) => {
  const [data, setData] = useState<DashboardWidgetData | null>(null);
  const [has_error, setHasError] = useState(false);
  const [is_refreshing, setIsRefreshing] = useState(false);
  const last_loaded_at = useRef(0);
  const request_id = useRef(0);
  const version_ref = useRef<string | null>(null);
  const abort_ref = useRef<AbortController | null>(null);

  const load = useCallback(
    async ({ is_background }: LoadOptions) => {
      const id = ++request_id.current;
      abort_ref.current?.abort();
      const controller = new AbortController();
      abort_ref.current = controller;
      setIsRefreshing(true);
      try {
        const known_version = is_background ? version_ref.current : null;
        const response = await dashboardService.getWidgetData(target_scope, known_version, controller.signal);
        if (id !== request_id.current) return;
        last_loaded_at.current = Date.now();
        setHasError(false);
        if (isWidgetDataNotModified(response)) return;
        version_ref.current = response.version ?? null;
        setData(response);
      } catch {
        if (id === request_id.current && !controller.signal.aborted) setHasError(true);
      } finally {
        if (id === request_id.current) {
          setIsRefreshing(false);
          abort_ref.current = null;
        }
      }
    },
    [target_scope]
  );

  // Another dashboard or other boards: the version held belongs to other data.
  useEffect(() => {
    version_ref.current = null;
  }, [target_scope, boards_key]);

  useEffect(() => {
    if (!is_enabled) return;
    void load({ is_background: false });
  }, [load, boards_key, is_enabled]);

  useEffect(() => {
    if (!is_enabled) return;
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last_loaded_at.current > FOCUS_REFRESH_MS) void load({ is_background: true });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load, is_enabled]);

  // Leaving the page drops a payload still downloading.
  useEffect(() => () => abort_ref.current?.abort(), []);

  const refresh = useCallback(() => load({ is_background: false }), [load]);

  return { data, has_error, is_refreshing, refresh };
};

export default useDashboardWidgetData;
