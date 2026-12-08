"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/ui/toast/ToastProvider";
import { getApiErrorMessage } from "@/lib/api-error";
import { boardChartService } from "@/services/board-chart.service";
import type { DashboardBoardFilter, DashboardSettings, DashboardWidgetData, DashboardWidgetSettings } from "@/types/dashboard";
import { normalizeBoardFilters, sameBoardFilters } from "@/components/dashboard/filter/dashboardFilter";
import { toChartSettings } from "./chartSettings";
import type { BoardChartConfig } from "./types";

/** How long settings changes wait before they are saved, so dragging through options saves once. */
const SAVE_DELAY_MS = 600;
/** How long the "Type to filter" box waits after the last keystroke. */
const FILTER_DELAY_MS = 300;

const EMPTY_FILTER: DashboardSettings = { search_query: "", person_ids: [], board_filters: {} };

const sameIds = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join(",") === [...b].sort().join(",");

/**
 * A Chart tab's state: the board data (charted on the device by the widget engine), the
 * chart settings (saved for everyone shortly after each change) and the filter (the saved
 * one everyone opens with, plus this viewer's unsaved changes).
 */
const useBoardChartView = (board_id: number, view_id: number) => {
  const toast = useToast();
  const [data, setData] = useState<DashboardWidgetData | null>(null);
  const [has_data_error, setHasDataError] = useState(false);
  const [config, setConfig] = useState<Partial<BoardChartConfig> | null>(null);
  const [has_config_error, setHasConfigError] = useState(false);
  const [can_edit, setCanEdit] = useState(false);
  const [settings, setSettings] = useState<DashboardWidgetSettings | null>(null);
  const [is_saving, setIsSaving] = useState(false);

  const [saved_filter, setSavedFilter] = useState<DashboardSettings>(EMPTY_FILTER);
  const [search_input, setSearchInput] = useState("");
  const [search_query, setSearchQuery] = useState("");
  const [person_ids, setPersonIds] = useState<string[]>([]);
  const [board_filters, setBoardFilters] = useState<Record<string, DashboardBoardFilter>>({});
  const [is_saving_filter, setIsSavingFilter] = useState(false);

  const save_timer = useRef<number | null>(null);
  const settings_ref = useRef<DashboardWidgetSettings | null>(null);

  const loadData = useCallback(async () => {
    try {
      setData(await boardChartService.getData(board_id, view_id));
      setHasDataError(false);
    } catch {
      setHasDataError(true);
    }
  }, [board_id, view_id]);

  useEffect(() => {
    let cancelled = false;
    void loadData();
    boardChartService
      .getChart(board_id, view_id)
      .then((response) => {
        if (cancelled) return;
        const filter = { ...response.filter, board_filters: normalizeBoardFilters(response.filter.board_filters) };
        setConfig(response.config ?? {});
        setCanEdit(response.can_edit);
        setSavedFilter(filter);
        setSearchInput(filter.search_query);
        setSearchQuery(filter.search_query);
        setPersonIds(filter.person_ids);
        setBoardFilters(filter.board_filters);
      })
      .catch(() => {
        if (!cancelled) setHasConfigError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [board_id, view_id, loadData]);

  // Old charts name columns by id: their settings are worked out once the board's columns are here.
  useEffect(() => {
    if (settings || !config || !data) return;
    setSettings(toChartSettings(config, data.boards[0] ?? null));
  }, [settings, config, data]);

  useEffect(() => {
    settings_ref.current = settings;
  }, [settings]);

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearchQuery(search_input), FILTER_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [search_input]);

  useEffect(
    () => () => {
      if (save_timer.current !== null) window.clearTimeout(save_timer.current);
    },
    []
  );

  const updateSettings = useCallback(
    (changes: DashboardWidgetSettings) => {
      setSettings((current) => ({ ...(current ?? {}), ...changes }));
      if (!can_edit) return;
      if (save_timer.current !== null) window.clearTimeout(save_timer.current);
      save_timer.current = window.setTimeout(() => {
        save_timer.current = null;
        const latest = settings_ref.current;
        if (!latest) return;
        setIsSaving(true);
        boardChartService
          .saveChart(board_id, view_id, { settings: latest })
          .catch((error) => toast.error(getApiErrorMessage(error, "The chart settings could not be saved.")))
          .finally(() => setIsSaving(false));
      }, SAVE_DELAY_MS);
    },
    [board_id, view_id, can_edit, toast]
  );

  const trimmed_search = search_query.trim();
  const is_filter_dirty =
    trimmed_search !== saved_filter.search_query || !sameIds(person_ids, saved_filter.person_ids) || !sameBoardFilters(board_filters, saved_filter.board_filters);

  const saveFilter = useCallback(async () => {
    if (!settings) return;
    setIsSavingFilter(true);
    try {
      const response = await boardChartService.saveChart(board_id, view_id, {
        settings,
        filter: { search_query: search_input.trim(), person_ids, board_filters: normalizeBoardFilters(board_filters) },
      });
      setSavedFilter({ ...response.filter, board_filters: normalizeBoardFilters(response.filter.board_filters) });
      toast.success("Filter saved");
    } catch (error) {
      toast.error(getApiErrorMessage(error, "The filter could not be saved. Please try again."));
    } finally {
      setIsSavingFilter(false);
    }
  }, [board_id, view_id, settings, search_input, person_ids, board_filters, toast]);

  const clearFilter = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setPersonIds([]);
    setBoardFilters({});
  }, []);

  const filter = useMemo(() => ({ search_query: trimmed_search, person_ids, board_filters }), [trimmed_search, person_ids, board_filters]);

  return {
    data,
    has_data_error,
    has_config_error,
    can_edit,
    settings,
    updateSettings,
    is_saving,
    refreshData: loadData,
    filter,
    search_input,
    setSearchInput,
    setPersonIds,
    setBoardFilters,
    is_filter_dirty,
    is_saving_filter,
    saveFilter,
    clearFilter,
  };
};

export default useBoardChartView;
