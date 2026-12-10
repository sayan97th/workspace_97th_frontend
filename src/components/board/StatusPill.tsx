import React from "react";
import { optionPillVars } from "./table/colorUtils";

export type StatusPillProps = {
  label: string;
  /** The label's color, drawn exactly as stored (one of Tonk's hex codes). */
  bg: string;
  /** Text colour that reads well on top of {@link bg} (solid variant only). */
  color: string;
  /**
   * `"solid"` (default) fills the whole cell edge-to-edge, mirroring a
   * Status column. `"outline"` (Priority style status columns, see
   * `BoardColumn.pill_style`) and `"label"` (Label columns) both render the
   * compact rounded pill filled with the label's exact color, so every label
   * on the site shows its Tonk hex code rather than a faded tint.
   */
  variant?: "solid" | "outline" | "label";
};

/**
 * Status cell used inside a board's `bleed` column, matching the design's
 * two pill treatments: a full-bleed solid fill for Status columns, or a
 * compact rounded pill for Priority style ones.
 */
const StatusPill: React.FC<StatusPillProps> = ({ label, bg, color, variant = "solid" }) => {
  if (variant === "label" || variant === "outline") {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <span
          className="max-w-full truncate rounded-full bg-[var(--option-pill-color)] px-3 py-1 text-[11.5px] font-medium text-[var(--option-pill-ink)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]"
          style={optionPillVars(bg)}
          title={label}
        >
          {label}
        </span>
      </div>
    );
  }
  return (
    <div
      className="flex h-full w-full min-w-0 items-center justify-center overflow-hidden px-2 text-center text-[12.5px] font-medium"
      style={{ backgroundColor: bg, color }}
      title={label}
    >
      <span className="min-w-0 truncate">{label}</span>
    </div>
  );
};

export default StatusPill;
