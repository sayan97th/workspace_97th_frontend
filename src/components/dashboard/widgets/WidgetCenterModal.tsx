"use client";
import React, { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import type { DashboardWidgetKind } from "@/types/dashboard";
import { WIDGET_CATALOG, WIDGET_CATEGORY_LABELS, WidgetThumbnail, type WidgetCategory } from "./widgetCatalog";

export type WidgetCenterModalProps = {
  is_open: boolean;
  widget_count: number;
  max_widgets: number;
  onClose: () => void;
  onAdd: (kind: DashboardWidgetKind) => void;
};

type CategoryFilter = WidgetCategory | "all";

/**
 * "More widgets", monday.com's widget center: every widget by category, searchable, each
 * card with a large preview, what it does and an "Add widget" button.
 */
const WidgetCenterModal: React.FC<WidgetCenterModalProps> = ({ is_open, widget_count, max_widgets, onClose, onAdd }) => {
  const title_id = useId();
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [query, setQuery] = useState("");
  const is_full = widget_count >= max_widgets;

  useEffect(() => {
    if (!is_open) return;
    setQuery("");
    setCategory("all");
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [is_open, onClose]);

  const lowered = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      WIDGET_CATALOG.filter(
        (entry) =>
          (category === "all" || entry.category === category) &&
          (!lowered || entry.label.toLowerCase().includes(lowered) || entry.description.toLowerCase().includes(lowered))
      ),
    [category, lowered]
  );

  if (!is_open || typeof document === "undefined") return null;

  const categories: CategoryFilter[] = ["all", "data", "time", "content"];

  return createPortal(
    <div className="widget-center-overlay" role="presentation">
      <div className="widget-center-backdrop" onClick={onClose} />
      <div className="widget-center" role="dialog" aria-modal="true" aria-labelledby={title_id}>
        <aside className="widget-center__nav">
          <h2 id={title_id}>Widgets</h2>
          <nav aria-label="Widget categories">
            {categories.map((entry) => (
              <button key={entry} type="button" aria-pressed={category === entry} onClick={() => setCategory(entry)}>
                {entry === "all" ? "All widgets" : WIDGET_CATEGORY_LABELS[entry]}
                <small>{entry === "all" ? WIDGET_CATALOG.length : WIDGET_CATALOG.filter((widget) => widget.category === entry).length}</small>
              </button>
            ))}
          </nav>
          <p className="widget-center__count">
            {widget_count}/{max_widgets} widgets on this dashboard
          </p>
        </aside>

        <section className="widget-center__main">
          <header className="widget-center__head">
            <label className="widget-center__search">
              <Search size={16} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search widgets" aria-label="Search widgets" autoFocus />
            </label>
            <button type="button" className="widget-icon-button" onClick={onClose} aria-label="Close">
              <X size={20} />
            </button>
          </header>

          <div className="widget-center__grid shell-scrollbar">
            {visible.map((entry) => (
              <article key={entry.kind} className="widget-center__card">
                <div className="widget-center__preview" data-kind={entry.kind}>
                  <WidgetThumbnail kind={entry.kind} size={72} />
                </div>
                <div className="widget-center__info">
                  <h3>{entry.label}</h3>
                  <p>{entry.description}</p>
                </div>
                <button
                  type="button"
                  className="dashboard-primary-button dashboard-primary-button--compact"
                  disabled={is_full}
                  onClick={() => {
                    onAdd(entry.kind);
                    onClose();
                  }}
                >
                  Add widget
                </button>
              </article>
            ))}
            {visible.length === 0 && <p className="widget-center__none">No widgets match &ldquo;{query.trim()}&rdquo;</p>}
          </div>
        </section>
      </div>
    </div>,
    document.body
  );
};

export default WidgetCenterModal;
