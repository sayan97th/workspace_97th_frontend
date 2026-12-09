"use client";
import React, { useRef, useState } from "react";
import { CheckIcon, CloseIcon, HideIcon } from "@/icons/board-icons";
import { SearchIcon } from "@/icons/workspace-icons";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import type { BoardColumn } from "../types";
import type { BoardToolbarApi, BoardToolbarViewActions } from "./types";
import BoardPopover from "./BoardPopover";
import ColumnSwatchBadge from "./ColumnSwatchBadge";
import SaveViewButtons from "./SaveViewButtons";
import ToolbarButton from "./ToolbarButton";
import type { ToolbarCheckboxState } from "./ToolbarCheckbox";
import "./filter-panel.css";
import "./toolbar-panel.css";

export type HideColumnsControlProps<TRow> = {
  toolbar: BoardToolbarApi<TRow>;
  view_actions?: BoardToolbarViewActions;
};

/** Derives the tri-state checkbox for a master row from how many of `ids` are currently hidden. */
const getMasterState = (ids: string[], hidden_column_ids: string[]): ToolbarCheckboxState => {
  const hidden_count = ids.filter((id) => hidden_column_ids.includes(id)).length;
  if (hidden_count === 0) return "checked";
  if (hidden_count === ids.length) return "unchecked";
  return "partial";
};

/** monday style checkbox drawn with the Filter panel tokens: blue when checked, a dash when partly checked. */
const PanelCheckbox: React.FC<{ state: ToolbarCheckboxState }> = ({ state }) => (
  <span className="filter-panel__checkbox" data-checked={state === "checked" ? "true" : state === "partial" ? "partial" : "false"} aria-hidden>
    {state === "checked" && <CheckIcon size={10} />}
    {state === "partial" && <span className="toolbar-panel__checkbox-dash" />}
  </span>
);

type HideColumnsSection = {
  key: "item" | "subitem";
  title: string;
  columns: BoardColumn[];
};

const getColumnLabel = (column: BoardColumn) => column.full_label ?? column.label ?? column.id;

/**
 * Hide button and its monday style "Display columns" panel: a search box, an "All columns" master row with the
 * selected count, then an "Item columns" section and (on boards with subitems) a "Subitem columns" section, each
 * with its own master toggle. Hidden ids live in one per view list, so hiding never touches the columns themselves.
 */
function HideColumnsControl<TRow>({ toolbar, view_actions }: HideColumnsControlProps<TRow>) {
  const button_ref = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const is_open = toolbar.active_panel === "hide";
  // The search starts empty every time the panel opens, however it was closed (outside click, the Hide button, another panel).
  const [was_open, setWasOpen] = useState(is_open);
  if (was_open !== is_open) {
    setWasOpen(is_open);
    if (!is_open) setQuery("");
  }

  const sections: HideColumnsSection[] = [
    { key: "item", title: "Item columns", columns: toolbar.columns.filter((column) => column.hideable !== false) },
    { key: "subitem", title: "Subitem columns", columns: toolbar.subitem_columns.filter((column) => column.hideable !== false) },
  ].filter((section): section is HideColumnsSection => section.columns.length > 0);

  const hideable_ids = sections.flatMap((section) => section.columns.map((column) => column.id));
  const trimmed_query = query.trim().toLowerCase();
  const visible_sections = sections
    .map((section) => ({
      ...section,
      columns: trimmed_query ? section.columns.filter((column) => getColumnLabel(column).toLowerCase().includes(trimmed_query)) : section.columns,
    }))
    .filter((section) => section.columns.length > 0);

  const hidden_count = hideable_ids.filter((id) => toolbar.hidden_column_ids.includes(id)).length;
  const visible_count = hideable_ids.length - hidden_count;
  const master_state = getMasterState(hideable_ids, toolbar.hidden_column_ids);

  const onToggleAll = () => {
    if (master_state === "unchecked") toolbar.showAllColumns();
    else toolbar.hideAllColumns();
  };

  const onToggleSection = (ids: string[]) => {
    const state = getMasterState(ids, toolbar.hidden_column_ids);
    toolbar.setColumnsHidden(ids, state !== "unchecked");
  };

  const renderBody = () => {
    if (hideable_ids.length === 0) {
      return (
        <div className="toolbar-panel__empty">
          <HideIcon size={22} />
          <span>No columns to hide yet</span>
        </div>
      );
    }
    if (trimmed_query && visible_sections.length === 0) {
      return (
        <div className="toolbar-panel__empty">
          <SearchIcon size={22} />
          <span>No columns match &ldquo;{query.trim()}&rdquo;</span>
        </div>
      );
    }
    return (
      <>
        {!trimmed_query && (
          <button type="button" onClick={onToggleAll} className="toolbar-panel__check-row" data-depth="0" aria-pressed={master_state === "checked"}>
            <PanelCheckbox state={master_state} />
            <span className="toolbar-panel__check-label" data-strong="true">
              All columns
            </span>
            <span className="toolbar-panel__check-meta">{visible_count} selected</span>
          </button>
        )}
        {visible_sections.map((section) => {
          const section_ids = section.columns.map((column) => column.id);
          const section_state = getMasterState(section_ids, toolbar.hidden_column_ids);
          const section_visible = section_ids.filter((id) => !toolbar.hidden_column_ids.includes(id)).length;
          return (
            <div key={section.key} className="toolbar-panel__hide-section" role="group" aria-label={section.title}>
              <button
                type="button"
                onClick={() => onToggleSection(section_ids)}
                className="toolbar-panel__check-row toolbar-panel__hide-section-title"
                data-depth="0"
                aria-pressed={section_state === "checked"}
              >
                <PanelCheckbox state={section_state} />
                <span className="toolbar-panel__check-label" data-muted="true">
                  {section.title}
                </span>
                <span className="toolbar-panel__check-meta">
                  {section_visible}/{section_ids.length}
                </span>
              </button>
              {section.columns.map((column) => {
                const is_checked = !toolbar.hidden_column_ids.includes(column.id);
                const label = getColumnLabel(column);
                return (
                  <button
                    key={column.id}
                    type="button"
                    onClick={() => toolbar.toggleColumnHidden(column.id)}
                    className="toolbar-panel__check-row"
                    data-depth="1"
                    data-column-hidden={is_checked ? undefined : "true"}
                    aria-pressed={is_checked}
                    title={label}
                  >
                    <PanelCheckbox state={is_checked ? "checked" : "unchecked"} />
                    {column.swatch && <ColumnSwatchBadge swatch={column.swatch} size={20} />}
                    <span className="toolbar-panel__check-label">{label}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </>
    );
  };

  return (
    <>
      <Tooltip content="Hidden columns" className="flex">
        <ToolbarButton
          ref={button_ref}
          label="Hide"
          collapse_tier={1}
          Icon={HideIcon}
          is_open={is_open}
          has_selection={hidden_count > 0}
          variant="accent"
          badge_count={hidden_count || undefined}
          onClick={() => toolbar.togglePanel("hide")}
        />
      </Tooltip>
      <BoardPopover anchor_el={button_ref.current} is_open={is_open} onClose={toolbar.closePanel} width={340} unstyled>
        <div className="filter-panel toolbar-panel toolbar-panel--compact toolbar-panel--hide" role="dialog" aria-label="Display columns">
          <div className="filter-panel__header">
            <h2 className="filter-panel__title">Display columns</h2>
            <div className="filter-panel__header-actions">
              <SaveViewButtons view_actions={view_actions} appearance="panel" is_save_as_new_disabled={hidden_count === 0} />
            </div>
          </div>

          {hideable_ids.length > 0 && (
            <label className="toolbar-panel__search">
              <SearchIcon size={15} />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find columns to show/hide"
                aria-label="Find columns to show or hide"
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} className="filter-panel__search-clear" aria-label="Clear search">
                  <CloseIcon size={11} />
                </button>
              )}
            </label>
          )}

          <div className="toolbar-panel__list filter-panel__scroll">{renderBody()}</div>
        </div>
      </BoardPopover>
    </>
  );
}

export default HideColumnsControl;
