import React from "react";
import { optionPillVars } from "./table/colorUtils";

export type StatusPillProps = {
  label: string;
  /** Solid background colour of the pill (or the tint and text colour when `variant="outline"`). */
  bg: string;
  /** Text colour that reads well on top of {@link bg} (solid variant only). */
  color: string;
  /**
   * `"solid"` (default) fills the whole cell edge-to-edge, mirroring a
   * Status column. `"outline"` renders a small rounded, borderless tinted
   * pill instead, used for Priority style status columns (see
   * `BoardColumn.pill_style`). `"label"` is the Label column's compact
   * rounded pill filled with the label's exact color, as in the table.
   */
  variant?: "solid" | "outline" | "label";
};

/**
 * Status cell used inside a board's `bleed` column, matching the design's
 * two pill treatments: a full-bleed solid fill for Status columns, or a
 * compact rounded pill for Priority style ones.
 */
const StatusPill: React.FC<StatusPillProps> = ({ label, bg, color, variant = "solid" }) => {
  if (variant === "label") {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <span
          className="max-w-full truncate rounded-full bg-[var(--option-pill-color)] px-3 py-1 text-[11.5px] font-medium text-[var(--option-pill-ink)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]"
          style={optionPillVars(bg)}
        >
          {label}
        </span>
      </div>
    );
  }
  if (variant === "outline") {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <span
          className="rounded-full px-3 py-1 text-[11.5px] font-medium"
          style={{ color: bg, background: `color-mix(in srgb, ${bg} 8%, var(--color-boardtree-surface))` }}
        >
          {label}
        </span>
      </div>
    );
  }
  return (
    <div
      className="flex h-full w-full items-center justify-center text-center text-[12.5px] font-medium"
      style={{ backgroundColor: bg, color }}
    >
      {label}
    </div>
  );
};

export default StatusPill;
