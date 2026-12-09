"use client";
import React, { useEffect, useState } from "react";
import { CloseIcon } from "@/icons/board-icons";
import { ACTIVE_FILTER_CHIP_PANELS, buildActiveFilterChips, isNarrowingChip, type ActiveFilterChip } from "./activeFilterSummary";
import type { BoardToolbarApi, BoardToolbarViewActions } from "./types";

export type ActiveFiltersBarProps<TRow> = {
  toolbar: BoardToolbarApi<TRow>;
  view_actions?: BoardToolbarViewActions;
};

/** Browser key for the viewer's own "collapse the summary" choice. A per viewer convenience only, so losing it is harmless. */
const COLLAPSED_STORAGE_KEY = "board_toolbar_summary_collapsed";

const readCollapsed = () => {
  try {
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
};

const writeCollapsed = (value: boolean) => {
  try {
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, value ? "1" : "0");
  } catch {
    // Storage can be blocked (private mode), the choice then lasts for this page only.
  }
};

/**
 * Summary strip under the toolbar: one removable chip per active filter
 * (Search, Person, each Quick filters facet, each Advanced rule or group) plus
 * the current Sort and Group by, the "Showing X of Y items" count and a Clear
 * filters shortcut. It collapses into a single line on demand, and offers
 * "Reset to view" while the viewer's remembered changes are applied. Hidden
 * while nothing narrows or reorders the board.
 */
function ActiveFiltersBar<TRow>({ toolbar, view_actions }: ActiveFiltersBarProps<TRow>) {
  const [is_collapsed, setIsCollapsed] = useState(false);
  useEffect(() => setIsCollapsed(readCollapsed()), []);

  const chips = buildActiveFilterChips(toolbar);
  const filter_chip_count = chips.filter(isNarrowingChip).length;
  const advanced_item_count = chips.filter((chip) => chip.kind === "advanced").length;
  const can_reset = !!(view_actions?.has_personal_state && view_actions.resetToView);

  if (!chips.length && !can_reset) return null;

  const toggleCollapsed = () => {
    setIsCollapsed((current) => {
      writeCollapsed(!current);
      return !current;
    });
  };

  const openChipPanel = (chip: ActiveFilterChip) => {
    if (chip.kind === "search") {
      toolbar.openSearch();
      toolbar.focusSearch();
      return;
    }
    if (chip.kind === "advanced") toolbar.setFilterMode("advanced");
    if (chip.kind === "quick") toolbar.setFilterMode("quick");
    toolbar.openPanel(ACTIVE_FILTER_CHIP_PANELS[chip.kind]);
  };

  const trailing = (
    <div className="active-filters__actions">
      {filter_chip_count > 0 && (
        <>
          <span className="active-filters__count" aria-live="polite">
            <span className="active-filters__count-prefix">Showing </span>
            {toolbar.visible_row_count} of {toolbar.total_row_count}
            <span className="active-filters__count-suffix"> items</span>
          </span>
          <button type="button" onClick={toolbar.resetAllFilters} aria-label="Clear filters" className="active-filters__link" data-tone="accent">
            Clear<span className="active-filters__link-suffix"> filters</span>
          </button>
        </>
      )}
      {can_reset && (
        <button
          type="button"
          onClick={view_actions!.resetToView}
          aria-label="Reset to view"
          title="Your unsaved changes to this view are remembered for you. Reset to show the view as saved."
          className="active-filters__link"
          data-tone="secondary"
        >
          Reset<span className="active-filters__link-suffix"> to view</span>
        </button>
      )}
      {chips.length > 0 && (
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={!is_collapsed}
          aria-label={is_collapsed ? "Show details" : "Hide details"}
          className="active-filters__link"
          data-tone="faint"
        >
          {is_collapsed ? "Show" : "Hide"}
          <span className="active-filters__link-suffix"> details</span>
        </button>
      )}
    </div>
  );

  if (is_collapsed) {
    const setting_count = chips.length;
    return (
      <div className="active-filters" data-collapsed="true">
        <div className="active-filters__chips">
          {setting_count > 0 && (
            <span className="active-filters__chip" data-summary="true">
              <span className="active-filters__chip-label">
                {setting_count === 1 ? "1 setting applied" : `${setting_count} settings applied`}
              </span>
            </span>
          )}
        </div>
        {trailing}
      </div>
    );
  }

  return (
    <div className="active-filters">
      <div className="active-filters__chips" role="list" aria-label="Applied filters">
        {chips.map((chip) => (
          <span key={chip.id} role="listitem" className="active-filters__chip">
            <button type="button" onClick={() => openChipPanel(chip)} className="active-filters__chip-label" title={chip.label}>
              {chip.label}
            </button>
            <button type="button" onClick={chip.onRemove} aria-label={`Remove ${chip.label}`} className="active-filters__chip-remove">
              <CloseIcon size={9} />
            </button>
          </span>
        ))}

        {toolbar.advanced_filter_operator === "or" && advanced_item_count > 1 && (
          <span className="active-filters__note">Advanced rules match any</span>
        )}
      </div>

      {trailing}
    </div>
  );
}

export default ActiveFiltersBar;
