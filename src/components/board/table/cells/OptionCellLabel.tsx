"use client";

import { useCellTooltip } from "./CellTooltip";
import "./option-cell.scss";

interface OptionCellLabelProps {
  /** The option's name, shown on one line and cut with an ellipsis when the column is narrower. */
  label: string;
  /** Optional option description, shown under the name in the hover bubble. */
  description?: string | null;
}

/**
 * One line option name for colored cells (Status). Like monday.com, a name wider than its
 * column ends in "..." inside the cell, and hovering it shows the full name in the app's
 * tooltip bubble. The bubble only appears when the text is really cut off.
 */
export default function OptionCellLabel({ label, description }: OptionCellLabelProps) {
  const tooltip_text = description ? (
    <span className="option-cell-tooltip">
      <span className="option-cell-tooltip__name">{label}</span>
      <span className="option-cell-tooltip__description">{description}</span>
    </span>
  ) : (
    label
  );
  const { anchor_props, tooltip } = useCellTooltip<HTMLSpanElement>(tooltip_text, { only_when_truncated: true });

  return (
    <>
      <span {...anchor_props} className="option-cell-label">
        {label}
      </span>
      {tooltip}
    </>
  );
}
