"use client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { BoardPersonOption } from "@/components/board/toolbar/types";
import type { DashboardBoardScope } from "@/components/workspace-nav/TableBoardView";
import { createDashboardItemPanelCoordinator } from "./itemPanelCoordinator";
import type { WorkspaceViewProps } from "@/components/workspace-nav/TableBoardView";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import { useToast } from "@/components/ui/toast/ToastProvider";
import { BoardLoadingSpinner, CenteredMessage } from "@/app/(admin)/boards/_components/BoardRouteStates";
import { useAuth } from "@/context/AuthContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { CloseIcon, InviteIcon, LockIcon, SearchIcon, StarIcon } from "@/icons/workspace-icons";
import { getApiErrorMessage } from "@/lib/api-error";
import { buildPageTitle } from "@/lib/page-title";
import { boardInvitationService } from "@/services/board-invitation.service";
import { dashboardService } from "@/services/dashboard.service";
import { personalService } from "@/services/personal.service";
import { workspaceService } from "@/services/workspace.service";
import type { DashboardBoardFilter, DashboardConnectedBoard, DashboardMember, DashboardScope, DashboardSettings } from "@/types/dashboard";
import type { WorkspaceMember } from "@/types/workspace";
import ConnectBoardsModal from "./ConnectBoardsModal";
import DashboardStackBoard, { type DashboardEmbedBase } from "./DashboardStackBoard";
import { createBoardMountQueue } from "./boardMountQueue";
import DashboardPeopleFilter from "./DashboardPeopleFilter";
import DashboardFilterPanel from "./filter/DashboardFilterPanel";
import { countAllBoardFilterPicks, normalizeBoardFilters, sameBoardFilters } from "./filter/dashboardFilter";
import DashboardShareModal from "./permissions/DashboardShareModal";
import AddWidgetMenu from "./widgets/AddWidgetMenu";
import { DashboardWidgetProvider, type DashboardWidgetContextValue } from "./widgets/DashboardWidgetContext";
import DashboardWidgets from "./widgets/DashboardWidgets";
import WidgetCenterModal from "./widgets/WidgetCenterModal";
import { DATA_WIDGET_KINDS } from "./widgets/widgetCatalog";
import useDashboardWidgetData from "./widgets/useDashboardWidgetData";
import useDashboardWidgets from "./widgets/useDashboardWidgets";
import "./dashboard.scss";
import "./widgets/widgets.scss";

/** How long the "Type to filter" box waits after the last keystroke before filtering the boards. */
const FILTER_DELAY_MS = 300;
const DEFAULT_MAX_BOARDS = 50;
const EMPTY_SETTINGS: DashboardSettings = { search_query: "", person_ids: [], board_filters: {} };

/** Which boards the viewer folded on this dashboard, kept on this device only. */
const collapsedStorageKey = (dashboard_id: number) => `dashboard_collapsed_boards_${dashboard_id}`;

/** Whether the viewer last left this dashboard in View or Edit mode, kept on this device only. */
const modeStorageKey = (dashboard_id: number) => `dashboard_mode_${dashboard_id}`;

type DashboardMode = "view" | "edit";

const readMode = (dashboard_id: number): DashboardMode | null => {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(modeStorageKey(dashboard_id));
    return stored === "view" || stored === "edit" ? stored : null;
  } catch {
    return null;
  }
};

const readCollapsedIds = (dashboard_id: number): number[] => {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(collapsedStorageKey(dashboard_id)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === "number") : [];
  } catch {
    return [];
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

/** monday.com's "N connected boards" glyph: a panel split into a narrow and a wide column. */
const ConnectedBoardsIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2" y="3" width="12" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
    <path d="M6 3 V13" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);

const SaveFilterIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3 3.5 A0.5 0.5 0 0 1 3.5 3 H10.6 L13 5.4 V12.5 A0.5 0.5 0 0 1 12.5 13 H3.5 A0.5 0.5 0 0 1 3 12.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M5.5 3 V6 H10 V3" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <rect x="5.5" y="8.6" width="5" height="4.4" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);

/**
 * A dashboard (`view_key: "dashboard"`), like monday.com: widgets (chart, numbers, battery,
 * calendar, gantt, files gallery, table, text...) on a grid, all reading the boards connected
 * to it. The text box and the People filter apply to every widget at once, and can be saved as
 * the dashboard's filter for everyone who opens it. The Table widget stacks each board's Main
 * table, which keeps working as on its own page under that board's own permissions.
 * Editors switch between View and Edit; widgets move and resize only in Edit.
 */
const DashboardPageView: React.FC<WorkspaceViewProps> = ({ node }) => {
  const { user } = useAuth();
  const toast = useToast();
  const dashboard_id = node.id;
  useDocumentTitle(buildPageTitle(node.label));

  const [connected, setConnected] = useState<DashboardConnectedBoard[] | null>(null);
  const [has_error, setHasError] = useState(false);
  const [can_edit_boards, setCanEditBoards] = useState(false);
  const [max_boards, setMaxBoards] = useState(DEFAULT_MAX_BOARDS);
  const [saved_settings, setSavedSettings] = useState<DashboardSettings>(EMPTY_SETTINGS);
  const [search_input, setSearchInput] = useState("");
  const [search_query, setSearchQuery] = useState("");
  const [person_ids, setPersonIds] = useState<string[]>([]);
  const [is_saving_filter, setIsSavingFilter] = useState(false);
  const [is_connect_open, setIsConnectOpen] = useState(false);
  const [match_counts, setMatchCounts] = useState<Record<number, number | null>>({});
  const [collapsed_ids, setCollapsedIds] = useState<number[]>(() => readCollapsedIds(dashboard_id));
  // One item panel open at a time across the connected boards, without rendering them all on open.
  const [item_panel] = useState(createDashboardItemPanelCoordinator);
  // Boards that must load out of sight (an active filter needs every count) load a few at a time.
  const [mount_queue] = useState(() => createBoardMountQueue());
  const [is_favorite, setIsFavorite] = useState(node.is_favorite);
  const [people, setPeople] = useState<BoardPersonOption[]>([]);
  const [board_filters, setBoardFilters] = useState<Record<string, DashboardBoardFilter>>({});
  const [is_filter_panel_open, setIsFilterPanelOpen] = useState(false);
  const [filter_board_id, setFilterBoardId] = useState<number | null>(null);
  const [members, setMembers] = useState<DashboardMember[]>([]);
  const [workspace_members, setWorkspaceMembers] = useState<WorkspaceMember[]>([]);
  const [is_invite_open, setIsInviteOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const search_params = useSearchParams();
  const wants_connect_dialog = search_params.get("connect") === "1";
  const widget_scope = useMemo<DashboardScope>(() => ({ kind: "dashboard", dashboard_id }), [dashboard_id]);
  const widgets_state = useDashboardWidgets(widget_scope);
  const [stored_mode, setStoredMode] = useState<DashboardMode | null>(() => readMode(dashboard_id));
  const [is_center_open, setIsCenterOpen] = useState(false);
  const mode: DashboardMode = widgets_state.can_edit ? (stored_mode ?? "edit") : "view";
  const is_editing = mode === "edit";

  const changeMode = (next: DashboardMode) => {
    setStoredMode(next);
    try {
      window.localStorage.setItem(modeStorageKey(dashboard_id), next);
    } catch {
      // Private browsing can refuse storage, the mode still applies for this visit.
    }
  };

  useEffect(() => {
    let cancelled = false;
    setConnected(null);
    setHasError(false);
    dashboardService
      .getBoards(dashboard_id)
      .then((response) => {
        if (cancelled) return;
        setConnected(response.data);
        setCanEditBoards(response.can_edit);
        setMaxBoards(response.max_boards);
        const saved_board_filters = normalizeBoardFilters(response.settings.board_filters);
        setSavedSettings({ ...response.settings, board_filters: saved_board_filters });
        setSearchInput(response.settings.search_query);
        setSearchQuery(response.settings.search_query);
        setPersonIds(response.settings.person_ids);
        setBoardFilters(saved_board_filters);
      })
      .catch(() => {
        if (!cancelled) setHasError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [dashboard_id]);

  // `?connect=1` (a dashboard that was just created) opens "Connect boards" once it has loaded,
  // then the flag leaves the URL so a refresh does not open it again.
  useEffect(() => {
    if (!wants_connect_dialog || connected === null) return;
    if (can_edit_boards && connected.length === 0) setIsConnectOpen(true);
    router.replace(pathname);
  }, [wants_connect_dialog, connected, can_edit_boards, router, pathname]);

  // The people added to the dashboard, for the "Invite / N" button.
  useEffect(() => {
    let cancelled = false;
    dashboardService
      .getMembers(dashboard_id)
      .then((response) => {
        if (!cancelled) setMembers(response.data);
      })
      .catch(() => {});
    // Same request the boards make (deactivated people included), so they share one answer.
    workspaceService
      .getWorkspaceMembers(node.workspace.slug, { include_deactivated: true })
      .then((data) => {
        if (!cancelled) setWorkspaceMembers(data.filter((member) => !member.is_deactivated));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dashboard_id, node.workspace.slug]);

  // The "Type to filter" text reaches the boards once typing settles, each board searches its server.
  useEffect(() => {
    const timeout = window.setTimeout(() => setSearchQuery(search_input), FILTER_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [search_input]);

  const accessible_board_ids = useMemo(
    () => (connected ?? []).filter((entry) => entry.board).map((entry) => entry.id),
    [connected]
  );
  const accessible_key = accessible_board_ids.join(",");
  const connected_key = (connected ?? []).map((entry) => entry.id).join(",");
  // The board data downloads only once something reads it (on a 30,000 item dashboard it is
  // megabytes): a data widget on the dashboard, the Filter panel, or a widget's settings
  // (`requestData`). A dashboard of Table widgets never pays for it.
  const [is_data_requested, setIsDataRequested] = useState(false);
  const has_data_widget = (widgets_state.widgets ?? []).some((widget) => DATA_WIDGET_KINDS.has(widget.kind));
  const is_data_wanted = has_data_widget || is_filter_panel_open || is_data_requested;
  const requestData = useCallback(() => setIsDataRequested(true), []);
  const widget_data = useDashboardWidgetData(widget_scope, connected_key, connected !== null && is_data_wanted);

  // The People filter offers everyone added to at least one connected board, the viewer first.
  useEffect(() => {
    if (!accessible_key) {
      setPeople([]);
      return;
    }
    let cancelled = false;
    Promise.all(accessible_key.split(",").map((id) => boardInvitationService.listMembers(Number(id)).catch(() => [])))
      .then((lists) => {
        if (cancelled) return;
        const by_id = new Map<string, BoardPersonOption>();
        lists.flat().forEach((member) => {
          const id = String(member.id);
          if (by_id.has(id)) return;
          by_id.set(id, {
            id,
            name: member.full_name,
            initials: getInitials(member.full_name),
            avatar_seed: by_id.size,
            avatar_url: member.profile_photo_url ?? undefined,
            job_title: member.job_title?.trim() || undefined,
          });
        });
        const current_id = user ? String(user.id) : null;
        setPeople(
          Array.from(by_id.values()).sort((a, b) => {
            if (a.id === current_id) return -1;
            if (b.id === current_id) return 1;
            return a.name.localeCompare(b.name);
          })
        );
      });
    return () => {
      cancelled = true;
    };
  }, [accessible_key, user]);

  const handleMatchCountChange = useCallback(
    (board_id: number, count: number | null) => {
      // Counted: this board's first load is done, the next queued board may start.
      if (count !== null) mount_queue.release(board_id);
      setMatchCounts((current) => (current[board_id] === count ? current : { ...current, [board_id]: count }));
    },
    [mount_queue]
  );

  const toggleCollapsed = useCallback((board_id: number) => {
    setCollapsedIds((current) => {
      const next = current.includes(board_id) ? current.filter((id) => id !== board_id) : [...current, board_id];
      try {
        window.localStorage.setItem(collapsedStorageKey(dashboard_id), JSON.stringify(next));
      } catch {
        // Private browsing can refuse storage, folding still works for this visit.
      }
      return next;
    });
  }, [dashboard_id]);

  const handleSaveBoards = async (board_ids: number[]) => {
    const data = await dashboardService.syncBoards(dashboard_id, board_ids);
    setConnected(data);
    setMatchCounts({});
    toast.success(board_ids.length === 1 ? "1 board connected" : `${board_ids.length} boards connected`);
  };

  const handleToggleFavorite = async () => {
    const next_value = !is_favorite;
    setIsFavorite(next_value);
    try {
      await personalService.setFavorite(dashboard_id, next_value);
    } catch {
      setIsFavorite(!next_value);
    }
  };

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
      const saved = await dashboardService.saveSettings(dashboard_id, {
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

  const clearFilter = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    setPersonIds([]);
    setBoardFilters({});
  }, []);

  const openFilterPanel = useCallback((board_id: number | null = null) => {
    setFilterBoardId(board_id);
    setIsFilterPanelOpen(true);
  }, []);

  // Every expanded board answered and none of them has a match: one clear message for the page.
  const expanded_accessible_ids = accessible_board_ids.filter((id) => !collapsed_ids.includes(id));
  const has_no_results =
    is_filter_active &&
    expanded_accessible_ids.length > 0 &&
    expanded_accessible_ids.every((id) => match_counts[id] === 0);

  const embed_base = useMemo<DashboardEmbedBase>(
    () => ({
      search_query: trimmed_search,
      person_ids,
      onMatchCountChange: handleMatchCountChange,
      item_panel,
    }),
    [trimmed_search, person_ids, handleMatchCountChange, item_panel]
  );

  const connected_count = connected?.length ?? 0;
  const connect_label = connected_count === 1 ? "1 connected board" : `${connected_count} connected boards`;

  /** The Table widget's content: each connected board's Main table, stacked (`board_ids` narrows it). */
  const renderBoardsStack = useCallback(
    (board_ids: number[], scopes: Record<number, DashboardBoardScope> | null = null) => {
      if (!connected) return <BoardLoadingSpinner />;
      const entries = board_ids.length > 0 ? connected.filter((entry) => board_ids.includes(entry.id)) : connected;
      const listed = entries.length > 0 ? entries : connected;
      // A chart's items only live on some boards: the others leave the stack.
      const shown = scopes ? listed.filter((entry) => scopes[entry.id]) : listed;

      return (
        <>
          {has_no_results && !scopes && (
            <div className="dashboard-no-results" role="status">
              <span>No items match this filter</span>
              <button type="button" onClick={clearFilter}>
                Clear filter
              </button>
            </div>
          )}
          {shown.map((entry) => {
            const is_collapsed = collapsed_ids.includes(entry.id);
            const scope = scopes?.[entry.id] ?? null;
            // An active filter needs every board's match count ("No items match this filter"),
            // so every board loads then, a few at a time through `mount_queue`.
            return (
              <DashboardStackBoard
                key={entry.id}
                entry={entry}
                is_collapsed={is_collapsed}
                match_count={is_filter_active && !is_collapsed ? (match_counts[entry.id] ?? null) : null}
                embed_base={embed_base}
                board_filter={board_filters[String(entry.id)] ?? null}
                scope={scope}
                is_forced={is_filter_active || scope !== null}
                mount_queue={mount_queue}
                onToggleCollapsed={toggleCollapsed}
              />
            );
          })}
        </>
      );
    },
    [connected, has_no_results, clearFilter, collapsed_ids, is_filter_active, match_counts, embed_base, board_filters, mount_queue, toggleCollapsed]
  );

  const current_person_id = user ? String(user.id) : null;
  const widget_filter = useMemo(
    () => ({ search_query: trimmed_search, person_ids, board_filters, current_person_id }),
    [trimmed_search, person_ids, board_filters, current_person_id]
  );

  const openConnectBoards = useCallback(() => setIsConnectOpen(true), []);
  const refreshWidgetData = widget_data.refresh;
  const refreshData = useCallback(() => void refreshWidgetData(), [refreshWidgetData]);

  // Memoized: every widget reads this context, a new object on each render re-rendered them all
  // (and every board inside the Table widget) on each keystroke of the filter box.
  const widget_context = useMemo<DashboardWidgetContextValue>(
    () => ({
      dashboard_id,
      source: "dashboard",
      data: widget_data.data,
      has_data_error: widget_data.has_error,
      filter: widget_filter,
      openFilter: openFilterPanel,
      connected_count,
      can_edit: widgets_state.can_edit,
      is_editing,
      openConnectBoards,
      refreshData,
      requestData,
      renderBoardsStack,
    }),
    [
      dashboard_id,
      widget_data.data,
      widget_data.has_error,
      widget_filter,
      openFilterPanel,
      connected_count,
      widgets_state.can_edit,
      is_editing,
      openConnectBoards,
      refreshData,
      requestData,
      renderBoardsStack,
    ]
  );

  const renderBody = () => {
    if (has_error || widgets_state.has_error) {
      return <CenteredMessage title="Something went wrong" detail="We couldn't load this dashboard. Please try again." />;
    }
    if (!connected || !widgets_state.widgets) return <BoardLoadingSpinner />;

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

  const widget_count = widgets_state.widgets?.length ?? 0;

  return (
    <div className="dashboard-page board-chrome-theme">
      <div className="dashboard-page__chrome">
        <header className="dashboard-header">
          <div className="dashboard-header__title">
            {node.board_type === "private" && (
              <span className="dashboard-header__lock" title="Private dashboard">
                <LockIcon size={20} />
              </span>
            )}
            <h1 title={node.label}>{node.label}</h1>
            <button
              type="button"
              className="dashboard-header__star"
              aria-pressed={is_favorite}
              aria-label={is_favorite ? "Remove from favorites" : "Add to favorites"}
              onClick={() => void handleToggleFavorite()}
            >
              <StarIcon size={18} filled={is_favorite} />
            </button>
          </div>
          {widgets_state.can_edit && (
            <div className="dashboard-mode" role="radiogroup" aria-label="Dashboard mode">
              {(["view", "edit"] as DashboardMode[]).map((option) => (
                <button key={option} type="button" role="radio" aria-checked={mode === option} onClick={() => changeMode(option)}>
                  {option === "view" ? "View" : "Edit"}
                </button>
              ))}
            </div>
          )}
          <div className="dashboard-header__actions">
            <button type="button" className="dashboard-outline-button" onClick={() => setIsInviteOpen(true)}>
              <InviteIcon size={16} />
              {members.length > 0 ? `Invite / ${members.length}` : "Invite"}
            </button>
          </div>
        </header>

        <div className="dashboard-toolbar" role="toolbar" aria-label="Dashboard filters">
          {widgets_state.can_edit && is_editing && (
            <AddWidgetMenu
              widget_count={widget_count}
              max_widgets={widgets_state.max_widgets}
              onAdd={(kind) => void widgets_state.addWidget(kind)}
              onOpenCenter={() => setIsCenterOpen(true)}
            />
          )}
          <Tooltip placement="bottom" content={can_edit_boards ? "Choose data source" : "Only dashboard owners can change the data source"} className="flex">
            <button
              type="button"
              className="dashboard-outline-button"
              onClick={() => setIsConnectOpen(true)}
              disabled={!can_edit_boards || connected === null}
            >
              <ConnectedBoardsIcon />
              {connect_label}
            </button>
          </Tooltip>

          <span className="dashboard-toolbar__divider" aria-hidden="true" />

          <label className="dashboard-search">
            <SearchIcon size={15} />
            <input
              value={search_input}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Type to filter"
              aria-label="Filter items on every board"
            />
            {search_input && (
              <button type="button" className="dashboard-search__clear" onClick={() => setSearchInput("")} aria-label="Clear text filter">
                <CloseIcon size={12} />
              </button>
            )}
          </label>
          {node.can_edit && (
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

          <span className="dashboard-toolbar__divider" aria-hidden="true" />

          <DashboardPeopleFilter
            people={people}
            current_person_id={user ? String(user.id) : null}
            selected_ids={person_ids}
            onChange={setPersonIds}
          />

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
            can_save={node.can_edit}
            is_dirty={is_filter_dirty}
            is_saving={is_saving_filter}
            onSave={() => void handleSaveFilter()}
          />

          {is_filter_active && (
            <button type="button" className="dashboard-text-button" onClick={clearFilter}>
              Clear filter
            </button>
          )}
        </div>
      </div>

      <DashboardWidgetProvider value={widget_context}>
        <div className="dashboard-page__scroll shell-scrollbar" data-mode={mode}>
          {widget_data.data?.is_truncated && (
            <div className="dashboard-truncated" role="status">
              Widgets show the first {widget_data.data.max_items.toLocaleString()} items of the connected boards.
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

      {connected && (
        <ConnectBoardsModal
          is_open={is_connect_open}
          dashboard_id={dashboard_id}
          connected={connected}
          max_boards={max_boards}
          onClose={() => setIsConnectOpen(false)}
          onSave={handleSaveBoards}
        />
      )}

      <DashboardShareModal
        is_open={is_invite_open}
        onClose={() => setIsInviteOpen(false)}
        dashboard_id={dashboard_id}
        workspace_members={workspace_members}
        onMembersChange={setMembers}
      />
    </div>
  );
};

export default DashboardPageView;
