import React from "react";
import type { DashboardChartType } from "@/types/dashboard";

const PURPLE = "#6c4fd8";
const BLUE = "#3c8ff5";
const ORANGE = "#fdab3d";
const SKY = "#8fd0ff";

/** A bar from the baseline (y 27) up to `top`, `width` wide. */
const bar = (x: number, top: number, color: string, width = 3) => <rect key={`${x}-${top}-${color}`} x={x} y={top} width={width} height={27 - top} rx={0.8} fill={color} />;

/** A stacked bar: segments from the baseline up, each `[height, color]`. */
const stack = (x: number, segments: [number, string][], width = 3) => {
  let y = 27;
  return segments.map(([height, color], index) => {
    y -= height;
    return <rect key={`${x}-${index}`} x={x} y={y} width={width} height={height} fill={color} />;
  });
};

/** A horizontal bar from the left edge (x 5), `length` long. */
const hbar = (y: number, length: number, color: string, start = 5) => <rect key={`${y}-${start}-${color}`} x={start} y={y} width={length} height={2.6} fill={color} />;

const line = (points: string, color: string, extra: React.SVGProps<SVGPathElement> = {}) => (
  <path d={points} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...extra} />
);

const ICONS: Record<DashboardChartType, React.ReactNode> = {
  pie: (
    <>
      <circle cx="16" cy="16" r="11" fill={BLUE} />
      <path d="M16 16 V5 A11 11 0 0 1 26.6 19 Z" fill={ORANGE} />
      <path d="M16 16 L26.6 19 A11 11 0 0 1 9 24.5 Z" fill={BLUE} />
      <path d="M16 16 L9 24.5 A11 11 0 0 1 16 5 Z" fill={PURPLE} />
    </>
  ),
  donut: (
    <>
      <circle cx="16" cy="16" r="9" fill="none" stroke={BLUE} strokeWidth="4.5" />
      <path d="M16 7 A9 9 0 0 1 24.8 18" fill="none" stroke={ORANGE} strokeWidth="4.5" />
      <path d="M8.2 20.5 A9 9 0 0 1 16 7" fill="none" stroke={PURPLE} strokeWidth="4.5" />
    </>
  ),
  bar: <>{[bar(7, 9, PURPLE), bar(12.5, 17, PURPLE), bar(18, 22, PURPLE), bar(23.5, 15, PURPLE)]}</>,
  stacked_bar: (
    <>
      {stack(7, [[6, PURPLE], [4, ORANGE], [5, BLUE]])}
      {stack(12.5, [[4, PURPLE], [3, BLUE]])}
      {stack(18, [[3, PURPLE], [2, ORANGE]])}
      {stack(23.5, [[5, PURPLE], [4, BLUE], [3, ORANGE]])}
    </>
  ),
  stacked_bar_100: (
    <>
      {stack(7, [[9, PURPLE], [6, ORANGE], [7, BLUE]])}
      {stack(12.5, [[6, PURPLE], [10, BLUE], [6, ORANGE]])}
      {stack(18, [[11, PURPLE], [5, ORANGE], [6, BLUE]])}
      {stack(23.5, [[7, PURPLE], [8, BLUE], [7, ORANGE]])}
    </>
  ),
  column: <>{[hbar(7, 20, PURPLE), hbar(12, 14, PURPLE), hbar(17, 18, PURPLE), hbar(22, 10, PURPLE)]}</>,
  stacked_column: (
    <>
      {[hbar(7, 8, PURPLE), hbar(7, 6, ORANGE, 13), hbar(7, 5, BLUE, 19)]}
      {[hbar(12, 6, PURPLE), hbar(12, 5, BLUE, 11)]}
      {[hbar(17, 9, PURPLE), hbar(17, 4, ORANGE, 14), hbar(17, 6, BLUE, 18)]}
      {[hbar(22, 5, PURPLE), hbar(22, 4, ORANGE, 10)]}
    </>
  ),
  stacked_column_100: (
    <>
      {[7, 12, 17, 22].map((y, index) => (
        <React.Fragment key={y}>
          {hbar(y, 8 + index, PURPLE)}
          {hbar(y, 7, ORANGE, 13 + index)}
          {hbar(y, 7 - index, BLUE, 20 + index)}
        </React.Fragment>
      ))}
    </>
  ),
  line: (
    <>
      {line("M4 9 L10 22 L15 14 L20 19 L28 6", BLUE)}
      {line("M4 15 L10 19 L16 22 L22 12 L28 10", PURPLE)}
    </>
  ),
  line_smooth: (
    <>
      {line("M4 9 C8 24 12 24 15 15 S22 18 28 7", BLUE)}
      {line("M4 16 C8 20 12 24 17 20 S24 12 28 11", PURPLE)}
    </>
  ),
  line_stepped: (
    <>
      {line("M4 18 H10 V12 H16 V16 H22 V8 H28", BLUE)}
      {line("M4 22 H10 V19 H16 V21 H22 V14 H28", PURPLE)}
    </>
  ),
  stacked_line: (
    <>
      {line("M4 13 L10 9 L16 12 L22 6 L28 8", BLUE)}
      {line("M4 19 L10 15 L16 18 L22 12 L28 14", PURPLE)}
      {line("M4 24 L10 21 L16 23 L22 19 L28 20", SKY)}
    </>
  ),
  stacked_line_100: (
    <>
      {line("M4 6 H28", ORANGE)}
      {line("M4 12 L10 10 L16 13 L22 9 L28 11", BLUE)}
      {line("M4 19 L10 16 L16 19 L22 15 L28 17", PURPLE)}
    </>
  ),
  area: (
    <>
      <path d="M4 16 L10 11 L15 17 L21 8 L28 6 V27 H4 Z" fill={PURPLE} opacity="0.35" />
      {line("M4 16 L10 11 L15 17 L21 8 L28 6", PURPLE)}
      {line("M4 20 L10 15 L16 21 L22 13 L28 9", BLUE, { opacity: 0.9 })}
    </>
  ),
  stacked_area: (
    <>
      <path d="M4 14 C9 10 12 16 17 12 S24 9 28 8 V27 H4 Z" fill={SKY} opacity="0.5" />
      <path d="M4 20 C9 16 12 21 17 18 S24 15 28 14 V27 H4 Z" fill={PURPLE} opacity="0.35" />
      {line("M4 14 C9 10 12 16 17 12 S24 9 28 8", BLUE)}
      {line("M4 20 C9 16 12 21 17 18 S24 15 28 14", PURPLE)}
    </>
  ),
  stacked_area_100: (
    <>
      <rect x="4" y="6" width="24" height="21" fill={ORANGE} opacity="0.25" />
      <path d="M4 12 C9 9 13 15 18 11 S25 9 28 10 V27 H4 Z" fill={SKY} opacity="0.5" />
      <path d="M4 19 C9 16 13 21 18 17 S25 15 28 16 V27 H4 Z" fill={PURPLE} opacity="0.35" />
      {line("M4 6 H28", ORANGE)}
      {line("M4 12 C9 9 13 15 18 11 S25 9 28 10", BLUE)}
      {line("M4 19 C9 16 13 21 18 17 S25 15 28 16", PURPLE)}
    </>
  ),
  bubble: (
    <>
      <circle cx="10" cy="15" r="3.4" fill={PURPLE} />
      <circle cx="16.5" cy="11.5" r="2.4" fill={PURPLE} />
      <circle cx="22" cy="17" r="4.6" fill={PURPLE} />
    </>
  ),
  funnel: (
    <>
      <path d="M8 9 L14 15 V27 H8 Z" fill={BLUE} opacity="0.25" />
      <path d="M14 15 L20 19 V27 H14 Z" fill={BLUE} opacity="0.25" />
      {bar(5, 9, BLUE, 3.4)}
      {bar(13, 15, BLUE, 3.4)}
      {bar(19.5, 19, BLUE, 3.4)}
      {bar(25, 21, "#00c875", 3.4)}
    </>
  ),
};

/** A chart type's thumbnail in the "Chart type" gallery, drawn like monday's. */
const ChartTypeIcon: React.FC<{ type: DashboardChartType; size?: number }> = ({ type, size = 32 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    {ICONS[type]}
  </svg>
);

export default ChartTypeIcon;
