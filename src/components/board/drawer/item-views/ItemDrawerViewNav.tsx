"use client";
import React, { useMemo, useRef, useState } from "react";
import { ChevronDown, Pencil, Plus, Search, Trash2 } from "lucide-react";
import AnchoredMenu, { type AnchoredMenuItem } from "@/components/ui/dropdown/AnchoredMenu";
import ConfirmDeleteDialog from "@/components/ui/modal/ConfirmDeleteDialog";
import BoardPopover from "../../toolbar/BoardPopover";
import { MoreDotsIcon } from "@/icons/workspace-icons";
import type { BoardItemViewKind } from "@/types/board-item-views";
import type { DrawerTabId } from "../types";
import { itemViewDefinition, type ItemViewDefinition } from "./itemViewRegistry";
import type { ResolvedItemView } from "./itemViewKeys";
import { useFittingTabCount } from "./useFittingTabCount";

export type ItemDrawerViewNavProps = {
  /** Views shown as tabs, in order: Updates, Activity Log, Files, then the views the board added. */
  tab_views: ResolvedItemView[];
  /** Views only listed in "All" (Info Boxes, Dependencies, ...), until the board adds them as tabs. */
  menu_views: ResolvedItemView[];
  active_key: DrawerTabId;
  onSelect: (key: DrawerTabId) => void;
  /** Kinds "Add view" offers, empty when the viewer may not change the board (the "+" then hides). */
  addable_kinds: Array<ItemViewDefinition & { kind: BoardItemViewKind }>;
  onAddView: (kind: BoardItemViewKind) => void;
  onRenameView: (view_id: number, label: string) => void;
  onRemoveView: (view_id: number) => void;
  /** Whether added views can be renamed and removed. */
  can_manage_views: boolean;
  /** Extra rows of a built in tab's "..." menu (export updates, download files, ...). */
  getTabMenuItems: (view: ResolvedItemView) => AnchoredMenuItem[];
  id_prefix: string;
};

export const itemViewTabId = (id_prefix: string, key: DrawerTabId) => `${id_prefix}-tab-${key.replace(":", "-")}`;
export const itemViewPanelId = (id_prefix: string) => `${id_prefix}-tabpanel`;

const ViewIcon: React.FC<{ view: ResolvedItemView; size?: number }> = ({ view, size = 15 }) => <>{itemViewDefinition(view.kind)?.icon(size)}</>;

const TabLabel: React.FC<{ view: ResolvedItemView }> = ({ view }) => (
  <>
    <span className="item-view-nav__tab-label">{view.label}</span>
    {view.count !== undefined && view.count > 0 && <span className="item-view-nav__tab-count">/ {view.count}</span>}
  </>
);

/**
 * The item drawer's view navigation, laid out like monday.com's: the views as
 * tabs (the active one underlined, with its own "..." menu), "All" to find any
 * view by name, and "+" to add a view for every item of the board.
 *
 * Tabs that do not fit the drawer's width fold into "All". The active view is
 * always on the row: picked from "All", it takes the last visible slot.
 */
const ItemDrawerViewNav: React.FC<ItemDrawerViewNavProps> = ({
  tab_views,
  menu_views,
  active_key,
  onSelect,
  addable_kinds,
  onAddView,
  onRenameView,
  onRemoveView,
  can_manage_views,
  getTabMenuItems,
  id_prefix,
}) => {
  const nav_ref = useRef<HTMLElement>(null);
  const end_ref = useRef<HTMLDivElement>(null);
  const measure_ref = useRef<HTMLDivElement>(null);
  const all_button_ref = useRef<HTMLButtonElement>(null);
  const add_button_ref = useRef<HTMLButtonElement>(null);
  const tab_menu_button_ref = useRef<HTMLButtonElement>(null);
  const [is_all_open, setIsAllOpen] = useState(false);
  const [is_add_open, setIsAddOpen] = useState(false);
  const [is_tab_menu_open, setIsTabMenuOpen] = useState(false);
  const [view_query, setViewQuery] = useState("");
  const [renaming_key, setRenamingKey] = useState<DrawerTabId | null>(null);
  const [rename_draft, setRenameDraft] = useState("");
  const [pending_removal, setPendingRemoval] = useState<ResolvedItemView | null>(null);

  const content_key = tab_views.map((view) => `${view.key}:${view.label}:${view.count ?? ""}`).join("|");
  const fitting_count = useFittingTabCount(nav_ref, end_ref, measure_ref, content_key);

  const visible_tabs = useMemo(() => {
    const fitting = tab_views.slice(0, fitting_count);
    if (fitting.some((view) => view.key === active_key)) return fitting;
    const active = [...tab_views, ...menu_views].find((view) => view.key === active_key);
    return active ? [...fitting.slice(0, Math.max(0, fitting_count - 1)), active] : fitting;
  }, [tab_views, menu_views, fitting_count, active_key]);

  const all_views = useMemo(() => [...tab_views, ...menu_views], [tab_views, menu_views]);
  const matching_views = useMemo(() => {
    const needle = view_query.trim().toLowerCase();
    return needle ? all_views.filter((view) => view.label.toLowerCase().includes(needle)) : all_views;
  }, [all_views, view_query]);
  const hidden_count = all_views.length - visible_tabs.length;
  const active_view = all_views.find((view) => view.key === active_key) ?? null;

  const selectFromAll = (key: DrawerTabId) => {
    onSelect(key);
    setIsAllOpen(false);
    setViewQuery("");
  };

  const startRename = (view: ResolvedItemView) => {
    setRenamingKey(view.key);
    setRenameDraft(view.label);
  };

  const commitRename = (view: ResolvedItemView) => {
    setRenamingKey(null);
    if (view.record && rename_draft.trim() && rename_draft.trim() !== view.label) onRenameView(view.record.id, rename_draft);
  };

  const active_menu_items: AnchoredMenuItem[] = active_view
    ? [
        ...getTabMenuItems(active_view),
        ...(active_view.record && can_manage_views
          ? [
              { key: "rename", label: "Rename view", icon: <Pencil size={14} />, onClick: () => startRename(active_view) },
              { key: "remove", label: "Remove view", icon: <Trash2 size={14} />, danger: true, onClick: () => setPendingRemoval(active_view) },
            ]
          : []),
      ]
    : [];

  // Arrow keys move between the visible tabs, Home and End jump to either end.
  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    const last = visible_tabs.length - 1;
    const next_index =
      event.key === "ArrowRight" ? (index === last ? 0 : index + 1) : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1) : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (next_index === null) return;
    event.preventDefault();
    const next = visible_tabs[next_index];
    onSelect(next.key);
    document.getElementById(itemViewTabId(id_prefix, next.key))?.focus();
  };

  return (
    <nav ref={nav_ref} className="item-view-nav" aria-label="Item views">
      <div className="item-view-nav__strip" role="tablist" aria-label="Item views">
        {visible_tabs.map((view, index) => {
          const is_active = view.key === active_key;
          const is_renaming = renaming_key === view.key;
          // Only a tab that shows its "..." button gives up its right padding, every other tab keeps the same spacing.
          const has_menu = is_active && !is_renaming && active_menu_items.length > 0;
          return (
            <div key={view.key} className="item-view-nav__tab-wrap" data-active={is_active || undefined} data-has-menu={has_menu || undefined}>
              {is_renaming ? (
                <input
                  className="item-view-nav__rename"
                  value={rename_draft}
                  maxLength={80}
                  autoFocus
                  onFocus={(event) => event.target.select()}
                  onChange={(event) => setRenameDraft(event.target.value)}
                  onBlur={() => commitRename(view)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") commitRename(view);
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      setRenamingKey(null);
                    }
                  }}
                  aria-label="View name"
                />
              ) : (
                <button
                  id={itemViewTabId(id_prefix, view.key)}
                  type="button"
                  role="tab"
                  aria-selected={is_active}
                  aria-controls={itemViewPanelId(id_prefix)}
                  tabIndex={is_active ? 0 : -1}
                  className="item-view-nav__tab"
                  onClick={() => onSelect(view.key)}
                  onDoubleClick={() => view.record && can_manage_views && startRename(view)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  title={view.label}
                >
                  <TabLabel view={view} />
                </button>
              )}
              {has_menu && (
                <>
                  <button
                    ref={tab_menu_button_ref}
                    type="button"
                    className="item-view-nav__tab-menu"
                    onClick={() => setIsTabMenuOpen((is_open) => !is_open)}
                    aria-label={`${view.label} options`}
                    aria-haspopup="menu"
                    aria-expanded={is_tab_menu_open}
                  >
                    <MoreDotsIcon size={15} />
                  </button>
                  <AnchoredMenu
                    anchor_el={tab_menu_button_ref.current}
                    is_open={is_tab_menu_open}
                    onClose={() => setIsTabMenuOpen(false)}
                    items={active_menu_items}
                    width={220}
                    align="start"
                  />
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Hidden copy of every tab, measured to know how many fit. */}
      <div ref={measure_ref} className="item-view-nav__measure" aria-hidden="true">
        {tab_views.map((view) => (
          <span key={view.key} className="item-view-nav__tab">
            <TabLabel view={view} />
          </span>
        ))}
      </div>

      <div ref={end_ref} className="item-view-nav__end">
        <button
          ref={all_button_ref}
          type="button"
          className="item-view-nav__all"
          onClick={() => setIsAllOpen((is_open) => !is_open)}
          aria-haspopup="dialog"
          aria-expanded={is_all_open}
          data-open={is_all_open || undefined}
        >
          All
          {hidden_count > 0 && <span className="item-view-nav__all-count">{hidden_count}</span>}
          <ChevronDown size={15} aria-hidden="true" />
        </button>
        <BoardPopover anchor_el={all_button_ref.current} is_open={is_all_open} onClose={() => setIsAllOpen(false)} width={248} align="start" unstyled>
          <div className="item-view-menu" role="dialog" aria-label="All views">
            <label className="item-view-menu__search">
              <Search size={15} aria-hidden="true" />
              <input
                value={view_query}
                onChange={(event) => setViewQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && matching_views[0]) selectFromAll(matching_views[0].key);
                }}
                placeholder="Search view"
                aria-label="Search view"
                autoFocus
              />
            </label>
            <ul className="item-view-menu__list">
              {matching_views.map((view) => (
                <li key={view.key}>
                  <button type="button" className="item-view-menu__row" aria-current={view.key === active_key || undefined} onClick={() => selectFromAll(view.key)}>
                    <ViewIcon view={view} />
                    <span className="item-view-menu__label">{view.label}</span>
                    {view.count !== undefined && view.count > 0 && <span className="item-view-menu__count">{view.count}</span>}
                  </button>
                </li>
              ))}
              {matching_views.length === 0 && <li className="item-view-menu__empty">No views match</li>}
            </ul>
          </div>
        </BoardPopover>

        {addable_kinds.length > 0 && (
          <>
            <button
              ref={add_button_ref}
              type="button"
              className="item-view-nav__add"
              onClick={() => setIsAddOpen((is_open) => !is_open)}
              aria-label="Add item view"
              title="Add view"
              aria-haspopup="menu"
              aria-expanded={is_add_open}
              data-open={is_add_open || undefined}
            >
              <Plus size={16} />
            </button>
            <AnchoredMenu
              anchor_el={add_button_ref.current}
              is_open={is_add_open}
              onClose={() => setIsAddOpen(false)}
              title="Item views"
              width={240}
              align="start"
              items={addable_kinds.map((definition) => ({
                key: definition.kind,
                label: definition.label,
                icon: definition.icon(15),
                onClick: () => onAddView(definition.kind),
              }))}
            />
          </>
        )}
      </div>

      <ConfirmDeleteDialog
        is_open={pending_removal !== null}
        title="Remove view?"
        targets={pending_removal ? [{ id: pending_removal.key, label: pending_removal.label, icon: <ViewIcon view={pending_removal} size={16} />, meta: "Item view" }] : []}
        consequences={["It is removed from every item of this board.", "The item data it shows is kept."]}
        confirm_label="Remove view"
        onClose={() => setPendingRemoval(null)}
        onConfirm={() => {
          if (pending_removal?.record) onRemoveView(pending_removal.record.id);
          setPendingRemoval(null);
        }}
      />
    </nav>
  );
};

export default ItemDrawerViewNav;
