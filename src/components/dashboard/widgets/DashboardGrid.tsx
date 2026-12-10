"use client";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DashboardWidget } from "@/types/dashboard";
import {
  GRID_COLUMNS,
  GRID_GAP,
  GRID_ROW_HEIGHT,
  MIN_WIDGET_HEIGHT,
  MIN_WIDGET_WIDTH,
  bottomRow,
  compactLayout,
  placeWidget,
  rowsToPixels,
  type GridEntry,
} from "./gridLayout";

/** Below this width the grid becomes one column, widgets stacked in reading order. */
const STACK_BREAKPOINT = 720;

/** Stacked widgets are neither dragged nor resized. */
const STACKED_CONTROLS: GridItemControls = {
  onDragPointerDown: () => {},
  onResizePointerDown: () => {},
  is_dragging: false,
  is_resizing: false,
  is_stacked: true,
};

export type GridItemControls = {
  /** Spread on the element that starts a drag (the widget's grip). */
  onDragPointerDown: (event: React.PointerEvent) => void;
  /** Spread on the resize corner. */
  onResizePointerDown: (event: React.PointerEvent) => void;
  is_dragging: boolean;
  is_resizing: boolean;
  is_stacked: boolean;
};

type Interaction = {
  id: number;
  mode: "drag" | "resize";
  start_x: number;
  start_y: number;
  origin: GridEntry;
  /** Pointer offset inside the widget, so it does not jump under the cursor. */
  pixel_left: number;
  pixel_top: number;
};

export type DashboardGridProps = {
  widgets: DashboardWidget[];
  is_editing: boolean;
  onLayoutCommit: (entries: GridEntry[]) => void;
  renderWidget: (widget: DashboardWidget, controls: GridItemControls) => React.ReactNode;
};

/**
 * monday.com's dashboard grid: 12 columns, widgets dragged by their grip and resized from
 * their corner while editing. The widgets under a dragged one make room for it as it moves
 * (a dashed placeholder shows where it will land), and the layout is saved once, on drop.
 */
const DashboardGrid: React.FC<DashboardGridProps> = ({ widgets, is_editing, onLayoutCommit, renderWidget }) => {
  const container_ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [interaction, setInteraction] = useState<Interaction | null>(null);
  const [preview, setPreview] = useState<GridEntry[] | null>(null);
  const [pointer_delta, setPointerDelta] = useState({ x: 0, y: 0 });
  const preview_ref = useRef<GridEntry[] | null>(null);

  useLayoutEffect(() => {
    const element = container_ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    setWidth(element.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);

  const entries = useMemo<GridEntry[]>(() => widgets.map((widget) => ({ id: widget.id, ...widget.layout })), [widgets]);
  const shown = preview ?? entries;
  const by_id = useMemo(() => new Map(shown.map((entry) => [entry.id, entry])), [shown]);
  const is_stacked = width > 0 && width < STACK_BREAKPOINT;
  const column_width = width > 0 ? (width - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS : 0;

  const toPixels = useCallback(
    (entry: GridEntry) => ({
      left: entry.x * (column_width + GRID_GAP),
      top: entry.y * (GRID_ROW_HEIGHT + GRID_GAP),
      width: entry.w * column_width + (entry.w - 1) * GRID_GAP,
      height: rowsToPixels(entry.h),
    }),
    [column_width]
  );

  const startInteraction = useCallback(
    (event: React.PointerEvent, id: number, mode: Interaction["mode"]) => {
      if (!is_editing || is_stacked || event.button !== 0) return;
      const origin = entries.find((entry) => entry.id === id);
      if (!origin) return;
      event.preventDefault();
      event.stopPropagation();
      const pixels = toPixels(origin);
      setInteraction({ id, mode, start_x: event.clientX, start_y: event.clientY, origin, pixel_left: pixels.left, pixel_top: pixels.top });
      setPointerDelta({ x: 0, y: 0 });
      preview_ref.current = entries;
      setPreview(entries);
    },
    [entries, is_editing, is_stacked, toPixels]
  );

  useEffect(() => {
    if (!interaction) return;
    const cell_x = column_width + GRID_GAP;
    const cell_y = GRID_ROW_HEIGHT + GRID_GAP;

    const onMove = (event: PointerEvent) => {
      const delta = { x: event.clientX - interaction.start_x, y: event.clientY - interaction.start_y };
      setPointerDelta(delta);
      const { origin } = interaction;
      const target =
        interaction.mode === "drag"
          ? { ...origin, x: origin.x + Math.round(delta.x / cell_x), y: Math.max(0, origin.y + Math.round(delta.y / cell_y)) }
          : {
              ...origin,
              w: Math.max(MIN_WIDGET_WIDTH, Math.min(GRID_COLUMNS - origin.x, origin.w + Math.round(delta.x / cell_x))),
              h: Math.max(MIN_WIDGET_HEIGHT, origin.h + Math.round(delta.y / cell_y)),
            };
      const current = preview_ref.current?.find((entry) => entry.id === origin.id);
      if (current && current.x === target.x && current.y === target.y && current.w === target.w && current.h === target.h) return;
      const next = placeWidget(entries, origin.id, target);
      preview_ref.current = next;
      setPreview(next);
    };

    const onEnd = () => {
      const final = preview_ref.current ? compactLayout(preview_ref.current) : null;
      setInteraction(null);
      setPreview(null);
      preview_ref.current = null;
      if (final) onLayoutCommit(final);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setInteraction(null);
      setPreview(null);
      preview_ref.current = null;
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    window.addEventListener("keydown", onKeyDown);
    document.body.classList.add(interaction.mode === "drag" ? "dashboard-grid--dragging" : "dashboard-grid--resizing");
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      window.removeEventListener("keydown", onKeyDown);
      document.body.classList.remove("dashboard-grid--dragging", "dashboard-grid--resizing");
    };
  }, [interaction, column_width, entries, onLayoutCommit]);

  const placeholder = interaction && !is_stacked ? by_id.get(interaction.id) : undefined;
  const height = rowsToPixels(Math.max(bottomRow(shown), 1)) + (is_editing ? GRID_ROW_HEIGHT * 2 : 0);
  // Stacked, widgets follow in reading order. Same keyed children either way, so crossing the
  // breakpoint (a window resize, a side panel opening) only lays them out again: a widget never
  // remounts, and the boards, scroll positions and open item panels inside it survive.
  const ordered = is_stacked ? [...widgets].sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x) : widgets;
  const grid_class = is_stacked
    ? "dashboard-grid dashboard-grid--stacked"
    : `dashboard-grid ${is_editing ? "dashboard-grid--editing" : ""} ${interaction ? "dashboard-grid--active" : ""}`;

  return (
    <div ref={container_ref} className={grid_class} style={is_stacked ? undefined : { height }}>
      {width > 0 && placeholder && <div className="dashboard-grid__placeholder" style={toPixels(placeholder)} aria-hidden="true" />}
      {width > 0 &&
        ordered.map((widget) => {
          if (is_stacked) {
            return (
              <div key={widget.id} className="dashboard-grid__item" style={{ height: Math.min(rowsToPixels(widget.layout.h), 640) }}>
                {renderWidget(widget, STACKED_CONTROLS)}
              </div>
            );
          }

          const entry = by_id.get(widget.id);
          if (!entry) return null;
          const is_active = interaction?.id === widget.id;
          const pixels = toPixels(entry);
          let style: React.CSSProperties = { transform: `translate(${pixels.left}px, ${pixels.top}px)`, width: pixels.width, height: pixels.height };

          // The dragged widget follows the pointer, the resized one grows with it.
          if (is_active && interaction.mode === "drag") {
            const origin = toPixels(interaction.origin);
            style = {
              transform: `translate(${interaction.pixel_left + pointer_delta.x}px, ${interaction.pixel_top + pointer_delta.y}px)`,
              width: origin.width,
              height: origin.height,
            };
          } else if (is_active && interaction.mode === "resize") {
            const origin = toPixels(interaction.origin);
            style = {
              transform: `translate(${origin.left}px, ${origin.top}px)`,
              width: Math.max(column_width * MIN_WIDGET_WIDTH, origin.width + pointer_delta.x),
              height: Math.max(rowsToPixels(MIN_WIDGET_HEIGHT), origin.height + pointer_delta.y),
            };
          }

          return (
            <div
              key={widget.id}
              className="dashboard-grid__item"
              data-active={is_active || undefined}
              data-mode={is_active ? interaction.mode : undefined}
              style={style}
            >
              {renderWidget(widget, {
                onDragPointerDown: (event) => startInteraction(event, widget.id, "drag"),
                onResizePointerDown: (event) => startInteraction(event, widget.id, "resize"),
                is_dragging: is_active && interaction.mode === "drag",
                is_resizing: is_active && interaction.mode === "resize",
                is_stacked: false,
              })}
            </div>
          );
        })}
    </div>
  );
};

export default DashboardGrid;
