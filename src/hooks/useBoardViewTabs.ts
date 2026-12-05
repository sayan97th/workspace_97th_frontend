"use client";
import { useEffect, useRef, useState } from "react";
import {
  BOARD_DEFAULT_GROUP_BY_ID,
  getBoardViewTypeOption,
  type BoardAdvancedFilterGroup,
  type BoardCalendarConfig,
  type BoardGanttConfig,
  type BoardAdvancedFilterRow,
  type BoardConditionalColorRule,
  type BoardFilterJoinOperator,
  type BoardHeaderHeight,
  type BoardRowHeight,
  type BoardSortRule,
  type BoardToolbarFilterState,
  type BoardViewKind,
  type BoardViewTabItem,
} from "@/components/board";
import { sortBoardViews } from "@/components/board/view-tabs/viewTabOrder";
import { boardContentService } from "@/services/board-content.service";
import type { BoardFilterState, BoardViewDto, BoardViewPersonalStateDto, SaveBoardViewPayload } from "@/types/board-content";

/** How long the toolbar has to stay unchanged before the viewer's changes are remembered on the server. */
const PERSONAL_STATE_SAVE_DELAY_MS = 1000;
/** How long the toolbar has to settle before its changes are written to the active view. */
const VIEW_AUTO_SAVE_DELAY_MS = 800;

/**
 * A saved `filter_state` blob's `quick_filter_selections` may come back as `[]`
 * instead of `{}` — an empty PHP array json-encodes as a list, not an object,
 * so an empty map round-trips through the API as `[]`. Normalize it back to an
 * object so it doesn't perpetually read as "different from the toolbar's `{}`".
 *
 * `search_query` can likewise come back as `null` — views saved before the
 * search box was ever touched store the column as `null` rather than `""`.
 */
const EMPTY_FILTER_STATE: BoardFilterState = {
  search_query: "",
  search_column_ids: [],
  selected_person_ids: [],
  quick_filter_selections: {},
  advanced_filter_rows: [],
  advanced_filter_groups: [],
  advanced_filter_operator: "and",
  quick_filter_column_ids: null,
  quick_filter_exclusions: {},
  include_subitems: false,
  person_column_ids: null,
  selected_team_ids: [],
  search_include_subitems: false,
  search_include_updates: false,
};

/**
 * A saved rule's `value` can likewise come back as `null` (same root cause as
 * `search_query` above). Every filter and coloring rule is evaluated on a
 * trimmed string, so any rule replayed onto the toolbar needs the empty-string
 * default restored.
 */
const withDefaultValues = <T extends { value: string }>(rows: T[]): T[] =>
  rows.map((row) => ({ ...row, value: row.value ?? "" }));

/**
 * Filter rules also get `values: []` back when a view saved before multi-value
 * rules existed omits it, and `is_disabled` is only kept while true, so a rule
 * paused and switched back on compares equal to one that was never paused.
 */
const normalizeRules = (rules: BoardAdvancedFilterRow[]): BoardAdvancedFilterRow[] =>
  withDefaultValues(rules).map(({ is_disabled, ...rule }) => ({
    ...rule,
    values: rule.values ?? [],
    ...(is_disabled ? { is_disabled: true } : {}),
  }));

const toSelectionMap = (value: Record<string, string[]> | undefined) =>
  !value || Array.isArray(value) ? {} : value;

const normalizeFilterState = (filter_state: BoardFilterState | null): BoardFilterState => {
  const base = filter_state ?? EMPTY_FILTER_STATE;
  return {
    ...base,
    search_query: base.search_query ?? "",
    search_column_ids: base.search_column_ids ?? [],
    selected_person_ids: base.selected_person_ids ?? [],
    quick_filter_selections: toSelectionMap(base.quick_filter_selections),
    quick_filter_exclusions: toSelectionMap(base.quick_filter_exclusions),
    include_subitems: !!base.include_subitems,
    person_column_ids: base.person_column_ids ?? null,
    selected_team_ids: base.selected_team_ids ?? [],
    search_include_subitems: !!base.search_include_subitems,
    search_include_updates: !!base.search_include_updates,
    advanced_filter_rows: normalizeRules(base.advanced_filter_rows ?? []),
    advanced_filter_groups: (base.advanced_filter_groups ?? []).map((group) => ({
      ...group,
      join_operator: group.join_operator === "or" ? "or" : "and",
      rules: normalizeRules(group.rules ?? []),
    })),
    advanced_filter_operator: base.advanced_filter_operator === "or" ? "or" : "and",
    quick_filter_column_ids: base.quick_filter_column_ids ?? null,
  };
};

/**
 * The filter slice as the dirty check compares it: local rule and group ids
 * (React keys, regenerated on every replay) are stripped at every level.
 */
const comparableFilterState = (filter_state: BoardFilterState) => ({
  ...filter_state,
  advanced_filter_rows: withoutIds(filter_state.advanced_filter_rows),
  advanced_filter_groups: (filter_state.advanced_filter_groups ?? []).map((group) => ({
    join_operator: group.join_operator,
    rules: withoutIds(group.rules),
  })),
});

/**
 * `JSON.stringify` on a plain object serializes keys in insertion order, but
 * MySQL's native `JSON` column type doesn't guarantee that order survives a
 * round-trip — a saved view's `filter_state` can come back with its keys in a
 * different order than it went in. Sorting keys at every level before
 * stringifying makes the dirty-check compare data, not incidental key order.
 * Array element order is left untouched — it's meaningful there (row order).
 */
const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

const withoutIds = <T extends { id: string }>(rows: T[]): Omit<T, "id">[] => rows.map(({ id: _id, ...rest }) => rest);

/** Appends " 2", " 3", … to `base` until it no longer collides with an existing tab's label. */
function dedupeLabel(base: string, views: BoardViewDto[]): string {
  const taken = new Set(views.map((v) => v.label));
  if (!taken.has(base)) return base;
  let attempt = 2;
  while (taken.has(`${base} ${attempt}`)) attempt += 1;
  return `${base} ${attempt}`;
}

/**
 * The subset of {@link import("@/components/board").useBoardToolbar}'s return
 * value {@link useBoardViewTabs} drives — a saved view is replayed onto the
 * toolbar, and the toolbar's live state is compared back against it for the
 * "save changes to this view" dirty check. Deliberately not generic over the
 * board's row type: none of these fields depend on it.
 */
export type BoardViewSyncToolbar = {
  search_query: string;
  search_column_ids: string[];
  search_include_subitems: boolean;
  search_include_updates: boolean;
  selected_person_ids: string[];
  selected_team_ids: string[];
  person_column_ids: string[] | null;
  quick_filter_selections: Record<string, string[]>;
  quick_filter_exclusions: Record<string, string[]>;
  include_subitems: boolean;
  quick_filter_column_ids: string[] | null;
  advanced_filter_rows: BoardAdvancedFilterRow[];
  advanced_filter_groups: BoardAdvancedFilterGroup[];
  advanced_filter_operator: BoardFilterJoinOperator;
  sort_rules: BoardSortRule[];
  conditional_color_rules: BoardConditionalColorRule[];
  hidden_column_ids: string[];
  pinned_column_ids: string[];
  row_height: BoardRowHeight;
  header_height: BoardHeaderHeight;
  group_by_option_id: string;

  applyFilterState: (filter_state: BoardToolbarFilterState) => void;
  applySortRules: (rules: Omit<BoardSortRule, "id">[]) => void;
  showAllColumns: () => void;
  toggleColumnHidden: (id: string) => void;
  unpinAllColumns: () => void;
  togglePinnedColumn: (id: string) => void;
  setRowHeight: (height: BoardRowHeight) => void;
  setHeaderHeight: (height: BoardHeaderHeight) => void;
  clearConditionalColorRules: () => void;
  addConditionalColorRule: () => void;
  updateConditionalColorRule: (id: string, patch: Partial<BoardConditionalColorRule>) => void;
  setGroupByOptionId: (id: string) => void;
};

export type UseBoardViewTabsConfig = {
  board_id: number;
  initial_views: BoardViewDto[];
  /** Deep-link support — selects this tab instead of the primary one on mount. */
  initial_active_view_id?: number | null;
  /** The viewer's saved "Reorder (for you only)" tab order, if they have one. */
  initial_personal_order?: number[] | null;
  /** Tabs the viewer hid for themselves. */
  initial_hidden_view_ids?: number[];
  /** The tab the viewer wants opened first, or null for the primary tab. */
  initial_default_view_id?: number | null;
  /** The viewer's remembered, unsaved toolbar changes per view id (see {@link BoardViewPersonalStateDto}). */
  initial_personal_states?: Record<string, BoardViewPersonalStateDto>;
  toolbar: BoardViewSyncToolbar;
  /**
   * Whether the viewer may write to the board's views. When true, filter, sort,
   * hidden column and group by changes are saved to the active view on their own
   * (no "Save changes" button), except on a locked view, which keeps the
   * per viewer "Remember my filters" state instead.
   */
  can_auto_save_view?: boolean;
  /**
   * Whether toolbar changes may be written anywhere at all (the view itself or the
   * viewer's remembered state). False for a board embedded in a dashboard, whose
   * toolbar is driven by the dashboard's own filter and must never leak into the board.
   */
  can_persist_state?: boolean;
  /** Called when an automatic view save fails, e.g. to show a toast. */
  onAutoSaveError?: (error: unknown) => void;
  /** Called right after a tab becomes active — e.g. to push `/boards/{id}/views/{id}`. Most boards don't have view-scoped URLs, so this is optional. */
  onViewActivated?: (view: BoardViewDto) => void;
};

export type UseBoardViewTabsApi = {
  views: BoardViewDto[];
  active_view_id: number | null;
  active_view: BoardViewDto | null;
  /** Ready for `<BoardViewTabs tabs={...} .../>`, in display order (personal order, else primary, pinned, position). Hidden tabs are included and flagged. */
  tabs: BoardViewTabItem[];
  /** Whether the viewer has a personal tab order saved (so "Reset to default order" has something to reset). */
  has_personal_order: boolean;
  /** Whether the toolbar's live state has diverged from the active view's saved state. */
  is_dirty: boolean;
  /** Whether toolbar changes are written to the active view automatically (see `can_auto_save_view`). */
  is_auto_saving_view: boolean;
  /** Whether the active view's saved state has finished replaying onto the toolbar (the dirty check is only meaningful after that). */
  is_view_applied: boolean;
  /** The toolbar's live filter slice, as a view saves it. */
  current_filter_state: BoardFilterState;
  /** Whether the toolbar shows the viewer's remembered changes to the active view rather than the view as saved. */
  has_personal_state: boolean;
  /** Forgets the viewer's remembered changes to the active view and replays it as saved. */
  resetToView: () => void;
  selectView: (id: number | string) => void;
  /** Creates a new tab, defaulting to a plain table when no kind is given (see `BoardViewTabs`'s "+" picker). */
  addView: (view_type?: BoardViewKind) => Promise<BoardViewDto>;
  renameView: (id: number, label: string) => Promise<void>;
  changeViewEmoji: (id: number, emoji: string | null) => Promise<void>;
  /** Saves a `doc`-type view's markdown — the Doc tab's autosave calls this directly (not `saveActiveView`, which is the filter/sort "save this view" action). */
  updateDocContent: (id: number, doc_content: string) => Promise<void>;
  /** Saves a Calendar view's settings, applied right away and restored if the save fails. */
  updateCalendarConfig: (id: number, calendar_config: BoardCalendarConfig) => Promise<void>;
  /** Saves a Gantt view's settings and baseline, applied right away and restored if the save fails. */
  updateGanttConfig: (id: number, gantt_config: BoardGanttConfig) => Promise<void>;
  deleteView: (id: number) => Promise<void>;
  saveActiveView: () => Promise<void>;
  /** "Save as new view": copies the active tab (columns, groups, items) into a new tab holding the toolbar's live state, then opens it. */
  saveAsNewView: () => Promise<BoardViewDto | null>;
  duplicateView: (id: number) => Promise<BoardViewDto>;
  pinView: (id: number) => Promise<void>;
  lockView: (id: number) => Promise<void>;
  /** Saves the viewer's own tab order, applied at once and rolled back if the save fails. Does not affect other collaborators. */
  reorderPersonalTabs: (ordered_ids: Array<number | string>) => Promise<void>;
  /** "Reset to default order": forgets the viewer's own tab order. */
  resetPersonalTabOrder: () => Promise<void>;
  /** Hides a tab for the viewer only, or shows it again. At least one tab always stays visible. */
  toggleHiddenView: (id: number) => Promise<void>;
  /** Picks the tab the viewer wants opened first (null clears it). */
  setDefaultView: (id: number | null) => Promise<void>;
  changeViewDescription: (id: number, description: string | null) => Promise<void>;
};

/**
 * Drives a board's tabs: switching between saved views replays each one's
 * filter/sort/hidden-column/group-by state onto the toolbar (so a tab shows
 * genuinely different content, not just a different label), tracks whether
 * the toolbar has since drifted from what's saved, and wraps the
 * rename/emoji/add/delete/save mutations against `boards/{board_id}/views`.
 *
 * Used by `TableBoardView`, the generic, DB-backed board engine every board
 * (including Client Hub) renders through — it composes `useBoardToolbar`
 * from `@/components/board`, so this hook only needs the
 * {@link BoardViewSyncToolbar} slice of it.
 */
export function useBoardViewTabs(config: UseBoardViewTabsConfig): UseBoardViewTabsApi {
  const {
    board_id,
    initial_views,
    initial_active_view_id,
    initial_personal_order,
    initial_hidden_view_ids,
    initial_default_view_id,
    initial_personal_states,
    toolbar,
    can_auto_save_view = false,
    can_persist_state = true,
    onAutoSaveError,
    onViewActivated,
  } = config;

  const [views, setViews] = useState(initial_views);
  const [personal_order, setPersonalOrder] = useState<number[] | null>(initial_personal_order ?? null);
  const [hidden_view_ids, setHiddenViewIds] = useState<number[]>(initial_hidden_view_ids ?? []);
  const [default_view_id, setDefaultViewId] = useState<number | null>(initial_default_view_id ?? null);
  const [active_view_id, setActiveViewId] = useState<number | null>(
    initial_active_view_id ?? initial_views.find((v) => v.is_primary)?.id ?? initial_views[0]?.id ?? null
  );
  const [applied_view_id, setAppliedViewId] = useState<number | null>(null);
  const [personal_states, setPersonalStates] = useState<Record<string, BoardViewPersonalStateDto>>(initial_personal_states ?? {});

  const toolbar_ref = useRef(toolbar);
  toolbar_ref.current = toolbar;
  const personal_states_ref = useRef(personal_states);
  personal_states_ref.current = personal_states;

  /** Replays the filter, sort, hidden columns and group by: the viewer's remembered changes when given, else the view as saved. */
  const replayToolbarState = (view: BoardViewDto, personal: BoardViewPersonalStateDto | null) => {
    const t = toolbar_ref.current;
    t.applyFilterState(normalizeFilterState(personal?.filter_state ?? view.filter_state));
    t.applySortRules(personal?.sort_state ?? view.sort_state ?? []);
    t.showAllColumns();
    (personal?.hidden_column_ids ?? view.hidden_column_ids ?? []).forEach((id) => t.toggleColumnHidden(id));
    t.setGroupByOptionId(personal?.group_by_option_id ?? view.group_by_option_id ?? BOARD_DEFAULT_GROUP_BY_ID);
  };

  // ── Apply the active view's saved filter/sort/display state to the toolbar ──
  //
  // Filters and sort rules are replaced in one call each (with fresh local
  // ids). Conditional-coloring rules still go through two phases, because
  // `addConditionalColorRule` generates its own id for each row: phase 1
  // resets the toolbar and adds one blank placeholder per saved rule, phase 2
  // waits for those placeholders to show up in `toolbar`'s state, then fills
  // each one in by position using its real generated id.
  const [pending_view, setPendingView] = useState<BoardViewDto | null>(null);

  useEffect(() => {
    const view = views.find((v) => v.id === active_view_id);
    if (!view) return;

    const t = toolbar_ref.current;
    replayToolbarState(view, personal_states_ref.current[String(view.id)] ?? null);
    t.unpinAllColumns();
    (view.pinned_column_ids ?? []).forEach((id) => t.togglePinnedColumn(id));
    t.setRowHeight(view.row_height);
    t.setHeaderHeight(view.header_height ?? "single");
    t.clearConditionalColorRules();
    (view.conditional_color_rules ?? []).forEach(() => t.addConditionalColorRule());

    setAppliedViewId(null);
    setPendingView(view);
    // Deliberately only re-runs when the active view id changes, replaying the
    // saved state onto the toolbar once per tab switch, not on every toolbar edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active_view_id]);

  useEffect(() => {
    if (!pending_view) return;
    const t = toolbar_ref.current;
    const wanted_colors = withDefaultValues(pending_view.conditional_color_rules ?? []);

    // Not all placeholder rows have landed in toolbar state yet, wait for the render where they have.
    if (t.conditional_color_rules.length !== wanted_colors.length) return;

    wanted_colors.forEach((rule, index) => {
      const actual_id = t.conditional_color_rules[index]?.id;
      if (actual_id) t.updateConditionalColorRule(actual_id, rule);
    });

    setAppliedViewId(pending_view.id);
    setPendingView(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending_view, toolbar.conditional_color_rules.length]);

  // ── "Save changes to this view" dirty check ──
  const active_view = views.find((v) => v.id === active_view_id) ?? null;
  const is_view_applied = applied_view_id === active_view_id;
  const current_filter_state: BoardFilterState = {
    search_query: toolbar.search_query,
    search_column_ids: toolbar.search_column_ids,
    search_include_subitems: toolbar.search_include_subitems,
    search_include_updates: toolbar.search_include_updates,
    selected_person_ids: toolbar.selected_person_ids,
    selected_team_ids: toolbar.selected_team_ids,
    person_column_ids: toolbar.person_column_ids,
    quick_filter_selections: toolbar.quick_filter_selections,
    quick_filter_exclusions: toolbar.quick_filter_exclusions,
    include_subitems: toolbar.include_subitems,
    advanced_filter_rows: toolbar.advanced_filter_rows,
    advanced_filter_groups: toolbar.advanced_filter_groups,
    advanced_filter_operator: toolbar.advanced_filter_operator,
    quick_filter_column_ids: toolbar.quick_filter_column_ids,
  };
  // `id` on advanced-filter/sort/color rows is a local React-key concern, freshly
  // generated every time a view is replayed onto the toolbar — it never matches
  // the saved blob's ids even when the rule itself is unchanged, so it's stripped
  // before comparing (otherwise every view with a saved rule would always read
  // as dirty, even right after loading it).
  const live_view_json = stableStringify({
      filter_state: comparableFilterState(normalizeFilterState(current_filter_state)),
      sort_state: withoutIds(toolbar.sort_rules),
      hidden_column_ids: toolbar.hidden_column_ids,
      pinned_column_ids: toolbar.pinned_column_ids,
      row_height: toolbar.row_height,
      header_height: toolbar.header_height,
      conditional_color_rules: withoutIds(toolbar.conditional_color_rules),
      group_by_option_id: toolbar.group_by_option_id,
    });
  const is_dirty =
    is_view_applied &&
    active_view !== null &&
    live_view_json !==
      stableStringify({
        filter_state: comparableFilterState(normalizeFilterState(active_view.filter_state)),
        sort_state: withoutIds(active_view.sort_state ?? []),
        hidden_column_ids: active_view.hidden_column_ids ?? [],
        pinned_column_ids: active_view.pinned_column_ids ?? [],
        row_height: active_view.row_height,
        header_height: active_view.header_height ?? "single",
        conditional_color_rules: withoutIds(withDefaultValues(active_view.conditional_color_rules ?? [])),
        group_by_option_id: active_view.group_by_option_id ?? BOARD_DEFAULT_GROUP_BY_ID,
      });

  // ── "Remember my filters": the viewer's unsaved filter, sort, hidden column and
  // group by changes are kept per view on the server, so they are still there
  // the next time they open it (on any device). Saved a moment after the
  // toolbar settles, and forgotten as soon as it matches the view again.
  const personal_snapshot: BoardViewPersonalStateDto = {
    filter_state: normalizeFilterState(current_filter_state),
    sort_state: withoutIds(toolbar.sort_rules),
    hidden_column_ids: toolbar.hidden_column_ids,
    group_by_option_id: toolbar.group_by_option_id,
  };
  const toComparablePersonal = (state: BoardViewPersonalStateDto) =>
    stableStringify({
      filter_state: comparableFilterState(normalizeFilterState(state.filter_state)),
      sort_state: state.sort_state ?? [],
      hidden_column_ids: state.hidden_column_ids ?? [],
      group_by_option_id: state.group_by_option_id ?? BOARD_DEFAULT_GROUP_BY_ID,
    });
  const personal_json = toComparablePersonal(personal_snapshot);
  const active_view_json = active_view
    ? toComparablePersonal({
        filter_state: active_view.filter_state,
        sort_state: withoutIds(active_view.sort_state ?? []),
        hidden_column_ids: active_view.hidden_column_ids ?? [],
        group_by_option_id: active_view.group_by_option_id,
      })
    : null;
  const stored_personal = active_view_id !== null ? personal_states[String(active_view_id)] ?? null : null;
  const stored_personal_json = stored_personal ? toComparablePersonal(stored_personal) : null;
  const personal_snapshot_ref = useRef(personal_snapshot);
  personal_snapshot_ref.current = personal_snapshot;

  const is_auto_saving_view = can_persist_state && can_auto_save_view && active_view !== null && !active_view.is_locked;

  useEffect(() => {
    if (!can_persist_state || !is_view_applied || active_view_id === null || active_view_json === null) return;
    const view_key = String(active_view_id);
    const matches_view = personal_json === active_view_json;
    // While changes go straight to the view, only forget leftover remembered changes, never store new ones.
    if (is_auto_saving_view && !matches_view) return;
    if (matches_view ? stored_personal_json === null : personal_json === stored_personal_json) return;

    const timeout = window.setTimeout(() => {
      if (matches_view) {
        setPersonalStates(({ [view_key]: _removed, ...rest }) => rest);
        boardContentService.deletePersonalViewState(board_id, active_view_id).catch(() => {});
        return;
      }
      const snapshot = personal_snapshot_ref.current;
      setPersonalStates((current) => ({ ...current, [view_key]: snapshot }));
      boardContentService.savePersonalViewState(board_id, active_view_id, snapshot).catch(() => {});
    }, PERSONAL_STATE_SAVE_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [can_persist_state, is_view_applied, active_view_id, active_view_json, personal_json, stored_personal_json, board_id, is_auto_saving_view]);

  const resetToView = () => {
    if (!active_view) return;
    const view_key = String(active_view.id);
    setPersonalStates(({ [view_key]: _removed, ...rest }) => rest);
    boardContentService.deletePersonalViewState(board_id, active_view.id).catch(() => {});
    replayToolbarState(active_view, null);
  };

  const buildSavedState = () => ({
    filter_state: current_filter_state,
    sort_state: toolbar.sort_rules,
    hidden_column_ids: toolbar.hidden_column_ids,
    pinned_column_ids: toolbar.pinned_column_ids,
    conditional_color_rules: toolbar.conditional_color_rules,
    row_height: toolbar.row_height,
    header_height: toolbar.header_height,
    group_by_option_id: toolbar.group_by_option_id,
  });

  const saveActiveView = async () => {
    if (!active_view) return;
    const saved = await boardContentService.saveView(board_id, active_view.id, buildSavedState());
    setViews((current) => current.map((v) => (v.id === saved.id ? saved : v)));
  };

  // ── Automatic view save: replaces the old "Save changes to" button. Saved once the
  // toolbar settles, so a burst of clicks becomes one request; a change made while
  // a save is in flight leaves the view dirty and schedules the next one.
  const save_active_view_ref = useRef(saveActiveView);
  save_active_view_ref.current = saveActiveView;
  const on_auto_save_error_ref = useRef(onAutoSaveError);
  on_auto_save_error_ref.current = onAutoSaveError;

  useEffect(() => {
    if (!is_auto_saving_view || !is_dirty || active_view_id === null) return;
    const view_key = String(active_view_id);
    const timeout = window.setTimeout(() => {
      save_active_view_ref
        .current()
        .then(() => {
          // The view now holds these changes, so remembered ones from before are stale.
          if (!personal_states_ref.current[view_key]) return;
          setPersonalStates(({ [view_key]: _removed, ...rest }) => rest);
          boardContentService.deletePersonalViewState(board_id, active_view_id).catch(() => {});
        })
        .catch((error) => on_auto_save_error_ref.current?.(error));
    }, VIEW_AUTO_SAVE_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [is_auto_saving_view, is_dirty, live_view_json, active_view_id, board_id]);

  const saveAsNewView = async (): Promise<BoardViewDto | null> => {
    if (!active_view) return null;
    const created = await boardContentService.duplicateView(board_id, active_view.id, {
      label: dedupeLabel(`${active_view.label} (filtered)`, views),
      ...buildSavedState(),
    });
    setViews((current) => [...current, created]);
    setActiveViewId(created.id);
    onViewActivated?.(created);
    return created;
  };

  // ── Tabs ── personal order when saved, else primary, pinned, position (see `sortBoardViews`).
  const sorted_views = sortBoardViews(views, personal_order);
  const tabs: BoardViewTabItem[] = sorted_views.map((v) => ({
    id: v.id,
    label: v.label,
    emoji: v.emoji,
    pinned: v.pinned,
    is_locked: v.is_locked,
    is_primary: v.is_primary,
    view_type: v.view_type,
    source_label: v.source_view_id ? (views.find((source) => source.id === v.source_view_id)?.label ?? null) : null,
    description: v.description,
    creator_name: v.creator?.full_name ?? null,
    creator_photo_url: v.creator?.profile_photo_url ?? null,
    created_at: v.created_at,
    updated_at: v.updated_at,
    is_hidden: hidden_view_ids.includes(v.id),
    is_default: default_view_id === null ? v.is_primary : default_view_id === v.id,
    // Only the active tab can be compared against the live toolbar; any other
    // tab is unsaved when the viewer left remembered changes on it.
    has_unsaved_changes: v.id === active_view_id ? is_dirty && !is_auto_saving_view : Boolean(personal_states[String(v.id)]),
  }));

  const selectView = (id: number | string) => {
    const view = views.find((v) => v.id === id);
    if (!view) return;
    setActiveViewId(view.id);
    onViewActivated?.(view);
  };

  const addView = async (view_type?: BoardViewKind): Promise<BoardViewDto> => {
    // Plain "table" (or omitted) keeps the historical "View N" label; any
    // other kind is labeled after itself (e.g. "Kanban"), de-duplicated
    // against tabs already carrying that label.
    const label =
      !view_type || view_type === "table"
        ? `View ${views.length + 1}`
        : dedupeLabel(getBoardViewTypeOption(view_type).label, views);
    const created = await boardContentService.createView(board_id, { label, view_type });
    setViews((current) => [...current, created]);
    setActiveViewId(created.id);
    onViewActivated?.(created);
    return created;
  };

  const patchView = async (id: number, payload: SaveBoardViewPayload) => {
    const saved = await boardContentService.saveView(board_id, id, payload);
    setViews((current) => current.map((v) => (v.id === saved.id ? saved : v)));
  };

  const renameView = (id: number, label: string) => patchView(id, { label });
  const changeViewEmoji = (id: number, emoji: string | null) => patchView(id, { emoji });
  const updateDocContent = (id: number, doc_content: string) => patchView(id, { doc_content });

  /** Applies a Calendar view's new settings right away, then saves them, restoring the previous settings if the save fails. */
  const updateCalendarConfig = async (id: number, calendar_config: BoardCalendarConfig) => {
    const previous_config = views.find((v) => v.id === id)?.calendar_config ?? null;
    setViews((current) => current.map((v) => (v.id === id ? { ...v, calendar_config } : v)));
    try {
      await patchView(id, { calendar_config });
    } catch (error) {
      setViews((current) => current.map((v) => (v.id === id ? { ...v, calendar_config: previous_config } : v)));
      throw error;
    }
  };

  /** Applies a Gantt view's new settings right away, then saves them, restoring the previous settings if the save fails. */
  const updateGanttConfig = async (id: number, gantt_config: BoardGanttConfig) => {
    const previous_config = views.find((v) => v.id === id)?.gantt_config ?? null;
    setViews((current) => current.map((v) => (v.id === id ? { ...v, gantt_config } : v)));
    try {
      await patchView(id, { gantt_config });
    } catch (error) {
      setViews((current) => current.map((v) => (v.id === id ? { ...v, gantt_config: previous_config } : v)));
      throw error;
    }
  };

  const deleteView = async (id: number) => {
    await boardContentService.deleteView(board_id, id);
    // Side effects (setActiveViewId, onViewActivated's router navigation) are
    // deliberately kept out of the `setViews` updater — React can invoke a
    // functional updater during render, and calling another component's
    // setState (the router) from in there trips "Cannot update a component
    // while rendering a different component". `views` here is just the
    // closure's current snapshot, which is fine for a one-off event handler.
    const remaining = views.filter((v) => v.id !== id);
    setViews(remaining);
    if (active_view_id === id) {
      const next_active = remaining.find((v) => v.is_primary) ?? remaining[0] ?? null;
      setActiveViewId(next_active?.id ?? null);
      if (next_active) onViewActivated?.(next_active);
    }
  };

  const duplicateView = async (id: number): Promise<BoardViewDto> => {
    const created = await boardContentService.duplicateView(board_id, id);
    setViews((current) => [...current, created]);
    setActiveViewId(created.id);
    onViewActivated?.(created);
    return created;
  };

  const pinView = async (id: number) => {
    const saved = await boardContentService.togglePinView(board_id, id);
    setViews((current) => current.map((v) => (v.id === saved.id ? saved : v)));
  };

  const lockView = async (id: number) => {
    const saved = await boardContentService.toggleLockView(board_id, id);
    setViews((current) => current.map((v) => (v.id === saved.id ? saved : v)));
  };

  // Personal preferences are applied optimistically, so a dropped tab stays
  // where it landed instead of snapping back while the request is in flight.
  const reorderPersonalTabs = async (ordered_ids: Array<number | string>) => {
    const previous_order = personal_order;
    const next_order = ordered_ids.map((id) => Number(id));
    setPersonalOrder(next_order);
    try {
      setPersonalOrder(await boardContentService.updatePersonalViewOrder(board_id, next_order));
    } catch (error) {
      setPersonalOrder(previous_order);
      throw error;
    }
  };

  const resetPersonalTabOrder = async () => {
    const previous_order = personal_order;
    setPersonalOrder(null);
    try {
      await boardContentService.resetPersonalViewOrder(board_id);
    } catch (error) {
      setPersonalOrder(previous_order);
      throw error;
    }
  };

  const toggleHiddenView = async (id: number) => {
    const previous_hidden = hidden_view_ids;
    const is_hidden = previous_hidden.includes(id);
    const next_hidden = is_hidden ? previous_hidden.filter((hidden_id) => hidden_id !== id) : [...previous_hidden, id];
    const visible_views = sorted_views.filter((v) => !next_hidden.includes(v.id));
    if (visible_views.length === 0) return;

    setHiddenViewIds(next_hidden);
    // Hiding the tab on screen moves the viewer to the first tab still visible.
    if (!is_hidden && active_view_id === id) selectView(visible_views[0].id);
    try {
      const saved = await boardContentService.updatePersonalViewPreferences(board_id, { hidden_view_ids: next_hidden });
      setHiddenViewIds(saved.personal_hidden_view_ids);
    } catch (error) {
      setHiddenViewIds(previous_hidden);
      throw error;
    }
  };

  const setDefaultView = async (id: number | null) => {
    const previous_default = default_view_id;
    setDefaultViewId(id);
    try {
      const saved = await boardContentService.updatePersonalViewPreferences(board_id, { default_view_id: id });
      setDefaultViewId(saved.personal_default_view_id);
    } catch (error) {
      setDefaultViewId(previous_default);
      throw error;
    }
  };

  const changeViewDescription = (id: number, description: string | null) =>
    patchView(id, { description: description?.trim() ? description.trim() : null });

  return {
    views,
    active_view_id,
    active_view,
    tabs,
    has_personal_order: personal_order !== null && personal_order.length > 0,
    is_dirty,
    is_auto_saving_view,
    is_view_applied,
    current_filter_state,
    has_personal_state: stored_personal !== null,
    resetToView,
    selectView,
    addView,
    renameView,
    changeViewEmoji,
    updateDocContent,
    updateCalendarConfig,
    updateGanttConfig,
    deleteView,
    saveActiveView,
    saveAsNewView,
    duplicateView,
    pinView,
    lockView,
    reorderPersonalTabs,
    resetPersonalTabOrder,
    toggleHiddenView,
    setDefaultView,
    changeViewDescription,
  };
}

export default useBoardViewTabs;
