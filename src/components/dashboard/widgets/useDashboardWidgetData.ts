"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { dashboardService } from "@/services/dashboard.service";
import type { DashboardScope, DashboardWidgetData } from "@/types/dashboard";

/** Coming back to the tab refreshes the widgets, at most this often. */
const FOCUS_REFRESH_MS = 30_000;

/**
 * The board data every widget of a dashboard reads, fetched once for all of them and again
 * when the connected boards change (`boards_key`) or the viewer comes back to the tab.
 */
/** `target_scope` must be memoized by the caller, a new object reloads the data. */
const useDashboardWidgetData = (target_scope: DashboardScope, boards_key: string, is_enabled: boolean) => {

  const [data, setData] = useState<DashboardWidgetData | null>(null);
  const [has_error, setHasError] = useState(false);
  const [is_refreshing, setIsRefreshing] = useState(false);
  const last_loaded_at = useRef(0);
  const request_id = useRef(0);

  const load = useCallback(async () => {
    const id = ++request_id.current;
    setIsRefreshing(true);
    try {
      const response = await dashboardService.getWidgetData(target_scope);
      if (id !== request_id.current) return;
      setData(response);
      setHasError(false);
      last_loaded_at.current = Date.now();
    } catch {
      if (id === request_id.current) setHasError(true);
    } finally {
      if (id === request_id.current) setIsRefreshing(false);
    }
  }, [target_scope]);

  useEffect(() => {
    if (!is_enabled) return;
    void load();
  }, [load, boards_key, is_enabled]);

  useEffect(() => {
    if (!is_enabled) return;
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last_loaded_at.current > FOCUS_REFRESH_MS) void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load, is_enabled]);

  return { data, has_error, is_refreshing, refresh: load };
};

export default useDashboardWidgetData;
