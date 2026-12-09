"use client";
import React, { useMemo, useRef, useState } from "react";
import { FileImage, FileSpreadsheet, FileType2, MoreHorizontal, PanelBottom, Printer, RotateCw, Settings } from "lucide-react";
import ActionMenu from "@/components/ui/dropdown/ActionMenu";
import { useToast } from "@/components/ui/toast/ToastProvider";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import { BoardLoadingSpinner, CenteredMessage } from "@/app/(admin)/boards/_components/BoardRouteStates";
import { CloseIcon, SearchIcon } from "@/icons/workspace-icons";
import type { DashboardWidget } from "@/types/dashboard";
import DashboardPeopleFilter from "@/components/dashboard/DashboardPeopleFilter";
import DashboardFilterPanel from "@/components/dashboard/filter/DashboardFilterPanel";
import { countAllBoardFilterPicks } from "@/components/dashboard/filter/dashboardFilter";
import useBoardPeopleOptions from "@/components/dashboard/board-view/useBoardPeopleOptions";
import ChartSettingsSections from "@/components/dashboard/widgets/ChartSettingsSections";
import { DashboardWidgetProvider, type DashboardWidgetContextValue } from "@/components/dashboard/widgets/DashboardWidgetContext";
import ChartWidget from "@/components/dashboard/widgets/kinds/ChartWidget";
import { buildChart, buildFunnel } from "@/components/dashboard/widgets/widgetData";
import ChartDataTable from "./ChartDataTable";
import { chartTable, exportChartCsv, exportChartPng, exportChartSvg, funnelTable, printChart, type ChartLegendEntry, type ChartTable } from "./chartExport";
import useBoardChartView from "./useBoardChartView";
import "@/components/dashboard/dashboard.scss";
import "@/components/dashboard/widgets/widgets.scss";
import "./board-chart-view.scss";

const SaveFilterIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 3.5 A0.5 0.5 0 0 1 3.5 3 H10.6 L13 5.4 V12.5 A0.5 0.5 0 0 1 12.5 13 H3.5 A0.5 0.5 0 0 1 3 12.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M5.5 3 V6 H10 V3" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <rect x="5.5" y="8.6" width="5" height="4.4" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);

export type BoardChartViewProps = {
  board_id: number;
  view_id: number;
  /** The tab's name, used as the title of exported files. */
  view_name?: string;
  current_person_id?: string | null;
};

/**
 * The "Chart" board view, like monday.com's: the board's items charted on the device by the
 * dashboard widget engine, with "Type to filter", People and Filter (Quick and Advanced, e.g.
 * "Due is This week") narrowing items before anything is added up, and the Settings panel
 * on the right (Chart type, X Axis, Y Axis, More settings, Customization, Choose groups).
 * The split button shows the numbers behind the chart under it, "..." exports or prints it.
 */
const BoardChartView: React.FC<BoardChartViewProps> = ({ board_id, view_id, view_name = "Chart", current_person_id = null }) => {
  const chart = useBoardChartView(board_id, view_id);
  const people = useBoardPeopleOptions(board_id, current_person_id);
  const toast = useToast();
  const [is_settings_open, setIsSettingsOpen] = useState(true);
  const [is_filter_open, setIsFilterOpen] = useState(false);
  const [is_split, setIsSplit] = useState(false);
  const [is_menu_open, setIsMenuOpen] = useState(false);
  const menu_button_ref = useRef<HTMLButtonElement | null>(null);
  const card_ref = useRef<HTMLElement | null>(null);

  const widget_filter = useMemo(() => ({ ...chart.filter, current_person_id }), [chart.filter, current_person_id]);
  const is_funnel = chart.settings?.chart_type === "funnel";

  // The same numbers the chart draws, for the split table and the exports.
  const summary = useMemo<{ table: ChartTable; row_colors: string[]; legend: ChartLegendEntry[] } | null>(() => {
    if (!chart.data || !chart.settings) return null;
    if (is_funnel) {
      const funnel = buildFunnel(chart.data, chart.settings, widget_filter);
      return { table: funnelTable(funnel), row_colors: funnel.stages.map((stage) => stage.color), legend: [] };
    }
    const result = buildChart(chart.data, chart.settings, widget_filter);
    const is_pie = chart.settings.chart_type === "pie" || chart.settings.chart_type === "donut";
    const legend = is_pie
      ? result.categories.map((category) => ({ label: category.label, color: category.color }))
      : result.series.length > 1
        ? result.series.map((entry) => ({ label: entry.name, color: entry.color }))
        : [];
    const row_colors = result.series.length > 1 ? [] : result.categories.map((category) => category.color);
    return { table: chartTable(result), row_colors, legend };
  }, [chart.data, chart.settings, widget_filter, is_funnel]);

  const chartCanvas = () => card_ref.current?.querySelector<HTMLElement>("[data-chart-canvas]") ?? null;

  const runExport = async (kind: "png" | "svg" | "csv" | "print") => {
    if (!summary) return;
    if (kind === "csv") {
      exportChartCsv(summary.table, view_name);
      return;
    }
    const canvas = chartCanvas();
    try {
      const is_done = !canvas
        ? false
        : kind === "png"
          ? await exportChartPng(canvas, view_name, summary.legend)
          : kind === "svg"
            ? exportChartSvg(canvas, view_name, summary.legend)
            : printChart(canvas, view_name, summary.legend);
      if (!is_done) toast.error("There is no chart to export yet.");
    } catch {
      toast.error("The chart could not be exported. Please try again.");
    }
  };
  const filter_count = countAllBoardFilterPicks(chart.filter.board_filters);
  const is_filter_active = chart.filter.search_query !== "" || chart.filter.person_ids.length > 0 || filter_count > 0;

  if (chart.has_config_error) {
    return <CenteredMessage title="Something went wrong" detail="We couldn't load this chart. Please try again." />;
  }
  if (!chart.settings && !chart.has_data_error) return <BoardLoadingSpinner />;

  const settings = chart.settings ?? {};
  const widget: DashboardWidget = {
    id: view_id,
    kind: "chart",
    title: "Chart",
    layout: { x: 0, y: 0, w: 12, h: 8 },
    settings,
    created_at: null,
    updated_at: null,
  };

  const context: DashboardWidgetContextValue = {
    dashboard_id: view_id,
    source: "board_view",
    data: chart.data,
    has_data_error: chart.has_data_error,
    filter: widget_filter,
    openFilter: () => setIsFilterOpen(true),
    connected_count: 1,
    can_edit: chart.can_edit,
    is_editing: false,
    openConnectBoards: () => {},
    refreshData: () => void chart.refreshData(),
    renderBoardsStack: () => null,
  };

  return (
    <DashboardWidgetProvider value={context}>
      <div className="board-chart-view board-chrome-theme">
        <div className="board-chart-view__toolbar" role="toolbar" aria-label="Chart filters">
          <label className="dashboard-search">
            <SearchIcon size={15} />
            <input value={chart.search_input} onChange={(event) => chart.setSearchInput(event.target.value)} placeholder="Type to filter" aria-label="Filter items on the chart" />
            {chart.search_input && (
              <button type="button" className="dashboard-search__clear" onClick={() => chart.setSearchInput("")} aria-label="Clear text filter">
                <CloseIcon size={12} />
              </button>
            )}
          </label>

          {chart.can_edit && (
            <Tooltip placement="bottom" content="Save filter for everyone" className="flex">
              <button
                type="button"
                className="dashboard-icon-button"
                onClick={() => void chart.saveFilter()}
                disabled={!chart.is_filter_dirty || chart.is_saving_filter}
                aria-label="Save filter"
              >
                <SaveFilterIcon />
              </button>
            </Tooltip>
          )}

          <span className="board-chart-view__divider" aria-hidden="true" />

          <DashboardPeopleFilter people={people} current_person_id={current_person_id} selected_ids={chart.filter.person_ids} onChange={chart.setPersonIds} />

          <DashboardFilterPanel
            data={chart.data}
            board_filters={chart.filter.board_filters}
            onChange={chart.setBoardFilters}
            search_query={chart.filter.search_query}
            person_ids={chart.filter.person_ids}
            current_person_id={current_person_id}
            is_open={is_filter_open}
            onOpenChange={setIsFilterOpen}
            can_save={chart.can_edit}
            is_dirty={chart.is_filter_dirty}
            is_saving={chart.is_saving_filter}
            onSave={() => void chart.saveFilter()}
            help_text="Only items that match are charted. Save the filter to keep it for everyone."
            trigger_hint="Filter the chart"
          />

          {is_filter_active && (
            <button type="button" className="dashboard-text-button" onClick={chart.clearFilter}>
              Clear filter
            </button>
          )}

          <span className="dashboard-toolbar__spacer" aria-hidden="true" />

          {chart.is_saving && <span className="board-chart-view__status">Saving...</span>}

          <Tooltip placement="bottom" content="Refresh data" className="flex">
            <button type="button" className="dashboard-icon-button" onClick={() => void chart.refreshData()} aria-label="Refresh data">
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

          {chart.can_edit && (
            <Tooltip placement="bottom" content="Settings" className="flex">
              <button
                type="button"
                className="dashboard-icon-button board-chart-view__settings-toggle"
                aria-pressed={is_settings_open}
                onClick={() => setIsSettingsOpen((current) => !current)}
                aria-label="Chart settings"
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

        <div className="board-chart-view__body">
          <div className="board-chart-view__stage">
            {chart.data?.is_truncated && (
              <div className="dashboard-truncated" role="status">
                The chart shows the first {chart.data.max_items.toLocaleString()} items of this board.
              </div>
            )}
            <section ref={card_ref} className="board-chart-view__card" aria-label="Chart">
              <ChartWidget widget={widget} header_slot={null} is_expanded onUpdateSettings={chart.updateSettings} />
            </section>
            {is_split && summary && (
              <section className="board-chart-view__table" aria-label="Chart data">
                {summary.table.rows.length > 0 ? <ChartDataTable table={summary.table} row_colors={summary.row_colors} /> : <p className="board-chart-view__table-empty">No data to show.</p>}
              </section>
            )}
          </div>

          {chart.can_edit && is_settings_open && chart.data && (
            <aside className="widget-settings board-chart-view__settings" aria-label="Chart settings">
              <header className="widget-settings__head">
                <h2>
                  <Settings size={18} />
                  Settings
                </h2>
                <button type="button" className="widget-icon-button" onClick={() => setIsSettingsOpen(false)} aria-label="Close settings">
                  <CloseIcon size={14} />
                </button>
              </header>
              <div className="widget-settings__body shell-scrollbar">
                <ChartSettingsSections boards={chart.data.boards} data={chart.data} settings={settings} onChange={chart.updateSettings} />
              </div>
            </aside>
          )}
        </div>
      </div>
    </DashboardWidgetProvider>
  );
};

export default BoardChartView;
