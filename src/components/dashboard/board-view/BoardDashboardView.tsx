"use client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { BoardPersonOption } from "@/components/board/toolbar/types";
import type { DashboardBoardEmbed } from "@/components/workspace-nav/TableBoardView";
import NavItemIcon from "@/components/workspace-nav/NavItemIcon";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import { useToast } from "@/components/ui/toast/ToastProvider";
import { BoardLoadingSpinner, CenteredMessage } from "@/app/(admin)/boards/_components/BoardRouteStates";
import { CloseIcon, SearchIcon } from "@/icons/workspace-icons";
import { getApiErrorMessage } from "@/lib/api-error";
import { boardInvitationService } from "@/services/board-invitation.service";
import { dashboardScopeKey, dashboardService } from "@/services/dashboard.service";
import type { BoardType } from "@/types/workspace";
import type { DashboardBoardFilter, DashboardScope, DashboardSettings } from "@/types/dashboard";
import DashboardPeopleFilter from "../DashboardPeopleFilter";
import DashboardFilterPanel from "../filter/DashboardFilterPanel";
import { countAllBoardFilterPicks, normalizeBoardFilters, sameBoardFilters } from "../filter/dashboardFilter";
import AddWidgetMenu from "../widgets/AddWidgetMenu";
import { DashboardWidgetProvider, type DashboardWidgetContextValue } from "../widgets/DashboardWidgetContext";
import DashboardWidgets from "../widgets/DashboardWidgets";
import WidgetCenterModal from "../widgets/WidgetCenterModal";
import useDashboardWidgetData from "../widgets/useDashboardWidgetData";
import useDashboardWidgets from "../widgets/useDashboardWidgets";
import "../dashboard.scss";
import "../widgets/widgets.scss";
import "./board-dashboard-view.scss";

/** How long the "Type to filter" box waits after the last keystroke before filtering the widgets. */
const FILTER_DELAY_MS = 300;
const EMPTY_SETTINGS: DashboardSettings = { search_query: "", person_ids: [], board_filters: {} };

type DashboardMode = "view" | "edit";

/** Whether the viewer last left this tab in View or Edit mode, kept on this device only. */
const modeStorageKey = (scope: DashboardScope) => `dashboard_mode_${dashboardScopeKey(scope)}`;

const readMode = (scope: DashboardScope): DashboardMode | null => {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(modeStorageKey(scope));
    return stored === "view" || stored === "edit" ? stored : null;
  } catch {
    return null;
  }
};

const getInitials = (full_name: string): string =>
  full_name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const sameIds = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join(",") === [...b].sort().join(",");

const SaveFilterIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 3.5 A0.5 0.5 0 0 1 3.5 3 H10.6 L13 5.4 V12.5 A0.5 0.5 0 0 1 12.5 13 H3.5 A0.5 0.5 0 0 1 3 12.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M5.5 3 V6 H10 V3" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <rect x="5.5" y="8.6" width="5" height="4.4" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);

export type BoardDashboardViewProps = {
  board_id: number;
  view_id: number;
  board_label: string;
  board_type: BoardType;
  current_person_id: string | null;
  /** The board's own Main table, for the Table widget (rendered by the board page, embedded). */
  renderBoardTable: (embed: DashboardBoardEmbed) => React.ReactNode;
};

/**
 * A board's Dashboard tab, like monday.com's board dashboard view: widgets (chart, numbers,
 * battery, calendar, gantt, files gallery, table, text...) on a grid that read this board
 * only. The toolbar narrows every widget at once ("Type to filter", People and the Filter
 * panel with this board's columns) and can save that filter for everyone. Editors switch
 * between View and Edit; widgets move and resize only in Edit.
 */
const BoardDashboardView: React.FC<BoardDashboardViewProps> = ({ board_id, view_id, board_label, board_type, current_person_id, renderBoardTable }) => {
  const toast = useToast();
  const scope = useMemo<DashboardScope>(() => ({ kind: "board_view", board_id, view_id }), [board_id, view_id]);
  const widgets_state = useDashboardWidgets(scope);
  const widget_data = useDashboardWidgetData(scope, String(board_id), true);

  const [saved_settings, setSavedSettings] = useState<DashboardSettings>(EMPTY_SETTINGS);
  const [search_input, setSearchInput] = useState("");
  const [search_query, setSearchQuery] = useState("");
  const [person_ids, setPersonIds] = useState<string[]>([]);
  const [board_filters, setBoardFilters] = useState<Record<string, DashboardBoardFilter>>({});
  const [is_saving_filter, setIsSavingFilter] = useState(false);
  const [is_filter_panel_open, setIsFilterPanelOpen] = useState(false);
  const [filter_board_id, setFilterBoardId] = useState<number | null>(null);
  const [is_center_open, setIsCenterOpen] = useState(false);
  const [people, setPeople] = useState<BoardPersonOption[]>([]);
  const [match_count, setMatchCount] = useState<number | null>(null);
  const [stored_mode, setStoredMode] = useState<DashboardMode | null>(() => readMode(scope));

  const mode: DashboardMode = widgets_state.can_edit ? (stored_mode ?? "edit") : "view";
  const is_editing = mode === "edit";
  const can_save_filter = widgets_state.board_view_settings?.can_save_filter ?? false;

  const changeMode = (next: DashboardMode) => {
    setStoredMode(next);
    try {
      window.localStorage.setItem(modeStorageKey(scope), next);
    } catch {
      // Private browsing can refuse storage, the mode still applies for this visit.
    }
  };

  // The tab's saved filter arrives with its widgets: everyone opening it starts from there.
  const loaded_settings = widgets_state.board_view_settings?.settings ?? null;
  useEffect(() => {
    if (!loaded_settings) return;
    const saved_board_filters = normalizeBoardFilters(loaded_settings.board_filters);
    setSavedSettings({ ...loaded_settings, board_filters: saved_board_filters });
    setSearchInput(loaded_settings.search_query);
    setSearchQuery(loaded_settings.search_query);
    setPersonIds(loaded_settings.person_ids);
    setBoardFilters(saved_board_filters);
  }, [loaded_settings]);

  // The "Type to filter" text reaches the widgets once typing settles.
  useEffect(() => {
    const timeout = window.setTimeout(() => setSearchQuery(search_input), FILTER_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [search_input]);

  // The People filter offers everyone added to this board, the viewer first.
  useEffect(() => {
    let cancelled = false;
    boardInvitationService
      .listMembers(board_id)
      .catch(() => [])
      .then((members) => {
        if (cancelled) return;
        const options: BoardPersonOption[] = members.map((member, index) => ({
          id: String(member.id),
          name: member.full_name,
          initials: getInitials(member.full_name),
          avatar_seed: index,
          avatar_url: member.profile_photo_url ?? undefined,
          job_title: member.job_title?.trim() || undefined,
        }));
        setPeople(
          options.sort((a, b) => {
            if (a.id === current_person_id) return -1;
            if (b.id === current_person_id) return 1;
            return a.name.localeCompare(b.name);
          })
        );
      });
    return () => {
      cancelled = true;
    };
  }, [board_id, current_person_id]);

  const trimmed_search = search_query.trim();
  const board_filter_count = countAllBoardFilterPicks(board_filters);
  const is_filter_active = trimmed_search !== "" || person_ids.length > 0 || board_filter_count > 0;
  const is_filter_dirty =
    trimmed_search !== saved_settings.search_query ||
    !sameIds(person_ids, saved_settings.person_ids) ||
    !sameBoardFilters(board_filters, saved_settings.board_filters);

  const handleSaveFilter = async () => {
    setIsSavingFilter(true);
    try {
      const saved = await dashboardService.saveBoardViewSettings(board_id, view_id, {
        search_query: search_input.trim(),
        person_ids,
        board_filters: normalizeBoardFilters(board_filters),
      });
      setSavedSettings({ ...saved, board_filters: normalizeBoardFilters(saved.board_filters) });
      toast.success("Filter saved");
    } catch (error) {
      toast.error(getApiErrorMessage(error, "The filter could not be saved. Please try again."));
    } finally {
      setIsSavingFilter(false);
    }
  };

  const clearFilter = () => {
    setSearchInput("");
    setSearchQuery("");
    setPersonIds([]);
    setBoardFilters({});
  };

  const openFilterPanel = useCallback((target_board_id: number | null = null) => {
    setFilterBoardId(target_board_id);
    setIsFilterPanelOpen(true);
  }, []);

  const handleMatchCountChange = useCallback((_board_id: number, count: number | null) => setMatchCount(count), []);

  /** The Table widget's content: this board's Main table, under a slim row with its name. */
  const renderBoardsStack = () => {
    const header = (
      <div className="dashboard-board__head board-dashboard-view__table-head">
        <span className="dashboard-board__name">
          <NavItemIcon source={{ type: "leaf", view_key: null, board_type }} size={18} />
          <span>{board_label}</span>
        </span>
        {is_filter_active && match_count !== null && (
          <span className="dashboard-board__count" data-empty={match_count === 0 || undefined}>
            {match_count === 1 ? "1 item" : `${match_count} items`}
          </span>
        )}
      </div>
    );
    const embed: DashboardBoardEmbed = {
      search_query: trimmed_search,
      person_ids,
      board_filter: board_filters[String(board_id)] ?? null,
      header,
      onMatchCountChange: handleMatchCountChange,
    };

    return (
      <>
        {is_filter_active && match_count === 0 && (
          <div className="dashboard-no-results" role="status">
            <span>No items match this filter</span>
            <button type="button" onClick={clearFilter}>
              Clear filter
            </button>
          </div>
        )}
        <section className="dashboard-board">{renderBoardTable(embed)}</section>
      </>
    );
  };

  const widget_filter = useMemo(
    () => ({ search_query: trimmed_search, person_ids, board_filters, current_person_id }),
    [trimmed_search, person_ids, board_filters, current_person_id]
  );

  const widget_context: DashboardWidgetContextValue = {
    dashboard_id: view_id,
    source: "board_view",
    data: widget_data.data,
    has_data_error: widget_data.has_error,
    filter: widget_filter,
    openFilter: openFilterPanel,
    // The board itself is the only data source, there is nothing to connect.
    connected_count: 1,
    can_edit: widgets_state.can_edit,
    is_editing,
    openConnectBoards: () => {},
    refreshData: () => void widget_data.refresh(),
    renderBoardsStack,
  };

  const widget_count = widgets_state.widgets?.length ?? 0;

  const renderBody = () => {
    if (widgets_state.has_error) {
      return <CenteredMessage title="Something went wrong" detail="We couldn't load this dashboard. Please try again." />;
    }
    if (!widgets_state.widgets) return <BoardLoadingSpinner />;

    return (
      <DashboardWidgets
        widgets={widgets_state.widgets}
        last_added_id={widgets_state.last_added_id}
        onClearLastAdded={widgets_state.clearLastAdded}
        onAdd={(kind) => {
          if (!is_editing) changeMode("edit");
          void widgets_state.addWidget(kind);
        }}
        onRename={(widget_id, title) => void widgets_state.renameWidget(widget_id, title)}
        onUpdateSettings={widgets_state.updateSettings}
        onDuplicate={(widget_id) => void widgets_state.duplicateWidget(widget_id)}
        onDelete={(widget_id) => void widgets_state.deleteWidget(widget_id)}
        onLayoutCommit={widgets_state.saveLayout}
      />
    );
  };

  return (
    <div className="dashboard-page board-dashboard-view board-chrome-theme">
      <div className="board-dashboard-view__toolbar" role="toolbar" aria-label="Dashboard filters">
        {widgets_state.can_edit && is_editing && (
          <AddWidgetMenu
            widget_count={widget_count}
            max_widgets={widgets_state.max_widgets}
            onAdd={(kind) => void widgets_state.addWidget(kind)}
            onOpenCenter={() => setIsCenterOpen(true)}
          />
        )}

        <label className="dashboard-search">
          <SearchIcon size={15} />
          <input
            value={search_input}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Type to filter"
            aria-label="Filter items on every widget"
          />
          {search_input && (
            <button type="button" className="dashboard-search__clear" onClick={() => setSearchInput("")} aria-label="Clear text filter">
              <CloseIcon size={12} />
            </button>
          )}
        </label>

        <DashboardPeopleFilter people={people} current_person_id={current_person_id} selected_ids={person_ids} onChange={setPersonIds} />

        <DashboardFilterPanel
          data={widget_data.data}
          board_filters={board_filters}
          onChange={setBoardFilters}
          search_query={trimmed_search}
          person_ids={person_ids}
          current_person_id={current_person_id}
          is_open={is_filter_panel_open}
          onOpenChange={(is_open) => {
            setIsFilterPanelOpen(is_open);
            if (!is_open) setFilterBoardId(null);
          }}
          preferred_board_id={filter_board_id}
          can_save={can_save_filter}
          is_dirty={is_filter_dirty}
          is_saving={is_saving_filter}
          onSave={() => void handleSaveFilter()}
        />

        {can_save_filter && (
          <Tooltip placement="bottom" content="Save filter for everyone" className="flex">
            <button
              type="button"
              className="dashboard-icon-button"
              onClick={() => void handleSaveFilter()}
              disabled={!is_filter_dirty || is_saving_filter}
              aria-label="Save filter"
            >
              <SaveFilterIcon />
            </button>
          </Tooltip>
        )}

        {is_filter_active && (
          <button type="button" className="dashboard-text-button" onClick={clearFilter}>
            Clear filter
          </button>
        )}

        <span className="dashboard-toolbar__spacer" aria-hidden="true" />

        {widgets_state.can_edit && (
          <div className="dashboard-mode" role="radiogroup" aria-label="Dashboard mode">
            {(["view", "edit"] as DashboardMode[]).map((option) => (
              <button key={option} type="button" role="radio" aria-checked={mode === option} onClick={() => changeMode(option)}>
                {option === "view" ? "View" : "Edit"}
              </button>
            ))}
          </div>
        )}
      </div>

      <DashboardWidgetProvider value={widget_context}>
        <div className="dashboard-page__scroll board-dashboard-view__canvas shell-scrollbar" data-mode={mode}>
          {widget_data.data?.is_truncated && (
            <div className="dashboard-truncated" role="status">
              Widgets show the first {widget_data.data.max_items.toLocaleString()} items of this board.
            </div>
          )}
          {renderBody()}
        </div>
      </DashboardWidgetProvider>

      <WidgetCenterModal
        is_open={is_center_open}
        widget_count={widget_count}
        max_widgets={widgets_state.max_widgets}
        onClose={() => setIsCenterOpen(false)}
        onAdd={(kind) => void widgets_state.addWidget(kind)}
      />
    </div>
  );
};

export default BoardDashboardView;
