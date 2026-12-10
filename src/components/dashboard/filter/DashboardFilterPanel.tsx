"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloseIcon, FilterIcon, PlusIcon } from "@/icons/board-icons";
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, HelpIcon, SearchIcon } from "@/icons/workspace-icons";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import PersonAvatar from "@/components/board/PersonAvatar";
import BoardPopover from "@/components/board/toolbar/BoardPopover";
import ColumnSwatchBadge from "@/components/board/toolbar/ColumnSwatchBadge";
import FilterRuleValueInput from "@/components/board/toolbar/FilterRuleValueInput";
import InlineFieldMenu from "@/components/board/toolbar/InlineFieldMenu";
import ToolbarButton from "@/components/board/toolbar/ToolbarButton";
import {
  BOARD_FILTER_OPERATORS,
  getDefaultOperator,
  getOperatorLabel,
  getTodayIso,
  isOperatorAllowed,
  isValuelessOperator,
} from "@/components/board/toolbar/filterEngine";
import type { BoardAdvancedFilterRow, BoardFilterJoinOperator, BoardFilterOperator } from "@/components/board/toolbar/types";
import type { DashboardBoardFilter, DashboardWidgetData } from "@/types/dashboard";
import { filteredItems, searchedItems } from "../widgets/widgetData";
import {
  EMPTY_BOARD_FILTER,
  boardFilterModel,
  countAllBoardFilterPicks,
  countBoardFilterPicks,
  facetCounts,
} from "./dashboardFilter";
import "@/components/board/toolbar/field-menu.css";
import "@/components/board/toolbar/filter-panel.css";
import "./dashboard-filter.scss";

/** Widest the panel grows, it shrinks to the window on small screens. */
const PANEL_MAX_WIDTH = 880;
/** Values listed per column before "Show more". */
const COLLAPSED_OPTION_COUNT = 6;
const ARROW_SCROLL_RATIO = 0.8;

const JOIN_OPTIONS: { id: BoardFilterJoinOperator; label: string }[] = [
  { id: "and", label: "And" },
  { id: "or", label: "Or" },
];

const createRuleId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `rule_${Date.now()}_${Math.random().toString(36).slice(2)}`;

const showingLabel = (visible: number, total: number) =>
  visible === total ? `Showing all of ${total} items` : `Showing ${visible} of ${total} items`;

/** Whether a rule's value keeps its shape under another condition (one value, two bounds, or none). */
const valueShape = (operator: BoardFilterOperator | null) =>
  operator === null ? "none" : isValuelessOperator(operator) ? "none" : operator === "between" ? "range" : "single";

export type DashboardFilterPanelProps = {
  data: DashboardWidgetData | null;
  board_filters: Record<string, DashboardBoardFilter>;
  onChange: (board_filters: Record<string, DashboardBoardFilter>) => void;
  search_query: string;
  person_ids: string[];
  current_person_id: string | null;
  is_open: boolean;
  onOpenChange: (is_open: boolean) => void;
  /** Board the panel shows first, e.g. the one a widget's funnel points at. */
  preferred_board_id?: number | null;
  /** "Save filters" for everyone, offered to people who can edit the dashboard. */
  can_save: boolean;
  is_dirty: boolean;
  is_saving: boolean;
  onSave: () => void;
  /** The "?" tooltip next to the title, when the panel narrows something else than every widget. */
  help_text?: string;
  /** The button's tooltip. */
  trigger_hint?: string;
};

/** Tracks whether the columns row has content hidden past either edge, for the round side arrows. */
function useSideScroll(content_key: string) {
  const scroller_ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const scroller = scroller_ref.current;
    if (!scroller) return;
    const start = scroller.scrollLeft > 1;
    const end = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1;
    setState((current) => (current.start === start && current.end === end ? current : { start, end }));
  }, []);

  useEffect(() => {
    const scroller = scroller_ref.current;
    if (!scroller) return;
    measure();
    scroller.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [measure, content_key]);

  const scrollByPage = (direction: 1 | -1) =>
    scroller_ref.current?.scrollBy({ left: direction * scroller_ref.current.clientWidth * ARROW_SCROLL_RATIO, behavior: "smooth" });

  return { scroller_ref, can_scroll_start: state.start, can_scroll_end: state.end, scrollByPage };
}

/**
 * The dashboard's "Filter" button and panel, like monday.com: choose a connected board, then
 * the columns and values to filter it by (Quick filters), or build rules on any of its columns
 * (Advanced filters). Every widget redraws at once, the Table widget narrows that board's
 * table, and "Save filters" keeps it as the dashboard's filter for everyone.
 */
const DashboardFilterPanel: React.FC<DashboardFilterPanelProps> = ({
  data,
  board_filters,
  onChange,
  search_query,
  person_ids,
  current_person_id,
  is_open,
  onOpenChange,
  preferred_board_id = null,
  can_save,
  is_dirty,
  is_saving,
  onSave,
  help_text = "Pick a board, then the values to show. Every widget follows.",
  trigger_hint = "Filter by board columns",
}) => {
  const button_ref = useRef<HTMLButtonElement>(null);
  const board_menu_ref = useRef<HTMLDivElement>(null);
  const [active_board_id, setActiveBoardId] = useState<number | null>(null);
  const [mode, setMode] = useState<"quick" | "advanced">("quick");
  const [query, setQuery] = useState("");
  const [is_board_menu_open, setIsBoardMenuOpen] = useState(false);
  const [expanded_ids, setExpandedIds] = useState<string[]>([]);
  const [panel_width, setPanelWidth] = useState(PANEL_MAX_WIDTH);

  const boards = useMemo(() => data?.boards ?? [], [data]);
  const board = boards.find((entry) => entry.id === active_board_id) ?? boards[0] ?? null;
  const board_key = board ? String(board.id) : "";
  const board_filter = (board && board_filters[board_key]) || EMPTY_BOARD_FILTER;
  const total_picks = countAllBoardFilterPicks(board_filters);
  const context = useMemo(() => ({ today: getTodayIso(), current_person_id }), [current_person_id]);
  // Only while open: on a 30,000 item dashboard these walk every item.
  const model = useMemo(() => (is_open && board && data ? boardFilterModel(board, data.people) : null), [is_open, board, data]);

  // Opening on a widget's funnel jumps to the board it reads, otherwise to a board already filtered.
  useEffect(() => {
    if (!is_open) return;
    const filtered_id = Object.keys(board_filters).find((id) => countBoardFilterPicks(board_filters[id]) > 0);
    const next_id = preferred_board_id ?? (filtered_id ? Number(filtered_id) : null);
    if (next_id !== null && boards.some((entry) => entry.id === next_id)) setActiveBoardId(next_id);
    const target_id = next_id ?? board?.id ?? null;
    setMode(target_id !== null && (board_filters[String(target_id)]?.advanced_filter_rows.length ?? 0) > 0 ? "advanced" : "quick");
    setPanelWidth(Math.min(PANEL_MAX_WIDTH, window.innerWidth - 32));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [is_open, preferred_board_id]);

  useEffect(() => {
    if (!is_board_menu_open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!board_menu_ref.current?.contains(event.target as Node)) setIsBoardMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [is_board_menu_open]);

  const totals = useMemo(() => {
    if (!data || !is_open) return { visible: 0, total: 0 };
    const filter = { search_query, person_ids, board_filters, current_person_id };
    return {
      visible: filteredItems(data.boards, filter, data.people).length,
      total: data.boards.reduce((sum, entry) => sum + entry.items.length, 0),
    };
  }, [data, is_open, search_query, person_ids, board_filters, current_person_id]);

  const counts = useMemo(() => {
    if (!board || !model || !is_open) return {};
    return facetCounts(searchedItems(board, { search_query, person_ids }), model, board_filter, context);
  }, [board, model, board_filter, search_query, person_ids, context, is_open]);

  const lowered_query = query.trim().toLowerCase();
  const visible_facets = (model?.facets ?? [])
    .map((facet) => {
      const facet_counts = counts[facet.id] ?? {};
      const selected = board_filter.quick_filter_selections[facet.id] ?? [];
      // Values nobody holds are noise, except the ones already picked.
      const present = facet.options.filter((option) => (facet_counts[option.id] ?? 0) > 0 || selected.includes(option.id));
      if (!lowered_query || facet.label.toLowerCase().includes(lowered_query)) return { facet, options: present };
      return { facet, options: present.filter((option) => option.label.toLowerCase().includes(lowered_query)) };
    })
    .filter(({ options }) => options.length > 0);

  const { scroller_ref, can_scroll_start, can_scroll_end, scrollByPage } = useSideScroll(
    `${board_key}|${mode}|${visible_facets.map(({ facet, options }) => `${facet.id}:${options.length}`).join(",")}`
  );

  const updateBoardFilter = (patch: Partial<DashboardBoardFilter>) => {
    if (!board) return;
    onChange({ ...board_filters, [board_key]: { ...EMPTY_BOARD_FILTER, ...board_filter, ...patch } });
  };

  const toggleOption = (facet_id: string, option_id: string) => {
    const current = board_filter.quick_filter_selections[facet_id] ?? [];
    const next = current.includes(option_id) ? current.filter((id) => id !== option_id) : [...current, option_id];
    updateBoardFilter({ quick_filter_selections: { ...board_filter.quick_filter_selections, [facet_id]: next } });
  };

  const clearFacet = (facet_id: string) => {
    const next = { ...board_filter.quick_filter_selections };
    delete next[facet_id];
    updateBoardFilter({ quick_filter_selections: next });
  };

  const updateRule = (rule_id: string, patch: Partial<BoardAdvancedFilterRow>) =>
    updateBoardFilter({
      advanced_filter_rows: board_filter.advanced_filter_rows.map((rule) => (rule.id === rule_id ? { ...rule, ...patch } : rule)),
    });

  const addRule = () =>
    updateBoardFilter({
      advanced_filter_rows: [...board_filter.advanced_filter_rows, { id: createRuleId(), column_id: null, condition: null, value: "", values: [] }],
    });

  const removeRule = (rule_id: string) =>
    updateBoardFilter({ advanced_filter_rows: board_filter.advanced_filter_rows.filter((rule) => rule.id !== rule_id) });

  const handleClose = () => {
    onOpenChange(false);
    setIsBoardMenuOpen(false);
    setQuery("");
  };

  const renderBoardSelect = () => (
    <div ref={board_menu_ref} className="dashboard-filter__board">
      <button
        type="button"
        className="dashboard-filter__board-button"
        aria-haspopup="listbox"
        aria-expanded={is_board_menu_open}
        onClick={() => setIsBoardMenuOpen((current) => !current)}
        disabled={boards.length === 0}
      >
        <span className="dashboard-filter__board-label">{board?.label ?? "No boards"}</span>
        <ChevronDownIcon size={12} />
      </button>
      {is_board_menu_open && (
        <ul className="dashboard-filter__board-menu" role="listbox" aria-label="Connected boards">
          {boards.map((entry) => {
            const picks = countBoardFilterPicks(board_filters[String(entry.id)]);
            const is_selected = entry.id === board?.id;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={is_selected}
                  className="dashboard-filter__board-option"
                  onClick={() => {
                    setActiveBoardId(entry.id);
                    setIsBoardMenuOpen(false);
                    setExpandedIds([]);
                  }}
                >
                  <span className="dashboard-filter__board-label">{entry.label}</span>
                  {picks > 0 && <span className="dashboard-filter__board-badge">{picks}</span>}
                  {is_selected && <CheckIcon size={12} />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  const renderQuick = () => {
    if (visible_facets.length === 0) {
      return <p className="filter-panel__empty">{lowered_query ? `No values match "${query.trim()}".` : "This board has no values to filter by yet."}</p>;
    }
    return (
      <div className="filter-panel__facets-frame">
        {can_scroll_start && (
          <button type="button" onClick={() => scrollByPage(-1)} aria-label="Show previous columns" className="filter-panel__scroll-arrow" data-side="start">
            <ChevronLeftIcon size={12} />
          </button>
        )}
        <div ref={scroller_ref} className="filter-panel__facets filter-panel__scroll">
          {visible_facets.map(({ facet, options }) => {
            const selected = board_filter.quick_filter_selections[facet.id] ?? [];
            const facet_counts = counts[facet.id] ?? {};
            const is_expanded = expanded_ids.includes(facet.id) || !!lowered_query;
            const shown = is_expanded ? options : options.slice(0, COLLAPSED_OPTION_COUNT);
            const hidden_count = options.length - shown.length;
            return (
              <div key={facet.id} className="filter-panel__facet" role="group" aria-label={facet.label}>
                <div className="filter-panel__facet-head">
                  <span className="filter-panel__facet-title">
                    <span className="filter-panel__chip-label">{selected.length > 0 ? `${facet.label} / ${selected.length}` : facet.label}</span>
                  </span>
                  {selected.length > 0 && (
                    <button type="button" onClick={() => clearFacet(facet.id)} className="filter-panel__facet-clear">
                      Clear
                    </button>
                  )}
                </div>
                <div className="filter-panel__facet-options filter-panel__scroll">
                  {shown.map((option) => {
                    const is_selected = selected.includes(option.id);
                    const count = facet_counts[option.id] ?? 0;
                    const person = option.person_id ? model?.persons.find((entry) => entry.id === option.person_id) : undefined;
                    const label = person && person.id === current_person_id ? `${option.label} (Me)` : option.label;
                    return (
                      <div key={option.id} className="filter-panel__chip-wrap">
                        <button
                          type="button"
                          onClick={() => toggleOption(facet.id, option.id)}
                          aria-pressed={is_selected}
                          title={label}
                          className="filter-panel__chip"
                          data-state={is_selected ? "selected" : undefined}
                          data-empty={count === 0 && !is_selected}
                        >
                          <span className="filter-panel__chip-main">
                            {person ? (
                              <PersonAvatar person={person} size={20} />
                            ) : option.dot_color ? (
                              <span className="filter-panel__chip-dot" style={{ background: option.dot_color }} />
                            ) : null}
                            <span className="filter-panel__chip-label">{label}</span>
                          </span>
                          <span className="filter-panel__chip-count">{count}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
                {!lowered_query && options.length > COLLAPSED_OPTION_COUNT && (
                  <button
                    type="button"
                    className="filter-panel__link-button"
                    onClick={() =>
                      setExpandedIds((current) => (current.includes(facet.id) ? current.filter((id) => id !== facet.id) : [...current, facet.id]))
                    }
                  >
                    {hidden_count > 0 ? `Show ${hidden_count} more` : "Show less"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {can_scroll_end && (
          <button type="button" onClick={() => scrollByPage(1)} aria-label="Show more columns" className="filter-panel__scroll-arrow" data-side="end">
            <ChevronRightIcon size={12} />
          </button>
        )}
      </div>
    );
  };

  const renderAdvanced = () => {
    const fields = model?.fields ?? [];
    const operator = board_filter.advanced_filter_operator;
    return (
      <div className="filter-panel__advanced dashboard-filter__advanced">
        <div className="filter-panel__rules">
          {board_filter.advanced_filter_rows.map((rule, index) => {
            const field = fields.find((candidate) => candidate.id === rule.column_id);
            const operators = field ? BOARD_FILTER_OPERATORS[field.kind] : [];
            return (
              <div key={rule.id} className="filter-rule" data-paused={!!rule.is_disabled}>
                <div className="filter-rule__prefix">
                  {index === 0 ? (
                    <span className="filter-rule__where">Where</span>
                  ) : index === 1 ? (
                    <InlineFieldMenu
                      width={82}
                      className="flex-none"
                      options={JOIN_OPTIONS}
                      getOptionId={(option) => option.id}
                      isSelected={(option) => option.id === operator}
                      onSelect={(option) => updateBoardFilter({ advanced_filter_operator: option.id })}
                      renderValue={() => <span className="field-menu__label">{operator === "or" ? "Or" : "And"}</span>}
                      renderOption={(option) => <span>{option.label}</span>}
                    />
                  ) : (
                    <span className="filter-rule__join-echo">{operator === "or" ? "Or" : "And"}</span>
                  )}
                </div>
                <div className="filter-rule__fields">
                  <InlineFieldMenu
                    width={180}
                    className="flex-none"
                    menu_heading="Columns"
                    menu_max_height={320}
                    options={fields}
                    getOptionId={(option) => option.id}
                    getSearchText={(option) => option.label}
                    search_placeholder="Search columns"
                    isSelected={(option) => option.id === rule.column_id}
                    onSelect={(option) => {
                      if (option.id === rule.column_id) return;
                      const condition = isOperatorAllowed(option.kind, rule.condition) ? rule.condition : getDefaultOperator(option.kind);
                      updateRule(rule.id, { column_id: option.id, condition, value: "", values: [] });
                    }}
                    renderValue={() =>
                      field ? (
                        <>
                          {field.swatch && <ColumnSwatchBadge swatch={field.swatch} size={20} />}
                          <span className="field-menu__label">{field.label}</span>
                        </>
                      ) : (
                        <span className="field-menu__placeholder">Column</span>
                      )
                    }
                    renderOption={(option) => (
                      <>
                        {option.swatch && <ColumnSwatchBadge swatch={option.swatch} size={22} />}
                        <span className="field-menu__label flex-1">{option.label}</span>
                      </>
                    )}
                  />
                  {field ? (
                    <InlineFieldMenu
                      width={150}
                      className="flex-none"
                      options={operators}
                      getOptionId={(option) => option.id}
                      isSelected={(option) => option.id === rule.condition}
                      onSelect={(option) => {
                        const patch: Partial<BoardAdvancedFilterRow> = { condition: option.id };
                        if (valueShape(option.id) !== valueShape(rule.condition)) {
                          patch.value = "";
                          patch.values = [];
                        }
                        updateRule(rule.id, patch);
                      }}
                      renderValue={() =>
                        rule.condition ? (
                          <span className="field-menu__label">{getOperatorLabel(field.kind, rule.condition)}</span>
                        ) : (
                          <span className="field-menu__placeholder">Condition</span>
                        )
                      }
                      renderOption={(option) => <span>{option.label}</span>}
                    />
                  ) : (
                    <div className="field-input field-input--placeholder filter-rule__condition-placeholder" aria-disabled>
                      Condition
                    </div>
                  )}
                  <FilterRuleValueInput
                    key={rule.column_id ?? "none"}
                    field={field}
                    rule={rule}
                    persons={model?.persons ?? []}
                    current_person_id={current_person_id}
                    onChange={(patch) => updateRule(rule.id, patch)}
                  />
                </div>
                <Tooltip content="Remove filter">
                  <button type="button" onClick={() => removeRule(rule.id)} className="filter-panel__icon-button" aria-label="Remove filter">
                    <CloseIcon size={12} />
                  </button>
                </Tooltip>
              </div>
            );
          })}
        </div>
        <div className="filter-panel__add-row">
          <button type="button" onClick={addRule} className="filter-panel__add-button" disabled={!board}>
            <PlusIcon size={12} />
            New filter
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <Tooltip placement="bottom" content={trigger_hint} className="flex">
        <ToolbarButton
          ref={button_ref}
          label="Filter"
          Icon={FilterIcon}
          is_open={is_open}
          has_selection={total_picks > 0}
          variant="accent"
          badge_count={total_picks || undefined}
          onClick={() => (is_open ? handleClose() : onOpenChange(true))}
        />
      </Tooltip>
      <BoardPopover anchor_el={button_ref.current} is_open={is_open} onClose={handleClose} width={panel_width} align="start" unstyled>
        <div className="filter-panel dashboard-filter" role="dialog" aria-label={mode === "quick" ? "Quick filters" : "Advanced filters"}>
          <div className="filter-panel__header">
            <h2 className="filter-panel__title">{mode === "quick" ? "Quick filters" : "Advanced filters"}</h2>
            <span className="filter-panel__count">{showingLabel(totals.visible, totals.total)}</span>
            <Tooltip placement="bottom" content={help_text}>
              <span className="filter-panel__help" tabIndex={0} aria-label="About dashboard filters">
                <HelpIcon size={16} />
              </span>
            </Tooltip>
            <div className="filter-panel__header-actions">
              <button type="button" disabled={total_picks === 0} onClick={() => onChange({})} className="filter-panel__text-button">
                Clear all
              </button>
              {can_save && (
                <button type="button" disabled={!is_dirty || is_saving} onClick={onSave} className="filter-panel__outline-button">
                  {is_saving ? "Saving..." : "Save filters"}
                </button>
              )}
            </div>
          </div>

          <div className="dashboard-filter__bar">
            {renderBoardSelect()}
            {mode === "quick" && (
              <label className="filter-panel__search">
                <SearchIcon size={14} />
                <input type="text" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search values" />
                {query && (
                  <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="filter-panel__search-clear">
                    <CloseIcon size={10} />
                  </button>
                )}
              </label>
            )}
            {countBoardFilterPicks(board_filter) > 0 && (
              <button
                type="button"
                className="filter-panel__text-button dashboard-filter__board-clear"
                onClick={() => {
                  const next = { ...board_filters };
                  delete next[board_key];
                  onChange(next);
                }}
              >
                Clear board
              </button>
            )}
          </div>

          {!board ? (
            <p className="filter-panel__empty">Connect a board to filter this dashboard.</p>
          ) : mode === "quick" ? (
            renderQuick()
          ) : (
            renderAdvanced()
          )}

          <div className="filter-panel__footer">
            {mode === "quick" && board_filter.advanced_filter_rows.length > 0 && (
              <span className="filter-panel__footer-note">Advanced filters are also applied</span>
            )}
            <button type="button" onClick={() => setMode(mode === "quick" ? "advanced" : "quick")} className="filter-panel__text-button">
              Switch to {mode === "quick" ? "advanced" : "quick"} filters
            </button>
          </div>
        </div>
      </BoardPopover>
    </>
  );
};

export default DashboardFilterPanel;
