"use client";
import React, { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import BoardPopover from "@/components/board/toolbar/BoardPopover";
import { ImportColumnIcon } from "@/components/board/import/importIcons";
import type { BoardColumnType } from "@/types/board-content";

export type ChartColumnOption = {
  value: string;
  label: string;
  /** The column's API type, for its colored icon. */
  type?: string;
  /** An icon of its own, for entries that are not columns (Group, Board, Count items). */
  icon?: React.ReactNode;
};

/** A column's icon: the colored chip the board's column gallery shows. */
export const ChartColumnIcon: React.FC<{ option: Pick<ChartColumnOption, "type" | "icon">; size?: number }> = ({ option, size = 20 }) =>
  option.icon ? <>{option.icon}</> : <ImportColumnIcon type={(option.type ?? "text") as BoardColumnType} size={size} />;

/** Group and Board entries of the X axis, drawn like column chips. */
export const DimensionGlyph: React.FC<{ kind: "group" | "board" | "count"; size?: number }> = ({ kind, size = 20 }) => (
  <span className="chart-column-picker__glyph" data-kind={kind} style={{ width: size, height: size }} aria-hidden="true">
    <svg width={size * 0.7} height={size * 0.7} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {kind === "group" && <path d="M3 4h10M3 8h10M3 12h6" />}
      {kind === "board" && (
        <>
          <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
          <path d="M2.5 6.5h11M6.5 6.5V13" />
        </>
      )}
      {kind === "count" && <path d="M5.5 4.5h7M5.5 8h7M5.5 11.5h7M3 4.5h.01M3 8h.01M3 11.5h.01" />}
    </svg>
  </span>
);

export type ChartColumnPickerProps = {
  value: string | null;
  options: ChartColumnOption[];
  onChange: (value: string | null) => void;
  aria_label: string;
  placeholder?: string;
  /** Shows the "x" that clears the pick. */
  is_clearable?: boolean;
};

/** monday's column select: the picked column with its icon, a clear "x" and a searchable list. */
const ChartColumnPicker: React.FC<ChartColumnPickerProps> = ({ value, options, onChange, aria_label, placeholder = "No columns selected", is_clearable = false }) => {
  const button_ref = useRef<HTMLDivElement | null>(null);
  const [is_open, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const picked = options.find((option) => option.value === value) ?? null;
  const lowered = query.trim().toLowerCase();
  const shown = useMemo(() => (lowered ? options.filter((option) => option.label.toLowerCase().includes(lowered)) : options), [options, lowered]);

  const close = () => {
    setIsOpen(false);
    setQuery("");
  };

  return (
    <>
      <div ref={button_ref} className="chart-column-picker" data-open={is_open || undefined}>
        <button type="button" className="chart-column-picker__value" aria-label={aria_label} aria-haspopup="listbox" aria-expanded={is_open} onClick={() => setIsOpen((current) => !current)}>
          {picked ? (
            <>
              <ChartColumnIcon option={picked} />
              <span className="chart-column-picker__label">{picked.label}</span>
            </>
          ) : (
            <span className="chart-column-picker__placeholder">{placeholder}</span>
          )}
        </button>
        {is_clearable && picked && (
          <button type="button" className="chart-column-picker__clear" aria-label={`Clear ${aria_label}`} onClick={() => onChange(null)}>
            <X size={14} />
          </button>
        )}
        <button type="button" className="chart-column-picker__chevron" tabIndex={-1} aria-hidden="true" onClick={() => setIsOpen((current) => !current)}>
          <ChevronDown size={16} />
        </button>
      </div>
      <BoardPopover anchor_el={button_ref.current} is_open={is_open} onClose={close} width={button_ref.current?.offsetWidth ?? 300} align="start">
        <div className="chart-column-picker__menu board-chrome-theme">
          {options.length > 6 && (
            <label className="chart-settings__search">
              <Search size={14} />
              <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" aria-label="Search columns" />
            </label>
          )}
          <ul role="listbox" aria-label={aria_label} className="chart-column-picker__list shell-scrollbar">
            {shown.map((option) => (
              <li key={option.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  onClick={() => {
                    onChange(option.value);
                    close();
                  }}
                >
                  <ChartColumnIcon option={option} />
                  <span className="chart-column-picker__label">{option.label}</span>
                  {option.value === value && <Check size={14} />}
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="chart-column-picker__empty">No columns found</li>}
          </ul>
        </div>
      </BoardPopover>
    </>
  );
};

export default ChartColumnPicker;
