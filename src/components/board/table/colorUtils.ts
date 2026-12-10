import type { CSSProperties } from "react";
import type { StatusDef } from "./types";

/** Text on a Status cell and on every Label, Dropdown and Tags pill: white, like monday.com labels. */
export const OPTION_LABEL_INK = "#ffffff";

/** Fill behind an empty Status, Label or Mirror cell: Tonk's slate, halfway to white, so it reads as "not set" next to real labels. */
export const EMPTY_LABEL_COLOR = "#bfc4c4";

/** Fill for an option that has no color of its own, Tonk's slate gray. */
export const DEFAULT_OPTION_COLOR = "#7e8889";

/** A stored option color as `#rrggbb` (short `#rgb` expanded), or the default gray when it is missing or not a hex. */
function normalizeOptionColor(color: string | null | undefined): string {
  const value = String(color ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  if (/^#[0-9a-f]{3}$/i.test(value)) return `#${value.slice(1).split("").map((digit) => digit + digit).join("")}`;
  return DEFAULT_OPTION_COLOR;
}

/**
 * CSS variables for a Label or Dropdown pill painted in the option's exact color, like monday.com labels.
 * `--option-pill-color` is the fill as chosen (a brand color stays that color) and `--option-pill-ink` is
 * {@link OPTION_LABEL_INK}, the same white the Status column uses, so pills and Status cells read alike.
 */
export function optionPillVars(color: string | null | undefined): CSSProperties {
  const fill = normalizeOptionColor(color);
  return { "--option-pill-color": fill, "--option-pill-ink": OPTION_LABEL_INK } as CSSProperties;
}

/**
 * Looks up a status/label/dropdown/tags option by its stored value. Real
 * (API-backed) columns store an option's `id`; the mock demo data instead
 * stores its `label` text directly, so `findDef` tries both — matching by id
 * first keeps a real board correct even if a label happens to collide with
 * another option's id.
 */
export function findDef(defs: StatusDef[], value: string): StatusDef | undefined {
  return defs.find((d) => d.id === value) ?? defs.find((d) => d.label === value);
}

/** Lightens a hex color toward white by `mix` (0..1). Mirrors the design's tint formula. */
export function tintOf(hex: string, mix = 0.72): string {
  const h = String(hex || "").replace("#", "");
  if (h.length !== 6) return "#a9cde8";
  const channel = (offset: number) => {
    const v = parseInt(h.slice(offset, offset + 2), 16);
    const out = Math.round(v + (255 - v) * mix);
    return (out < 16 ? "0" : "") + out.toString(16);
  };
  return "#" + channel(0) + channel(2) + channel(4);
}

/** Picks a readable foreground (white or Tonk's charcoal) against a background hex. Labels never use it, they are always {@link OPTION_LABEL_INK}. */
export function contrastFg(hex: string): string {
  const h = String(hex || "").replace("#", "");
  if (h.length !== 6) return "#ffffff";
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? "#2b3c40" : "#ffffff";
}

export function pillColors(color: string) {
  return { fg: color || "#7e8889", bd: tintOf(color || "#7e8889", 0.66), bg: tintOf(color || "#7e8889", 0.93) };
}

/**
 * A set Timeline pill's fill, monday style: the elapsed share of the range in the group color,
 * the time still ahead in a dark track. A range fully in the past is all group color.
 */
export function timelineFillBackground(color: string, elapsed_ratio: number): string {
  if (elapsed_ratio >= 1) return color;
  const elapsed_percent = `${Math.round(elapsed_ratio * 1000) / 10}%`;
  return `linear-gradient(to right, ${color} ${elapsed_percent}, var(--color-boardtree-timeline-rest) ${elapsed_percent})`;
}

/**
 * Background for a row or cell painted by Conditional coloring: the rule's color mixed into the board surface, like
 * monday's soft fills, so cell text stays readable and dark mode gets a dimmed tone instead of a bright block.
 * Hovering strengthens the tint a little, as an unpainted row darkens on hover.
 */
export function conditionalColorFill(color: string, is_hovered = false): string {
  return `color-mix(in srgb, ${color} ${is_hovered ? 60 : 45}%, var(--color-boardtree-surface))`;
}
