"use client";
import React, { useRef, useState } from "react";
import { CloseIcon } from "@/icons/board-icons";
import { PersonIcon, SearchIcon } from "@/icons/workspace-icons";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import BoardPopover from "@/components/board/toolbar/BoardPopover";
import SelectablePersonAvatar from "@/components/board/toolbar/SelectablePersonAvatar";
import ToolbarButton from "@/components/board/toolbar/ToolbarButton";
import type { BoardPersonOption } from "@/components/board/toolbar/types";
import "@/components/board/toolbar/filter-panel.css";
import "@/components/board/toolbar/toolbar-panel.css";

const POPOVER_WIDTH = 400;

export type DashboardPeopleFilterProps = {
  /** Everyone on at least one connected board, the signed in user first. */
  people: BoardPersonOption[];
  current_person_id: string | null;
  selected_ids: string[];
  onChange: (ids: string[]) => void;
};

/**
 * The dashboard's "People" filter, monday.com style: pick people and every connected board
 * only shows the items they are assigned to in any People column. Same look as a board's own
 * "Filter by person" panel (`filter-panel.css`, `toolbar-panel.css`).
 */
const DashboardPeopleFilter: React.FC<DashboardPeopleFilterProps> = ({ people, current_person_id, selected_ids, onChange }) => {
  const button_ref = useRef<HTMLButtonElement>(null);
  const [is_open, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const trimmed_query = query.trim();
  const lowered_query = trimmed_query.toLowerCase();
  const visible_people = people.filter((person) => person.name.toLowerCase().includes(lowered_query));

  const toggle = (id: string) =>
    onChange(selected_ids.includes(id) ? selected_ids.filter((existing) => existing !== id) : [...selected_ids, id]);

  const handleClose = () => {
    setIsOpen(false);
    setQuery("");
  };

  return (
    <>
      <Tooltip placement="bottom" content="Filter by person" className="flex">
        <ToolbarButton
          ref={button_ref}
          label="People"
          Icon={PersonIcon}
          is_open={is_open}
          has_selection={selected_ids.length > 0}
          variant="accent"
          badge_count={selected_ids.length || undefined}
          onClick={() => setIsOpen((current) => !current)}
        />
      </Tooltip>
      <BoardPopover anchor_el={button_ref.current} is_open={is_open} onClose={handleClose} width={POPOVER_WIDTH} align="start" unstyled>
        <div className="filter-panel toolbar-panel" role="dialog" aria-label="Filter by person">
          <div className="filter-panel__header">
            <h2 className="filter-panel__title">Filter by person</h2>
          </div>

          <label className="toolbar-panel__search">
            <SearchIcon size={15} />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name"
              aria-label="Search people"
            />
            {trimmed_query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="filter-panel__search-clear">
                <CloseIcon size={11} />
              </button>
            )}
          </label>

          <div className="toolbar-panel__list filter-panel__scroll">
            {visible_people.length > 0 ? (
              <div className="toolbar-panel__people">
                {visible_people.map((person) => (
                  <div key={person.id} className="toolbar-panel__person">
                    <SelectablePersonAvatar
                      person={person.id === current_person_id ? { ...person, name: `${person.name} (Me)` } : person}
                      size={40}
                      ring_color="var(--filter-panel-surface)"
                      accent_color="var(--filter-panel-primary)"
                      has_name_tooltip
                      is_selected={selected_ids.includes(person.id)}
                      onToggle={() => toggle(person.id)}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="toolbar-panel__empty">
                <PersonIcon size={24} />
                <span>{trimmed_query ? <>No people match &ldquo;{trimmed_query}&rdquo;</> : "No people on these boards yet"}</span>
              </div>
            )}
          </div>

          <div className="toolbar-panel__footer">
            <span className="toolbar-panel__footer-note">
              {selected_ids.length > 0 ? `${selected_ids.length} selected` : `${people.length} ${people.length === 1 ? "person" : "people"}`}
            </span>
            <button type="button" disabled={selected_ids.length === 0} onClick={() => onChange([])} className="filter-panel__text-button">
              Clear selection
            </button>
          </div>
        </div>
      </BoardPopover>
    </>
  );
};

export default DashboardPeopleFilter;
