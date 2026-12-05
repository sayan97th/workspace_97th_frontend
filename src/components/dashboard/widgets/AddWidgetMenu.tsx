"use client";
import React, { useRef, useState } from "react";
import { Plus } from "lucide-react";
import BoardPopover from "@/components/board/toolbar/BoardPopover";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import type { DashboardWidgetKind } from "@/types/dashboard";
import { WIDGET_CATALOG, WidgetThumbnail } from "./widgetCatalog";

export type AddWidgetMenuProps = {
  widget_count: number;
  max_widgets: number;
  onAdd: (kind: DashboardWidgetKind) => void;
  onOpenCenter: () => void;
};

/**
 * monday.com's "Add widget" button: the most used widgets with a short description, then
 * "More widgets" for the full widget center. The tooltip tells how many widgets are left.
 */
const AddWidgetMenu: React.FC<AddWidgetMenuProps> = ({ widget_count, max_widgets, onAdd, onOpenCenter }) => {
  const button_ref = useRef<HTMLButtonElement>(null);
  const [is_open, setIsOpen] = useState(false);
  const is_full = widget_count >= max_widgets;

  return (
    <>
      <Tooltip content={is_full ? `This dashboard reached ${max_widgets} widgets` : `This dashboard has ${widget_count}/${max_widgets} widgets`} className="flex">
        <button
          ref={button_ref}
          type="button"
          className="dashboard-primary-button dashboard-primary-button--compact"
          aria-haspopup="menu"
          aria-expanded={is_open}
          disabled={is_full}
          onClick={() => setIsOpen((current) => !current)}
        >
          <Plus size={16} />
          Add widget
        </button>
      </Tooltip>
      <BoardPopover anchor_el={button_ref.current} is_open={is_open} onClose={() => setIsOpen(false)} width={340} align="start">
        <div className="add-widget-menu" role="menu" aria-label="Add widget">
          {WIDGET_CATALOG.filter((entry) => entry.is_featured).map((entry) => (
            <button
              key={entry.kind}
              type="button"
              role="menuitem"
              className="add-widget-menu__item"
              onClick={() => {
                setIsOpen(false);
                onAdd(entry.kind);
              }}
            >
              <span className="add-widget-menu__thumb">
                <WidgetThumbnail kind={entry.kind} />
              </span>
              <span className="add-widget-menu__text">
                <strong>{entry.label}</strong>
                <span>{entry.description}</span>
              </span>
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            className="add-widget-menu__more"
            onClick={() => {
              setIsOpen(false);
              onOpenCenter();
            }}
          >
            More widgets
          </button>
        </div>
      </BoardPopover>
    </>
  );
};

export default AddWidgetMenu;
