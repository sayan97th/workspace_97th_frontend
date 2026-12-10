"use client";
import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import BoardPopover from "@/components/board/toolbar/BoardPopover";
import { CloseIcon, FilterIcon } from "@/icons/board-icons";
import { SearchIcon } from "@/icons/workspace-icons";
import { countActiveCommentFilters, type CommentFilters, type CommentSortOrder } from "./commentFilters";
import "./board-drawer.css";
import "./update-tools.scss";

export type CommentFilterBarProps = {
  filters: CommentFilters;
  onChange: (patch: Partial<CommentFilters>) => void;
  onClear: () => void;
  /** People who wrote something in the thread, offered in the Person section. */
  authors: { id: string; name: string }[];
  /** Threads that pass the filters, and how many exist, for the "N of M" summary. */
  visible_count: number;
  total_count: number;
  /** How many threads are resolved. The Hide resolved option only shows once there is at least one. */
  resolved_count?: number;
  sort_order: CommentSortOrder;
  onSortChange: (order: CommentSortOrder) => void;
};

type ToggleKey = "only_pinned" | "only_bookmarked" | "with_files" | "mentioning_me" | "only_unresolved";

const SEARCH_DEBOUNCE_MS = 200;
const MENU_WIDTH = 248;

const TOGGLES: { key: ToggleKey; label: string }[] = [
  { key: "only_pinned", label: "Pinned" },
  { key: "only_bookmarked", label: "Bookmarked" },
  { key: "with_files", label: "With files" },
  { key: "mentioning_me", label: "Mentions me" },
  { key: "only_unresolved", label: "Hide resolved" },
];

const SORT_OPTIONS: { value: CommentSortOrder; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
];

/** One selectable row of the filter menu: a check box (or radio dot) and its label. */
const MenuRow: React.FC<{ is_on: boolean; label: string; hint?: string; role: "menuitemcheckbox" | "menuitemradio"; onClick: () => void }> = ({
  is_on,
  label,
  hint,
  role,
  onClick,
}) => (
  <button type="button" role={role} aria-checked={is_on} aria-label={hint ? `${label} (${hint})` : undefined} onClick={onClick} className="update-tools-menu__row">
    <span className="update-tools-menu__mark" data-shape={role === "menuitemradio" ? "radio" : "check"} aria-hidden="true">
      {is_on && (role === "menuitemradio" ? <span className="update-tools-menu__dot" /> : <Check size={11} strokeWidth={3} />)}
    </span>
    <span className="update-tools-menu__label">{label}</span>
    {hint && <span className="update-tools-menu__hint">{hint}</span>}
  </button>
);

/**
 * The quiet helper line above the update composer, shared by the item drawer
 * and the board discussion drawer, in the place of monday's "Update via email |
 * Give feedback" line, so the feed starts right under the composer. By default
 * it is only two small links, Search and Filter. Search expands into a field
 * in place, and Filter opens a menu with the Person, Pinned,
 * Bookmarked, With files, Mentions me and Hide resolved options plus the sort
 * order. Filtering happens on the threads already loaded, so it needs no request.
 */
const CommentFilterBar: React.FC<CommentFilterBarProps> = ({ filters, onChange, onClear, authors, visible_count, total_count, resolved_count = 0, sort_order, onSortChange }) => {
  const [search_text, setSearchText] = useState(filters.search);
  const [is_search_open, setIsSearchOpen] = useState(filters.search !== "");
  const [is_menu_open, setIsMenuOpen] = useState(false);
  const search_input_ref = useRef<HTMLInputElement>(null);
  const [filter_button_el, setFilterButtonEl] = useState<HTMLButtonElement | null>(null);

  const active_count = countActiveCommentFilters(filters);
  const menu_filter_count = active_count - (filters.search.trim() !== "" ? 1 : 0);
  const visible_toggles = TOGGLES.filter((toggle) => toggle.key !== "only_unresolved" || resolved_count > 0 || filters.only_unresolved);

  // A cleared filter changes the search from outside.
  useEffect(() => {
    setSearchText(filters.search);
    if (filters.search !== "") setIsSearchOpen(true);
  }, [filters.search]);

  useEffect(() => {
    if (search_text === filters.search) return;
    const timeout_id = setTimeout(() => onChange({ search: search_text }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout_id);
  }, [search_text, filters.search, onChange]);

  useEffect(() => {
    if (is_search_open) search_input_ref.current?.focus();
  }, [is_search_open]);

  const closeSearch = () => {
    setSearchText("");
    if (filters.search !== "") onChange({ search: "" });
    setIsSearchOpen(false);
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    closeSearch();
  };

  // An empty field folds back into the icon once the viewer moves on.
  const handleSearchBlur = () => {
    if (search_text.trim() === "") setIsSearchOpen(false);
  };

  return (
    <div className="update-tools">
      <div className="update-tools__actions">
        {is_search_open ? (
          <div className="update-tools__search">
            <SearchIcon size={14} />
            <input
              ref={search_input_ref}
              type="text"
              value={search_text}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              onBlur={handleSearchBlur}
              placeholder="Search updates"
              aria-label="Search updates"
              className="update-tools__input"
            />
            <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={closeSearch} aria-label="Close search" className="update-tools__search-close">
              <CloseIcon size={9} />
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setIsSearchOpen(true)} aria-label="Search updates" className="update-tools__link">
            <SearchIcon size={15} />
            Search
          </button>
        )}

        <span className="update-tools__divider" aria-hidden="true" />
        <button
          ref={setFilterButtonEl}
          type="button"
          onClick={() => setIsMenuOpen((current) => !current)}
          aria-haspopup="menu"
          aria-expanded={is_menu_open}
          aria-label={menu_filter_count > 0 ? `Filter and sort updates, ${menu_filter_count} applied` : "Filter and sort updates"}
          className="update-tools__link"
          data-active={menu_filter_count > 0 || is_menu_open ? "" : undefined}
        >
          <FilterIcon size={15} />
          Filter
          {menu_filter_count > 0 && <span className="update-tools__badge">{menu_filter_count}</span>}
        </button>
      </div>

      <div className="update-tools__status">
        {active_count > 0 && (
          <>
            <span role="status">
              {visible_count} of {total_count} {total_count === 1 ? "update" : "updates"}
            </span>
            <button type="button" onClick={onClear} className="update-tools__clear">
              Clear
            </button>
          </>
        )}
      </div>

      <BoardPopover anchor_el={filter_button_el} is_open={is_menu_open} onClose={() => setIsMenuOpen(false)} width={MENU_WIDTH} align="start">
        <div role="menu" aria-label="Filter and sort updates" className="update-tools-menu shell-scrollbar">
          <div className="update-tools-menu__header">
            <span>Show</span>
            {menu_filter_count > 0 && (
              <button type="button" onClick={onClear} className="update-tools__clear">
                Clear
              </button>
            )}
          </div>
          {visible_toggles.map((toggle) => (
            <MenuRow
              key={toggle.key}
              role="menuitemcheckbox"
              is_on={filters[toggle.key]}
              label={toggle.label}
              hint={toggle.key === "only_unresolved" && resolved_count > 0 ? String(resolved_count) : undefined}
              onClick={() => onChange({ [toggle.key]: !filters[toggle.key] })}
            />
          ))}

          {authors.length > 1 && (
            <>
              <div className="update-tools-menu__divider" />
              <div className="update-tools-menu__header">
                <span>Person</span>
              </div>
              <div className="update-tools-menu__people">
                {[{ id: null, name: "Everyone" }, ...authors].map((author) => (
                  <MenuRow
                    key={author.id ?? "everyone"}
                    role="menuitemradio"
                    is_on={filters.author_id === author.id}
                    label={author.name}
                    onClick={() => onChange({ author_id: author.id })}
                  />
                ))}
              </div>
            </>
          )}

          <div className="update-tools-menu__divider" />
          <div className="update-tools-menu__header">
            <span>Sort</span>
          </div>
          {SORT_OPTIONS.map((option) => (
            <MenuRow
              key={option.value}
              role="menuitemradio"
              is_on={sort_order === option.value}
              label={option.label}
              onClick={() => onSortChange(option.value)}
            />
          ))}
        </div>
      </BoardPopover>
    </div>
  );
};

export default CommentFilterBar;
