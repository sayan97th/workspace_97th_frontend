import { PALETTE_SWATCHES } from "@/lib/color-palette";

/**
 * Starting lane labels for a brand-new Kanban board, used the moment a
 * Kanban tab's backing status column is created (see `BoardKanban`'s lanes,
 * which are just that column's options). "To do" replaces the classic
 * Monday "Stuck" default so a fresh board doesn't open with a lane that
 * reads as a problem to solve. Kept as a plain `{ label, color }[]` (no
 * `BoardColumnOption` import) so the kit stays free of the API-layer types
 * under `@/types/board-content`. Callers attach ids when they build the
 * column's `config.options`.
 */
export const KANBAN_DEFAULT_LANE_OPTIONS: Array<{ label: string; color: string }> = [
  { label: "To do", color: "#2783c5" },
  { label: "Working on it", color: "#e29703" },
  { label: "Done", color: "#60943f" },
];

/** The swatches offered by a lane's "Color" menu: Tonk's palette with its readable names. */
export const KANBAN_LANE_COLORS: Array<{ label: string; color: string }> = PALETTE_SWATCHES.map((swatch) => ({ label: swatch.name, color: swatch.hex }));
