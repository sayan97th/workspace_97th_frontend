"use client";
import React, { useEffect, useRef, useState } from "react";
import { Copy, Funnel, GripVertical, Maximize2, MoreHorizontal, Pencil, RefreshCw, Settings, Trash2 } from "lucide-react";
import ActionMenu, { type ActionMenuSection } from "@/components/ui/dropdown/ActionMenu";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import type { DashboardWidget } from "@/types/dashboard";
import type { GridItemControls } from "./DashboardGrid";

export type DashboardWidgetCardProps = {
  widget: DashboardWidget;
  controls: GridItemControls | null;
  can_edit: boolean;
  is_editing: boolean;
  /** The widget reads only some boards, or the dashboard filter is on: the funnel shows. */
  is_filtered: boolean;
  /** The dashboard filter narrows this widget: the funnel turns blue, like monday. */
  is_filter_active?: boolean;
  filter_hint: string;
  /** What the funnel opens: the dashboard filter while it applies, else the widget's settings. */
  onFunnelClick?: () => void;
  /** Hides the grip, the resize corner and the full screen row (the widget is already full screen). */
  is_expanded?: boolean;
  is_highlighted?: boolean;
  onRename: (title: string) => void;
  onOpenFullScreen: () => void;
  onOpenSettings: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onRefresh?: () => void;
  /** The widget's body, given the header element it may render its own controls into. */
  children: (header_slot: HTMLElement | null) => React.ReactNode;
};

/**
 * The frame every widget sits in, like monday.com's: grip, title (rename in place), filter
 * funnel, the widget's own header controls and the "..." menu with Full screen, Settings,
 * Rename, Duplicate and Delete. While editing, the blue corner resizes it.
 */
const DashboardWidgetCard: React.FC<DashboardWidgetCardProps> = ({
  widget,
  controls,
  can_edit,
  is_editing,
  is_filtered,
  is_filter_active = false,
  filter_hint,
  onFunnelClick,
  is_expanded = false,
  is_highlighted = false,
  onRename,
  onOpenFullScreen,
  onOpenSettings,
  onDuplicate,
  onDelete,
  onRefresh,
  children,
}) => {
  const [is_menu_open, setIsMenuOpen] = useState(false);
  const [is_renaming, setIsRenaming] = useState(false);
  const [draft_title, setDraftTitle] = useState(widget.title);
  const [header_slot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const menu_button_ref = useRef<HTMLButtonElement>(null);
  const card_ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!is_renaming) setDraftTitle(widget.title);
  }, [widget.title, is_renaming]);

  // A widget that was just added scrolls into view and glows for a moment.
  useEffect(() => {
    if (is_highlighted) card_ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [is_highlighted]);

  const finishRename = (should_save: boolean) => {
    setIsRenaming(false);
    if (should_save) onRename(draft_title);
    else setDraftTitle(widget.title);
  };

  const sections: ActionMenuSection[] = [
    {
      key: "view",
      items: [
        ...(is_expanded ? [] : [{ key: "full_screen", label: "Full screen", icon: <Maximize2 size={16} />, onClick: onOpenFullScreen }]),
        {
          key: "settings",
          label: "Settings",
          icon: <Settings size={16} />,
          onClick: onOpenSettings,
          disabled: !can_edit,
          disabled_reason: "Only dashboard editors can change widget settings",
        },
        { key: "rename", label: "Rename", icon: <Pencil size={16} />, onClick: () => setIsRenaming(true), disabled: !can_edit },
        { key: "duplicate", label: "Duplicate", icon: <Copy size={16} />, onClick: onDuplicate, disabled: !can_edit },
        ...(onRefresh ? [{ key: "refresh", label: "Refresh data", icon: <RefreshCw size={16} />, onClick: onRefresh }] : []),
      ],
    },
    {
      key: "danger",
      items: [{ key: "delete", label: "Delete", icon: <Trash2 size={16} />, onClick: onDelete, danger: true, disabled: !can_edit }],
    },
  ];

  const show_grip = is_editing && can_edit && !is_expanded && controls && !controls.is_stacked;

  return (
    <section
      ref={card_ref}
      className="dashboard-widget"
      data-kind={widget.kind}
      data-dragging={controls?.is_dragging || undefined}
      data-resizing={controls?.is_resizing || undefined}
      data-highlighted={is_highlighted || undefined}
      data-expanded={is_expanded || undefined}
      aria-label={widget.title}
    >
      <header className="dashboard-widget__head">
        {show_grip && (
          <button
            type="button"
            className="dashboard-widget__grip"
            onPointerDown={controls.onDragPointerDown}
            aria-label={`Move ${widget.title}`}
            title="Drag to move"
          >
            <GripVertical size={16} />
          </button>
        )}

        {is_renaming ? (
          <input
            className="dashboard-widget__title-input"
            value={draft_title}
            autoFocus
            maxLength={120}
            onChange={(event) => setDraftTitle(event.target.value)}
            onFocus={(event) => event.target.select()}
            onBlur={() => finishRename(true)}
            onKeyDown={(event) => {
              if (event.key === "Enter") finishRename(true);
              if (event.key === "Escape") finishRename(false);
            }}
            aria-label="Widget name"
          />
        ) : (
          <h3
            className="dashboard-widget__title"
            title={can_edit ? "Double click to rename" : widget.title}
            onDoubleClick={() => can_edit && setIsRenaming(true)}
          >
            {widget.title}
          </h3>
        )}

        {is_filtered && (
          <Tooltip content={filter_hint} className="flex">
            <button
              type="button"
              className="dashboard-widget__funnel"
              data-active={is_filter_active}
              onClick={onFunnelClick}
              aria-label={filter_hint}
            >
              <Funnel size={14} />
            </button>
          </Tooltip>
        )}

        <div ref={setHeaderSlot} className="dashboard-widget__controls" />

        <button
          ref={menu_button_ref}
          type="button"
          className="dashboard-widget__menu-button"
          aria-label={`${widget.title} options`}
          aria-haspopup="menu"
          aria-expanded={is_menu_open}
          data-open={is_menu_open || undefined}
          onClick={() => setIsMenuOpen((current) => !current)}
        >
          <MoreHorizontal size={18} />
        </button>
        <ActionMenu
          anchor_el={menu_button_ref.current}
          is_open={is_menu_open}
          onClose={() => setIsMenuOpen(false)}
          sections={sections}
          aria_label={`${widget.title} options`}
          width={220}
          align="end"
        />
      </header>

      <div className="dashboard-widget__body">{children(header_slot)}</div>

      {is_editing && can_edit && !is_expanded && controls && !controls.is_stacked && (
        <span
          className="dashboard-widget__resize"
          onPointerDown={controls.onResizePointerDown}
          role="presentation"
          title="Drag to resize"
        />
      )}
    </section>
  );
};

export default DashboardWidgetCard;
