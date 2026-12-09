"use client";
import React, { useRef, useState } from "react";
import { Check, Paintbrush, RotateCcw } from "lucide-react";
import BoardPopover from "@/components/board/toolbar/BoardPopover";

/** monday's "Default colors" grid for chart labels, six rows of six. */
export const CHART_LABEL_COLORS = [
  "#037f4c", "#00c875", "#9cd326", "#cab641", "#ffcb00", "#fdab3d",
  "#401694", "#5559df", "#784bd1", "#a25ddc", "#bda8f9", "#faa1f1",
  "#225091", "#0086c0", "#579bfc", "#66ccff", "#74afcc", "#4eccc6",
  "#bb3354", "#df2f4a", "#e2445c", "#ff642e", "#ff7575", "#ff158a",
  "#7f5347", "#9d7a5f", "#c4a484", "#e484bd", "#ffadad", "#f7d6a3",
  "#333333", "#575757", "#757575", "#9d99b9", "#c4c4c4", "#e1e1e1",
];

export type ChartColorPickerProps = {
  color: string;
  /** The label's own color, to offer "Reset" when a custom one is set. */
  base_color?: string;
  onChange: (color: string | null) => void;
  aria_label: string;
};

/** A color chip that opens the default colors grid, plus a custom color and reset. */
const ChartColorPicker: React.FC<ChartColorPickerProps> = ({ color, base_color, onChange, aria_label }) => {
  const button_ref = useRef<HTMLButtonElement | null>(null);
  const [is_open, setIsOpen] = useState(false);
  const normalized = color.toLowerCase();
  const is_custom = base_color !== undefined && normalized !== base_color.toLowerCase();

  const pick = (next: string | null) => {
    onChange(next);
    setIsOpen(false);
  };

  return (
    <>
      <button
        ref={button_ref}
        type="button"
        className="chart-color-chip"
        style={{ background: color }}
        aria-label={aria_label}
        aria-expanded={is_open}
        onClick={() => setIsOpen((current) => !current)}
      >
        <Paintbrush size={11} />
      </button>
      <BoardPopover anchor_el={button_ref.current} is_open={is_open} onClose={() => setIsOpen(false)} width={236} align="end">
        <div className="chart-color-picker board-chrome-theme">
          <div className="chart-color-picker__title">Default colors</div>
          <div className="chart-color-picker__grid" role="radiogroup" aria-label={aria_label}>
            {CHART_LABEL_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                role="radio"
                aria-checked={normalized === swatch}
                aria-label={swatch}
                style={{ background: swatch }}
                onClick={() => pick(swatch)}
              >
                {normalized === swatch && <Check size={12} />}
              </button>
            ))}
          </div>
          <div className="chart-color-picker__foot">
            <label className="chart-color-picker__custom">
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(color) ? color : "#579bfc"} onChange={(event) => onChange(event.target.value)} />
              Custom color
            </label>
            {is_custom && (
              <button type="button" className="chart-color-picker__reset" onClick={() => pick(null)}>
                <RotateCcw size={12} />
                Reset
              </button>
            )}
          </div>
        </div>
      </BoardPopover>
    </>
  );
};

export default ChartColorPicker;
