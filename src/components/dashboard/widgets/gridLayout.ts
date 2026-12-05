import type { DashboardWidgetLayout } from "@/types/dashboard";

/**
 * The dashboard grid, like monday.com's: 12 columns, rows of a fixed height, widgets that
 * float up to fill the space above them. Dragging or resizing a widget pushes the widgets it
 * lands on down, then everything settles upwards again. Pure functions, no DOM.
 */
export const GRID_COLUMNS = 12;
export const GRID_ROW_HEIGHT = 48;
// Rows grow by what the gap gave back, so saved layouts keep their height.
export const GRID_GAP = 8;
export const MIN_WIDGET_WIDTH = 2;
export const MIN_WIDGET_HEIGHT = 2;
export const MAX_WIDGET_HEIGHT = 40;

export type GridEntry = DashboardWidgetLayout & { id: number };

const overlaps = (a: DashboardWidgetLayout, b: DashboardWidgetLayout): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Keeps a layout on the grid: inside the columns, never smaller than the minimum size. */
export const clampLayout = (layout: DashboardWidgetLayout): DashboardWidgetLayout => {
  const w = Math.max(MIN_WIDGET_WIDTH, Math.min(GRID_COLUMNS, Math.round(layout.w)));
  return {
    w,
    x: Math.max(0, Math.min(GRID_COLUMNS - w, Math.round(layout.x))),
    y: Math.max(0, Math.round(layout.y)),
    h: Math.max(MIN_WIDGET_HEIGHT, Math.min(MAX_WIDGET_HEIGHT, Math.round(layout.h))),
  };
};

const byPosition = (a: GridEntry, b: GridEntry) => a.y - b.y || a.x - b.x || a.id - b.id;

/**
 * Lets every widget float up as far as it can, top to bottom, so no gaps stay open.
 * `pinned_id` (the widget being dragged) is placed first and keeps its row.
 */
export const compactLayout = (entries: GridEntry[], pinned_id: number | null = null): GridEntry[] => {
  const placed: GridEntry[] = [];
  const pinned = pinned_id === null ? undefined : entries.find((entry) => entry.id === pinned_id);
  if (pinned) placed.push({ ...pinned });

  entries
    .filter((entry) => entry.id !== pinned_id)
    .sort(byPosition)
    .forEach((entry) => {
      const next = { ...entry, y: 0 };
      // Rise from the top, stop at the first row without a collision; past the pinned
      // widget's start row the widget goes below it instead of jumping over it.
      while (placed.some((other) => overlaps(next, other))) {
        const blocker = placed.find((other) => overlaps(next, other));
        next.y = blocker ? blocker.y + blocker.h : next.y + 1;
      }
      placed.push(next);
    });

  return placed.sort(byPosition);
};

/** Moves or resizes one widget to `layout`, then lets the rest settle around it. */
export const placeWidget = (entries: GridEntry[], id: number, layout: DashboardWidgetLayout): GridEntry[] => {
  const target = clampLayout(layout);
  const moved = entries.map((entry) => (entry.id === id ? { ...entry, ...target } : entry));
  return compactLayout(moved, id);
};

/** Where a new widget of size `w` x `h` goes: the first free spot reading top to bottom, left to right. */
export const findFreeSpot = (entries: GridEntry[], w: number, h: number): DashboardWidgetLayout => {
  const width = Math.min(GRID_COLUMNS, w);
  for (let y = 0; y < 400; y += 1) {
    for (let x = 0; x + width <= GRID_COLUMNS; x += 1) {
      const candidate = { x, y, w: width, h };
      if (!entries.some((entry) => overlaps(candidate, entry))) return candidate;
    }
  }
  return { x: 0, y: bottomRow(entries), w: width, h };
};

export const bottomRow = (entries: DashboardWidgetLayout[]): number =>
  entries.reduce((max, entry) => Math.max(max, entry.y + entry.h), 0);

/** Pixel height of a widget `h` rows tall, gaps between its rows included. */
export const rowsToPixels = (h: number): number => h * GRID_ROW_HEIGHT + (h - 1) * GRID_GAP;

/** Whether two layouts differ, to skip saving a drag that ended where it started. */
export const sameLayouts = (a: GridEntry[], b: GridEntry[]): boolean => {
  if (a.length !== b.length) return false;
  const by_id = new Map(b.map((entry) => [entry.id, entry]));
  return a.every((entry) => {
    const other = by_id.get(entry.id);
    return !!other && other.x === entry.x && other.y === entry.y && other.w === entry.w && other.h === entry.h;
  });
};
