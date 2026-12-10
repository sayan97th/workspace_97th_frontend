"use client";
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import ChartFullScreen from "@/components/board/chart/ChartFullScreen";
import { Maximize2 } from "lucide-react";
import type { DashboardWidget, DashboardWidgetKind, DashboardWidgetSettings } from "@/types/dashboard";
import DashboardGrid from "./DashboardGrid";
import DashboardWidgetCard from "./DashboardWidgetCard";
import { useDashboardWidgetContext } from "./DashboardWidgetContext";
import WidgetBody from "./WidgetBody";
import WidgetSettingsPanel from "./WidgetSettingsPanel";
import { WIDGET_CATALOG, WidgetThumbnail, getCatalogEntry } from "./widgetCatalog";
import type { GridEntry } from "./gridLayout";
import { countBoardFilterPicks } from "../filter/dashboardFilter";
import type { ChartSelection } from "./widgetData";
import { DRAWER_PORTAL_HOST_ATTRIBUTE } from "@/components/board/drawer/SlideOverPanel";

/** How long a widget that was just added keeps its glow. */
const HIGHLIGHT_MS = 1600;

/** Widgets suggested on an empty dashboard, like monday.com's first-run picks. */
const SUGGESTED: DashboardWidgetKind[] = ["chart", "numbers", "battery", "calendar"];

/** `selection`: the chart segment clicked on the card, its items open under the chart. */
type Expanded = { widget_id: number; with_settings: boolean; selection?: ChartSelection | null };

export type DashboardWidgetsProps = {
  widgets: DashboardWidget[];
  last_added_id: number | null;
  onClearLastAdded: () => void;
  onAdd: (kind: DashboardWidgetKind) => void;
  onRename: (widget_id: number, title: string) => void;
  onUpdateSettings: (widget_id: number, changes: DashboardWidgetSettings) => void;
  onDuplicate: (widget_id: number) => void;
  onDelete: (widget_id: number) => void;
  onLayoutCommit: (entries: GridEntry[]) => void;
};

/**
 * The widget area of a dashboard: the grid of widget cards, an empty state with suggestions,
 * and the full screen view (with the settings panel next to it for "Settings").
 */
const DashboardWidgets: React.FC<DashboardWidgetsProps> = ({
  widgets,
  last_added_id,
  onClearLastAdded,
  onAdd,
  onRename,
  onUpdateSettings,
  onDuplicate,
  onDelete,
  onLayoutCommit,
}) => {
  const { can_edit, is_editing, filter, data, refreshData, openFilter, source } = useDashboardWidgetContext();
  const [expanded, setExpanded] = useState<Expanded | null>(null);

  useEffect(() => {
    if (last_added_id === null) return;
    const timeout = window.setTimeout(onClearLastAdded, HIGHLIGHT_MS);
    return () => window.clearTimeout(timeout);
  }, [last_added_id, onClearLastAdded]);

  useEffect(() => {
    // The Chart full screen handles Escape itself.
    if (!expanded || widgets.find((widget) => widget.id === expanded.widget_id)?.kind === "chart") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) setExpanded(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded, widgets]);

  // A widget deleted while open closes its full screen view.
  const expanded_widget = expanded ? widgets.find((widget) => widget.id === expanded.widget_id) : undefined;

  const is_text_or_people_filtered = filter.search_query.trim() !== "" || filter.person_ids.length > 0;

  /** The connected boards a widget reads that the dashboard "Filter" panel narrows. */
  const filteredBoardIds = (widget: DashboardWidget): number[] => {
    const picked = widget.settings.board_ids ?? [];
    return Object.keys(filter.board_filters)
      .map(Number)
      .filter((board_id) => countBoardFilterPicks(filter.board_filters[String(board_id)]) > 0)
      .filter((board_id) => picked.length === 0 || picked.includes(board_id));
  };

  const filterHint = (widget: DashboardWidget): { is_filtered: boolean; is_dashboard_filtered: boolean; hint: string } => {
    const entry = getCatalogEntry(widget.kind);
    if (!entry.needs_boards) return { is_filtered: false, is_dashboard_filtered: false, hint: "" };
    const picked = widget.settings.board_ids?.length ?? 0;
    const total = data?.boards.length ?? 0;
    const is_dashboard_filtered = is_text_or_people_filtered || filteredBoardIds(widget).length > 0;
    const parts = [
      picked > 0 && total > 0 ? `Showing ${Math.min(picked, total)} of ${total} boards` : null,
      is_dashboard_filtered ? "Dashboard filter applied" : null,
    ].filter(Boolean);
    return { is_filtered: parts.length > 0, is_dashboard_filtered, hint: parts.join(". ") };
  };

  const renderCard = (widget: DashboardWidget, controls: Parameters<React.ComponentProps<typeof DashboardGrid>["renderWidget"]>[1] | null, is_expanded: boolean) => {
    const { is_filtered, is_dashboard_filtered, hint } = filterHint(widget);
    const is_open_elsewhere = !is_expanded && expanded_widget?.id === widget.id;
    return (
      <DashboardWidgetCard
        widget={widget}
        controls={controls}
        can_edit={can_edit}
        is_editing={is_editing}
        is_filtered={is_filtered}
        is_filter_active={is_dashboard_filtered}
        filter_hint={hint}
        onFunnelClick={
          is_dashboard_filtered
            ? () => openFilter(filteredBoardIds(widget)[0] ?? widget.settings.board_ids?.[0] ?? null)
            : can_edit
              ? () => setExpanded({ widget_id: widget.id, with_settings: true })
              : undefined
        }
        is_expanded={is_expanded}
        is_highlighted={widget.id === last_added_id}
        onRename={(title) => onRename(widget.id, title)}
        onOpenFullScreen={() => setExpanded({ widget_id: widget.id, with_settings: false })}
        onOpenSettings={() => setExpanded({ widget_id: widget.id, with_settings: true })}
        onDuplicate={() => onDuplicate(widget.id)}
        onDelete={() => onDelete(widget.id)}
        onRefresh={getCatalogEntry(widget.kind).needs_boards ? refreshData : undefined}
      >
        {(header_slot) =>
          // The widget lives in the full screen view while it is open there, never twice.
          is_open_elsewhere ? (
            <div className="widget-state">
              <Maximize2 size={22} />
              <strong>Open in full screen</strong>
            </div>
          ) : (
            <WidgetBody
              widget={widget}
              header_slot={header_slot}
              is_expanded={is_expanded}
              onUpdateSettings={(changes) => onUpdateSettings(widget.id, changes)}
              // Like monday's, a click on a chart segment opens the chart with that segment's items under it.
              onChartSelect={
                widget.kind === "chart" && !is_expanded
                  ? (selection) => selection && setExpanded({ widget_id: widget.id, with_settings: false, selection })
                  : undefined
              }
            />
          )
        }
      </DashboardWidgetCard>
    );
  };

  if (widgets.length === 0) {
    return (
      <div className="dashboard-widgets-empty">
        <h2>Build your dashboard</h2>
        <p>{source === "board_view" ? "Add widgets to see this board at a glance." : "Add widgets to see your connected boards at a glance."}</p>
        {can_edit && (
          <div className="dashboard-widgets-empty__grid">
            {SUGGESTED.map((kind) => {
              const entry = WIDGET_CATALOG.find((widget) => widget.kind === kind)!;
              return (
                <button key={kind} type="button" className="dashboard-widgets-empty__card" onClick={() => onAdd(kind)}>
                  <WidgetThumbnail kind={kind} size={48} />
                  <strong>{entry.label}</strong>
                  <span>{entry.description}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <DashboardGrid
        widgets={widgets}
        is_editing={is_editing && can_edit}
        onLayoutCommit={onLayoutCommit}
        renderWidget={(widget, controls) => renderCard(widget, controls, false)}
      />

      {expanded && expanded_widget?.kind === "chart" && (
        <ChartFullScreen
          key={expanded_widget.id}
          widget={expanded_widget}
          is_settings_open_initially={expanded.with_settings}
          initial_selection={expanded.selection ?? null}
          onUpdateSettings={(changes) => onUpdateSettings(expanded_widget.id, changes)}
          onClose={() => setExpanded(null)}
        />
      )}

      {expanded && expanded_widget && expanded_widget.kind !== "chart" &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="widget-expanded-overlay board-chrome-theme" role="dialog" {...{ [DRAWER_PORTAL_HOST_ATTRIBUTE]: "" }} aria-modal="true" aria-label={expanded_widget.title}>
            <div className="widget-expanded-backdrop" onClick={() => setExpanded(null)} />
            <button type="button" className="widget-expanded__close" onClick={() => setExpanded(null)}>
              Exit full screen
            </button>
            <div className="widget-expanded" data-with-settings={expanded.with_settings || undefined}>
              <div className="widget-expanded__stage">{renderCard(expanded_widget, null, true)}</div>
              {expanded.with_settings && can_edit && (
                <WidgetSettingsPanel
                  widget={expanded_widget}
                  onChange={(changes) => onUpdateSettings(expanded_widget.id, changes)}
                  onClose={() => setExpanded({ widget_id: expanded_widget.id, with_settings: false })}
                />
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export default DashboardWidgets;
