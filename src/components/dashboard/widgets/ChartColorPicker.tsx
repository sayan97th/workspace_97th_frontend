"use client";
import React, { useRef, useState } from "react";
import { Check, Paintbrush, RotateCcw } from "lucide-react";
import BoardPopover from "@/components/board/toolbar/BoardPopover";
import { PALETTE_COLORS } from "@/lib/color-palette";

/** Chart label colors: Tonk's palette, the same 18 swatches every label on the site uses. */
export const CHART_LABEL_COLORS = PALETTE_COLORS;

export type ChartColorPickerProps = {
  color: string;
  /** The label's own color, to offer "Reset" when a custom one is set. */
  base_color?: string;
  onChange: (color: string | null) => void;
  aria_label: string;
};

/** A color chip that opens Tonk's palette, plus a reset back to the label's own color. */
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
          <div className="chart-color-picker__title">Colors</div>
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
          {is_custom && (
            <div className="chart-color-picker__foot">
              <button type="button" className="chart-color-picker__reset" onClick={() => pick(null)}>
                <RotateCcw size={12} />
                Reset
              </button>
            </div>
          )}
        </div>
      </BoardPopover>
    </>
  );
};

export default ChartColorPicker;
