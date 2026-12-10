"use client";
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileImage, FileSpreadsheet, FileType2, MoreHorizontal, PanelBottom, Printer, RotateCw, Settings, X } from "lucide-react";
import ActionMenu from "@/components/ui/dropdown/ActionMenu";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import { useToast } from "@/components/ui/toast/ToastProvider";
import { CloseIcon, SearchIcon } from "@/icons/workspace-icons";
import type { BoardPersonOption } from "@/components/board/toolbar/types";
import type { DashboardBoardFilter, DashboardWidget, DashboardWidgetSettings } from "@/types/dashboard";
import DashboardPeopleFilter from "@/components/dashboard/DashboardPeopleFilter";
import DashboardFilterPanel from "@/components/dashboard/filter/DashboardFilterPanel";
import { countAllBoardFilterPicks } from "@/components/dashboard/filter/dashboardFilter";
import ChartSettingsSections from "@/components/dashboard/widgets/ChartSettingsSections";
import { DashboardWidgetProvider, useDashboardWidgetContext } from "@/components/dashboard/widgets/DashboardWidgetContext";
import ChartWidget from "@/components/dashboard/widgets/kinds/ChartWidget";
import {
  buildChart,
  buildFunnel,
  chartSegmentItems,
  chartShape,
  isSubitemAxis,
  widgetBoards,
  type ChartResult,
  type ChartSelection,
  type FunnelResult,
  type WidgetItem,
} from "@/components/dashboard/widgets/widgetData";
import { BOARD_SCROLL_ROOT_ATTRIBUTE } from "@/components/board/table/scrollRoot";
import { buildBoardScopes, buildColumnScopes } from "./chartItemsTable";
import { chartTable, exportChartCsv, exportChartPng, exportChartSvg, funnelTable, printChart, type ChartLegendEntry, type ChartTable } from "./chartExport";
import "./board-chart-view.scss";
import { DRAWER_PORTAL_HOST_ATTRIBUTE } from "@/components/board/drawer/SlideOverPanel";

/** How long the "Type to filter" box waits after the last keystroke. */
const FILTER_DELAY_MS = 300;

const countLabel = (count: number, is_subitems: boolean) =>
  `${count.toLocaleString()} ${is_subitems ? (count === 1 ? "subitem" : "subitems") : count === 1 ? "item" : "items"}`;

const initialsOf = (full_name: string) =>
  full_name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export type ChartFullScreenProps = {
  widget: DashboardWidget;
  /** Opens with the Widget settings panel docked on the right ("Settings" in the widget menu). */
  is_settings_open_initially: boolean;
  /** A segment clicked on the dashboard card: the screen opens with its items under the chart. */
  initial_selection?: ChartSelection | null;
  onUpdateSettings: (changes: DashboardWidgetSettings) => void;
  onClose: () => void;
};

/**
 * A Chart widget in full screen, like monday's: the widget name and close on top, a toolbar
 * ("Type to filter", People, Filter, the split table, Widget settings and "..." with exports),
 * the chart, and the Widget settings panel docked on the right.
 *
 * "Type to filter" and People start from the view's filter and only narrow this screen. The
 * Filter panel edits the widget's own filter, which editors keep for everyone on change.
 *
 * Like monday's, a click on a bar, slice, point or funnel stage picks that segment: the rest
 * of the chart fades and the board table under it shows only that segment's items. A second
 * click, the chip's X or Escape shows every item again.
 */
const ChartFullScreen: React.FC<ChartFullScreenProps> = ({ widget, is_settings_open_initially, initial_selection = null, onUpdateSettings, onClose }) => {
  const context = useDashboardWidgetContext();
  const { data, filter, can_edit } = context;
  const toast = useToast();

  const [is_settings_open, setIsSettingsOpen] = useState(is_settings_open_initially && can_edit);
  const [is_split, setIsSplit] = useState(initial_selection !== null);
  const [selection, setSelection] = useState<ChartSelection | null>(initial_selection);
  const [is_menu_open, setIsMenuOpen] = useState(false);
  const [is_filter_open, setIsFilterOpen] = useState(false);
  const [search_input, setSearchInput] = useState(filter.search_query);
  const [search_query, setSearchQuery] = useState(filter.search_query);
  const [person_ids, setPersonIds] = useState<string[]>(filter.person_ids);
  const [own_filters, setOwnFilters] = useState<Record<string, DashboardBoardFilter>>(widget.settings.board_filters ?? {});
  const menu_button_ref = useRef<HTMLButtonElement | null>(null);
  const card_ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearchQuery(search_input), FILTER_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [search_input]);

  const has_selection = selection !== null;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      // Escape lets go of the picked segment first, then closes.
      if (has_selection) setSelection(null);
      else onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, has_selection]);

  // The widget as this screen draws it: its own filter follows the panel right away, even for viewers.
  const shown_widget = useMemo<DashboardWidget>(() => ({ ...widget, settings: { ...widget.settings, board_filters: own_filters } }), [widget, own_filters]);
  const settings = shown_widget.settings;
  const is_funnel = settings.chart_type === "funnel";

  const screen_filter = useMemo(
    () => ({ ...filter, search_query: search_query.trim(), person_ids }),
    [filter, search_query, person_ids]
  );

  const people = useMemo<BoardPersonOption[]>(
    () =>
      (data?.people ?? [])
        .map((person, index) => ({
          id: person.id,
          name: person.full_name,
          initials: initialsOf(person.full_name),
          avatar_seed: index,
          avatar_url: person.profile_photo_url ?? undefined,
        }))
        .sort((a, b) => (a.id === filter.current_person_id ? -1 : b.id === filter.current_person_id ? 1 : a.name.localeCompare(b.name))),
    [data, filter.current_person_id]
  );

  const boards = useMemo(() => (data ? widgetBoards(data, settings) : []), [data, settings]);

  // Added up after the keystroke renders, like the chart itself: the results are memoized per
  // filter, so this and the chart above share one computation.
  const summary_filter = useDeferredValue(screen_filter);

  // The same numbers the chart draws, for the board table under it and the exports.
  const summary = useMemo<{ table: ChartTable; legend: ChartLegendEntry[]; chart: ChartResult | null; funnel: FunnelResult | null } | null>(() => {
    if (!data) return null;
    if (is_funnel) {
      const funnel = buildFunnel(data, settings, summary_filter);
      return { table: funnelTable(funnel), legend: [], chart: null, funnel };
    }
    const result = buildChart(data, settings, summary_filter);
    const is_pie = chartShape(settings.chart_type).family === "pie";
    const legend = is_pie
      ? result.categories.map((category) => ({ label: category.label, color: category.color }))
      : result.series.length > 1
        ? result.series.map((entry) => ({ label: entry.name, color: entry.color }))
        : [];
    return { table: chartTable(result), legend, chart: result, funnel: null };
  }, [data, settings, summary_filter, is_funnel]);

  // A picked segment that a filter or a settings change took off the chart lets go by itself.
  const active_selection = useMemo(() => {
    if (!selection || !summary) return null;
    if (summary.funnel) return summary.funnel.stages.some((stage) => stage.key === selection.category_key) ? selection : null;
    const chart = summary.chart!;
    const has_category = chart.categories.some((category) => category.key === selection.category_key);
    const has_series = selection.series_key === null || chart.series.some((entry) => entry.key === selection.series_key);
    return has_category && has_series ? selection : null;
  }, [selection, summary]);

  const selectSegment = (next: ChartSelection | null) => {
    setSelection(next);
    if (next) setIsSplit(true);
  };

  // Whether this screen's own filters ("Type to filter", People, the widget's filter, its
  // groups) leave out items the page filter keeps: the board table then follows the chart.
  const is_screen_narrowed =
    search_query.trim() !== filter.search_query.trim() ||
    person_ids.join(",") !== filter.person_ids.join(",") ||
    countAllBoardFilterPicks(own_filters) > 0 ||
    (settings.group_ids?.length ?? 0) > 0;

  /** The board tables under the chart: the picked segment's items, the chart's items, or the whole board. */
  const items_view = useMemo(() => {
    if (!summary || !data) return null;
    const item_boards = widgetBoards(data, settings);
    const is_subitems = !is_funnel && isSubitemAxis(settings.x_axis);
    let items: WidgetItem[] | null = null;
    if (active_selection) {
      items = summary.funnel ? (summary.funnel.stage_items[active_selection.category_key] ?? []) : chartSegmentItems(summary.chart!, active_selection);
    } else if (is_screen_narrowed) {
      items = summary.funnel ? summary.funnel.items : summary.chart!.items;
    }
    if (items === null) return { scopes: buildColumnScopes(item_boards, settings.table_columns), count: null, is_subitems };
    return { scopes: buildBoardScopes(items, item_boards, settings.table_columns), count: items.length, is_subitems };
  }, [summary, data, settings, is_funnel, active_selection, is_screen_narrowed]);

  const changeOwnFilters = (next: Record<string, DashboardBoardFilter>) => {
    setOwnFilters(next);
    if (can_edit) onUpdateSettings({ board_filters: next });
  };

  const own_filter_count = countAllBoardFilterPicks(own_filters);
  const is_filter_active = search_input.trim() !== "" || person_ids.length > 0 || own_filter_count > 0;

  const clearFilter = () => {
    setSearchInput("");
    setSearchQuery("");
    setPersonIds([]);
    changeOwnFilters({});
  };

  const runExport = async (kind: "png" | "svg" | "csv" | "print") => {
    if (!summary) return;
    const name = widget.title || "Chart";
    if (kind === "csv") {
      exportChartCsv(summary.table, name);
      return;
    }
    const canvas = card_ref.current?.querySelector<HTMLElement>("[data-chart-canvas]") ?? null;
    try {
      const is_done = !canvas
        ? false
        : kind === "png"
          ? await exportChartPng(canvas, name, summary.legend)
          : kind === "svg"
            ? exportChartSvg(canvas, name, summary.legend)
            : printChart(canvas, name, summary.legend);
      if (!is_done) toast.error("There is no chart to export yet.");
    } catch {
      toast.error("The chart could not be exported. Please try again.");
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="widget-expanded-overlay chart-full-screen-overlay board-chrome-theme" role="dialog" {...{ [DRAWER_PORTAL_HOST_ATTRIBUTE]: "" }} aria-modal="true" aria-label={widget.title}>
      <div className="widget-expanded-backdrop" onClick={onClose} />
      <div className="chart-full-screen">
        <header className="chart-full-screen__head">
          <h2>{widget.title}</h2>
          <button type="button" className="chart-full-screen__close" onClick={onClose} aria-label="Close full screen">
            <X size={20} />
          </button>
        </header>

        <div className="board-chart-view__toolbar" role="toolbar" aria-label="Chart filters">
          <label className="dashboard-search">
            <SearchIcon size={15} />
            <input value={search_input} onChange={(event) => setSearchInput(event.target.value)} placeholder="Type to filter" aria-label="Filter items on the chart" />
            {search_input && (
              <button type="button" className="dashboard-search__clear" onClick={() => setSearchInput("")} aria-label="Clear text filter">
                <CloseIcon size={12} />
              </button>
            )}
          </label>

          <span className="board-chart-view__divider" aria-hidden="true" />

          <DashboardPeopleFilter people={people} current_person_id={filter.current_person_id} selected_ids={person_ids} onChange={setPersonIds} />

          <DashboardFilterPanel
            data={data ? { ...data, boards } : null}
            board_filters={own_filters}
            onChange={changeOwnFilters}
            search_query={search_query.trim()}
            person_ids={person_ids}
            current_person_id={filter.current_person_id}
            is_open={is_filter_open}
            onOpenChange={setIsFilterOpen}
            can_save={false}
            is_dirty={false}
            is_saving={false}
            onSave={() => {}}
            help_text={can_edit ? "Only this widget follows these filters. They are kept for everyone." : "Only this widget follows these filters, on this screen."}
            trigger_hint="Filter the chart"
          />

          {is_filter_active && (
            <button type="button" className="dashboard-text-button" onClick={clearFilter}>
              Clear filter
            </button>
          )}

          <span className="dashboard-toolbar__spacer" aria-hidden="true" />

          <Tooltip placement="bottom" content="Refresh data" className="flex">
            <button type="button" className="dashboard-icon-button" onClick={context.refreshData} aria-label="Refresh data">
              <RotateCw size={15} />
            </button>
          </Tooltip>

          <span className="board-chart-view__divider" aria-hidden="true" />

          <Tooltip placement="bottom" content={is_split ? "Hide table" : "Show table"} className="flex">
            <button
              type="button"
              className="dashboard-icon-button board-chart-view__settings-toggle"
              aria-pressed={is_split}
              onClick={() => setIsSplit((current) => !current)}
              aria-label="Split view with table"
            >
              <PanelBottom size={16} />
            </button>
          </Tooltip>

          {can_edit && (
            <Tooltip placement="bottom" content="Widget settings" className="flex">
              <button
                type="button"
                className="dashboard-icon-button board-chart-view__settings-toggle"
                aria-pressed={is_settings_open}
                onClick={() => setIsSettingsOpen((current) => !current)}
                aria-label="Widget settings"
              >
                <Settings size={16} />
              </button>
            </Tooltip>
          )}

          <Tooltip placement="bottom" content="More" className="flex">
            <button
              ref={menu_button_ref}
              type="button"
              className="dashboard-icon-button board-chart-view__settings-toggle"
              aria-pressed={is_menu_open}
              aria-haspopup="menu"
              onClick={() => setIsMenuOpen((current) => !current)}
              aria-label="More chart actions"
            >
              <MoreHorizontal size={16} />
            </button>
          </Tooltip>
          <ActionMenu
            anchor_el={menu_button_ref.current}
            is_open={is_menu_open}
            onClose={() => setIsMenuOpen(false)}
            aria_label="Chart actions"
            align="end"
            width={220}
            sections={[
              {
                key: "export",
                items: [
                  { key: "png", label: "Export to PNG", icon: <FileImage size={16} />, onClick: () => void runExport("png"), disabled: !summary },
                  { key: "svg", label: "Export to SVG", icon: <FileType2 size={16} />, onClick: () => void runExport("svg"), disabled: !summary },
                  { key: "csv", label: "Export to CSV", icon: <FileSpreadsheet size={16} />, onClick: () => void runExport("csv"), disabled: !summary },
                ],
              },
              { key: "print", items: [{ key: "print", label: "Print", icon: <Printer size={16} />, onClick: () => void runExport("print"), disabled: !summary }] },
            ]}
          />
        </div>

        <DashboardWidgetProvider value={{ ...context, filter: screen_filter }}>
          <div className="board-chart-view__body">
            <div className="board-chart-view__stage">
              <section ref={card_ref} className="board-chart-view__card" aria-label="Chart">
                <ChartWidget
                  widget={shown_widget}
                  header_slot={null}
                  is_expanded
                  onUpdateSettings={onUpdateSettings}
                  chart_selection={active_selection}
                  onChartSelect={selectSegment}
                />
              </section>
              {is_split && items_view && (
                <section className="board-chart-view__table" aria-label="Chart items">
                  <header className="chart-items-bar">
                    {active_selection ? (
                      <span className="chart-items-bar__chip" style={{ "--chip-color": active_selection.color } as React.CSSProperties}>
                        <span className="chart-items-bar__dot" aria-hidden="true" />
                        <span className="chart-items-bar__label" title={active_selection.label}>
                          {active_selection.label}
                        </span>
                        <span className="chart-items-bar__count">{countLabel(items_view.count ?? 0, items_view.is_subitems)}</span>
                        <button type="button" className="chart-items-bar__clear" onClick={() => setSelection(null)} aria-label="Show all items">
                          <CloseIcon size={10} />
                        </button>
                      </span>
                    ) : (
                      <span className="chart-items-bar__title">
                        {items_view.count === null ? "All items" : "Chart items"}
                        {items_view.count !== null && <span className="chart-items-bar__count">{countLabel(items_view.count, items_view.is_subitems)}</span>}
                      </span>
                    )}
                    {!active_selection && <span className="chart-items-bar__hint">Click the chart to filter</span>}
                  </header>
                  <div className="chart-items-bar__boards shell-scrollbar" {...{ [BOARD_SCROLL_ROOT_ATTRIBUTE]: "" }}>
                    {items_view.count === 0 ? (
                      <p className="board-chart-view__table-empty">No items to show.</p>
                    ) : (
                      context.renderBoardsStack(settings.board_ids ?? [], items_view.scopes)
                    )}
                  </div>
                </section>
              )}
            </div>

            {can_edit && is_settings_open && data && (
              <aside className="widget-settings board-chart-view__settings" aria-label="Widget settings">
                <header className="widget-settings__head">
                  <h2>
                    <Settings size={18} />
                    Widget settings
                  </h2>
                  <button type="button" className="widget-icon-button" onClick={() => setIsSettingsOpen(false)} aria-label="Close settings">
                    <CloseIcon size={14} />
                  </button>
                </header>
                <div className="widget-settings__body shell-scrollbar">
                  <ChartSettingsSections boards={boards} data={data} settings={settings} onChange={onUpdateSettings} />
                </div>
              </aside>
            )}
          </div>
        </DashboardWidgetProvider>
      </div>
    </div>,
    document.body
  );
};

export default ChartFullScreen;
