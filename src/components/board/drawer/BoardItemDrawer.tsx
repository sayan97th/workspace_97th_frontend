"use client";
import React, { useCallback, useEffect, useMemo } from "react";
import { Link2 } from "lucide-react";
import { CloseIcon, DownloadIcon } from "@/icons/board-icons";
import { UpdatesTabIcon } from "@/icons/drawer-icons";
import type { AnchoredMenuItem } from "@/components/ui/dropdown/AnchoredMenu";
import BoardDrawerHeader from "./BoardDrawerHeader";
import BoardDrawerViewers from "./BoardDrawerViewers";
import BoardItemOptionsMenu from "./BoardItemOptionsMenu";
import DrawerExpandButton from "./DrawerExpandButton";
import SlideOverPanel from "./SlideOverPanel";
import ItemDrawerViewNav, { itemViewPanelId, itemViewTabId } from "./item-views/ItemDrawerViewNav";
import { ItemDrawerProvider, type ItemDrawerContextValue } from "./item-views/ItemDrawerContext";
import { itemViewIdOf, itemViewKey, type ResolvedItemView } from "./item-views/itemViewKeys";
import { ITEM_VIEW_DEFINITIONS, addableItemViewKinds, itemViewDefinition } from "./item-views/itemViewRegistry";
import { useItemDrawerViews } from "./item-views/useItemDrawerViews";
import type { BoardItemDrawerApi, DrawerTabId } from "./types";
import { useCommentPresence } from "./useCommentPresence";
import { useDrawerExpanded } from "./useDrawerExpanded";
import { useLatchWhileOpen } from "./useLatchWhileOpen";
import "./item-views/item-drawer-views.scss";

export type BoardItemDrawerProps<TRow> = {
  drawer: BoardItemDrawerApi<TRow>;
  /**
   * Floats over the page instead of narrowing it, like monday.com's item panel on a
   * dashboard: the widgets keep their layout while the panel is open.
   */
  is_floating?: boolean;
};

const TAB_ID_PREFIX = "board-item-drawer";

/**
 * The item drawer, laid out like monday.com's: a header (close, item name,
 * who is on it, Updates and the "..." options), the view navigation (Updates,
 * Activity Log, Files, the views the board added, "All" and "+") and the
 * active view.
 *
 * The drawer is only the container. Each view is an entry of
 * `ITEM_VIEW_DEFINITIONS` that reads the open item through `ItemDrawerProvider`,
 * so views stay apart from each other and from the drawer, and a new kind of
 * view never needs a change here. Driven entirely by {@link useBoardItemDrawer}
 * and generic over the row type, so any board view can reuse it as is.
 */
function BoardItemDrawer<TRow>({ drawer, is_floating = false }: BoardItemDrawerProps<TRow>) {
  // Keeps showing the row that was open while `SlideOverPanel` slides the
  // panel closed, `drawer.close()` clears `open_row` (and everything derived
  // from it) synchronously, well before that exit animation ends.
  const content = useLatchWhileOpen(drawer, drawer.is_open);

  // Only joined for a real, backend persisted item (`board_id` set). Mock
  // boards (Client Hub) have no matching `BoardItem` row for the presence
  // channel's auth callback to resolve. Bare name (no `presence-` prefix):
  // `Echo.join()` prepends that itself, matching `Broadcast::channel('presence-board-item.{id}', ...)`.
  const presence_channel_name =
    drawer.board_id !== undefined && content.open_row_id ? `board-item.${content.open_row_id}` : null;
  const presence = useCommentPresence(presence_channel_name, { onCommentPosted: content.onRemoteCommentPosted });

  const { is_expanded, toggleExpanded } = useDrawerExpanded(drawer.is_open);
  const item_views = useItemDrawerViews(drawer.board_id, drawer.is_open);
  const generic_content = content as unknown as BoardItemDrawerApi<unknown>;

  const file_count = content.all_attachments.length + content.column_files.length;
  const { tab_views, menu_views } = useMemo(() => {
    const counts: Partial<Record<string, number>> = { updates: content.comments.length, files: file_count };
    const builtin_tabs: ResolvedItemView[] = ITEM_VIEW_DEFINITIONS.filter((definition) => definition.placement === "tab").map((definition) => ({
      key: definition.kind as DrawerTabId,
      kind: definition.kind,
      label: definition.label,
      count: counts[definition.kind],
    }));
    const added_tabs: ResolvedItemView[] = item_views.views
      .filter((record) => itemViewDefinition(record.kind)?.isAvailable(generic_content))
      .map((record) => ({ key: itemViewKey(record.id), kind: record.kind, label: record.label, record, count: record.kind === "file_gallery" ? file_count : undefined }));
    const added_kinds = new Set(item_views.views.map((record) => record.kind));
    const menu_only: ResolvedItemView[] = ITEM_VIEW_DEFINITIONS.filter(
      (definition) => definition.placement === "menu" && !added_kinds.has(definition.kind as never) && definition.isAvailable(generic_content)
    ).map((definition) => ({ key: definition.kind as DrawerTabId, kind: definition.kind, label: definition.label }));
    return { tab_views: [...builtin_tabs, ...added_tabs], menu_views: menu_only };
  }, [content.comments.length, file_count, item_views.views, generic_content]);

  // An added view another person removed, or a view this board does not offer, falls back to Updates.
  const active_view = [...tab_views, ...menu_views].find((view) => view.key === content.active_tab) ?? null;
  const { setActiveTab } = drawer;
  useEffect(() => {
    if (drawer.is_open && !active_view && (itemViewIdOf(content.active_tab) === null || item_views.is_loaded)) setActiveTab("updates");
  }, [drawer.is_open, active_view, content.active_tab, item_views.is_loaded, setActiveTab]);

  const openView = useCallback((view_key: DrawerTabId) => setActiveTab(view_key), [setActiveTab]);
  const context_value = useMemo<ItemDrawerContextValue>(() => ({ drawer: generic_content, presence, openView }), [generic_content, presence, openView]);

  const can_manage_views = drawer.board_id !== undefined && drawer.can_edit !== false;
  const addable_kinds = can_manage_views ? addableItemViewKinds(generic_content) : [];

  const addView = async (kind: Parameters<typeof item_views.addView>[0]) => {
    const created = await item_views.addView(kind);
    if (created) setActiveTab(itemViewKey(created.id));
  };

  const getTabMenuItems = (view: ResolvedItemView): AnchoredMenuItem[] => {
    if (view.kind !== "updates" || drawer.board_id === undefined) return [];
    return [
      { key: "export", label: "Export updates to Excel", icon: <DownloadIcon size={14} />, onClick: () => void content.exportUpdates() },
      { key: "copy-link", label: "Copy item link", icon: <Link2 size={14} />, onClick: () => void content.copyItemLink() },
    ];
  };

  if (!drawer.is_open && !content.is_open) return null;

  const ActiveView = active_view ? itemViewDefinition(active_view.kind)?.Component : undefined;
  const is_updates_active = content.active_tab === "updates";

  return (
    <SlideOverPanel
      is_open={drawer.is_open}
      onClose={drawer.close}
      aria_label={content.open_row_title || "Item details"}
      panel_class_name="w-[clamp(560px,48vw,880px)]"
      is_expanded={is_expanded}
      // Docked like monday.com's item panel: the board stays usable behind it, so
      // another item or subitem can be picked while this one is open (its row
      // is highlighted, see `BoardTable`'s `active_row_id`). Expanded, it is a centered dialog again.
      is_modal={is_expanded}
      can_reserve_page_space={!is_floating}
    >
      <BoardDrawerHeader
        title={content.open_row_title}
        title_size="page"
        close_position="start"
        close_label="Close item"
        onClose={drawer.close}
        is_compact
        actions={
          <>
            <BoardDrawerViewers viewers={presence.presence_users} />
            <button
              type="button"
              onClick={() => setActiveTab("updates")}
              aria-label="Show updates"
              aria-pressed={is_updates_active}
              title="Updates"
              className="board-drawer__icon-button item-drawer__updates-shortcut"
            >
              <UpdatesTabIcon size={18} />
              {content.comments.length > 0 && <span className="item-drawer__updates-badge">{content.comments.length > 99 ? "99+" : content.comments.length}</span>}
            </button>
            <span className="item-drawer__header-divider" aria-hidden="true" />
            <DrawerExpandButton is_expanded={is_expanded} onToggle={toggleExpanded} />
            <BoardItemOptionsMenu drawer={content} onItemRemoved={drawer.close} />
          </>
        }
      />

      {content.item_action_feedback && (
        <div role="status" className="board-drawer__banner" data-tone={content.item_action_feedback.tone}>
          <span className="board-drawer__banner-text">{content.item_action_feedback.message}</span>
          <button type="button" onClick={drawer.dismissItemActionFeedback} aria-label="Dismiss message" className="board-drawer__banner-close">
            <CloseIcon size={12} />
          </button>
        </div>
      )}

      <ItemDrawerViewNav
        tab_views={tab_views}
        menu_views={menu_views}
        active_key={active_view?.key ?? "updates"}
        onSelect={setActiveTab}
        addable_kinds={addable_kinds}
        onAddView={(kind) => void addView(kind)}
        onRenameView={(view_id, label) => void item_views.renameView(view_id, label)}
        onRemoveView={(view_id) => {
          if (itemViewIdOf(content.active_tab) === view_id) setActiveTab("updates");
          void item_views.removeView(view_id);
        }}
        can_manage_views={can_manage_views}
        getTabMenuItems={getTabMenuItems}
        id_prefix={TAB_ID_PREFIX}
      />

      {/* Keyed by item and view: picking another row starts the new item at the top with a short fade, like monday.com. */}
      <div
        key={`${content.open_row_id ?? "none"}:${active_view?.key ?? "none"}`}
        id={itemViewPanelId(TAB_ID_PREFIX)}
        role="tabpanel"
        aria-labelledby={active_view ? itemViewTabId(TAB_ID_PREFIX, active_view.key) : undefined}
        className="board-drawer__panel board-drawer__panel--item-switch"
      >
        <ItemDrawerProvider value={context_value}>{active_view && ActiveView ? <ActiveView view={active_view} /> : null}</ItemDrawerProvider>
      </div>
    </SlideOverPanel>
  );
}

export default BoardItemDrawer;
