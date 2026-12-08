"use client";
import React, { useMemo, useState } from "react";
import { RotateCw, Settings } from "lucide-react";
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
  current_person_id?: string | null;
};

/**
 * The "Chart" board view, like monday.com's: the board's items charted on the device by the
 * dashboard widget engine, with "Type to filter", People and Filter (Quick and Advanced, e.g.
 * "Due is This week") narrowing items before anything is added up, and the Settings panel
 * on the right (X Axis, Y Axis with several columns side by side, Customize).
 */
const BoardChartView: React.FC<BoardChartViewProps> = ({ board_id, view_id, current_person_id = null }) => {
  const chart = useBoardChartView(board_id, view_id);
  const people = useBoardPeopleOptions(board_id, current_person_id);
  const [is_settings_open, setIsSettingsOpen] = useState(true);
  const [is_filter_open, setIsFilterOpen] = useState(false);

  const widget_filter = useMemo(() => ({ ...chart.filter, current_person_id }), [chart.filter, current_person_id]);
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
        </div>

        <div className="board-chart-view__body">
          <div className="board-chart-view__stage">
            {chart.data?.is_truncated && (
              <div className="dashboard-truncated" role="status">
                The chart shows the first {chart.data.max_items.toLocaleString()} items of this board.
              </div>
            )}
            <section className="board-chart-view__card" aria-label="Chart">
              <ChartWidget widget={widget} header_slot={null} is_expanded onUpdateSettings={chart.updateSettings} />
            </section>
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
                <ChartSettingsSections boards={chart.data.boards} settings={settings} onChange={chart.updateSettings} />
              </div>
            </aside>
          )}
        </div>
      </div>
    </DashboardWidgetProvider>
  );
};

export default BoardChartView;
