import type { ChartResult, FunnelResult } from "@/components/dashboard/widgets/widgetData";

/**
 * Chart exports (PNG, SVG, CSV, Print), like the "..." menu of monday's chart. The picture
 * comes from the chart on screen: its SVG is copied with every computed color and font
 * written inline (the board tokens are CSS variables, which a file on its own cannot read),
 * HTML parts inside it (Apex's legend, wrapped labels) become plain SVG text, and a title and
 * legend are drawn on top, so the file looks like the chart without the app around it.
 */

export type ChartTable = { headers: string[]; rows: (string | number | null)[][] };

export type ChartLegendEntry = { label: string; color: string };

const SVG_NS = "http://www.w3.org/2000/svg";
const STYLE_PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "opacity", "font-family", "font-size", "font-weight", "display", "visibility"];
const HEADER_HEIGHT = 44;
const LEGEND_ROW_HEIGHT = 22;
const PADDING = 20;

/** The rows behind the chart: one per category, one column per series. */
export const chartTable = (result: ChartResult): ChartTable => ({
  headers: [result.x_label, ...result.series.map((entry) => entry.name)],
  rows: result.categories.map((category, index) => [category.label, ...result.series.map((entry) => entry.data[index] ?? null)]),
});

/** The rows behind a funnel: each stage, its value, its items and the share of the stage before. */
export const funnelTable = (result: FunnelResult): ChartTable => ({
  headers: [result.column_label ?? "Stage", result.y_label, "Items", "From previous stage"],
  rows: result.stages.map((stage) => [stage.label, stage.value, stage.item_count, stage.percent_of_previous === null ? null : `${stage.percent_of_previous}%`]),
});

const csvCell = (value: string | number | null): string => {
  if (value === null) return "";
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const safeFileName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "chart";

const download = (url: string, file_name: string) => {
  const link = document.createElement("a");
  link.href = url;
  link.download = file_name;
  document.body.appendChild(link);
  link.click();
  link.remove();
};

export const exportChartCsv = (table: ChartTable, name: string) => {
  const lines = [table.headers, ...table.rows].map((row) => row.map(csvCell).join(","));
  // The BOM keeps accents right when the file opens in Excel.
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  download(url, `${safeFileName(name)}.csv`);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Writes the computed styles of `source` and its children onto the matching nodes of `target`. */
const inlineStyles = (source: Element, target: Element) => {
  const computed = window.getComputedStyle(source);
  const declarations = STYLE_PROPS.map((prop) => `${prop}:${computed.getPropertyValue(prop)}`).join(";");
  target.setAttribute("style", `${target.getAttribute("style") ?? ""};${declarations}`);
  const source_children = Array.from(source.children);
  const target_children = Array.from(target.children);
  source_children.forEach((child, index) => {
    if (target_children[index]) inlineStyles(child, target_children[index]);
  });
};

/** Swaps HTML inside the SVG for SVG text. Apex's legend is dropped, the export draws its own. */
const flattenForeignObjects = (source: SVGSVGElement, clone: SVGSVGElement) => {
  const sources = Array.from(source.querySelectorAll("foreignObject"));
  const clones = Array.from(clone.querySelectorAll("foreignObject"));
  clones.forEach((node, index) => {
    const original = sources[index];
    const text_content = original?.textContent?.trim() ?? "";
    if (!original || !text_content || original.querySelector(".apexcharts-legend")) {
      node.remove();
      return;
    }
    const inner = original.firstElementChild ?? original;
    const computed = window.getComputedStyle(inner);
    const x = Number(node.getAttribute("x") ?? 0);
    const y = Number(node.getAttribute("y") ?? 0);
    const width = Number(node.getAttribute("width") ?? 0);
    const text = document.createElementNS(SVG_NS, "text");
    text.setAttribute("x", String(x + width / 2));
    text.setAttribute("y", String(y + 14));
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("style", `fill:${computed.color};font-family:${computed.fontFamily};font-size:${computed.fontSize};font-weight:${computed.fontWeight}`);
    text.textContent = text_content.length > 28 ? `${text_content.slice(0, 27)}...` : text_content;
    node.replaceWith(text);
  });
};

const textNode = (content: string, x: number, y: number, style: string) => {
  const text = document.createElementNS(SVG_NS, "text");
  text.setAttribute("x", String(x));
  text.setAttribute("y", String(y));
  text.setAttribute("style", style);
  text.textContent = content;
  return text;
};

/** The legend rows: entries flow left to right and wrap to the width. */
const legendLayout = (entries: ChartLegendEntry[], width: number) => {
  const positions: { entry: ChartLegendEntry; x: number; row: number }[] = [];
  let x = PADDING;
  let row = 0;
  entries.forEach((entry) => {
    const entry_width = 22 + entry.label.length * 7 + 18;
    if (x + entry_width > width - PADDING && x > PADDING) {
      row += 1;
      x = PADDING;
    }
    positions.push({ entry, x, row });
    x += entry_width;
  });
  return { positions, rows: entries.length > 0 ? row + 1 : 0 };
};

/** The chart on screen as a standalone SVG document, with a title and legend. */
export const buildChartSvg = (canvas: HTMLElement, title: string, legend: ChartLegendEntry[]): { markup: string; width: number; height: number } | null => {
  const source = canvas.querySelector("svg");
  if (!source) return null;
  const box = source.getBoundingClientRect();
  const chart_width = Math.round(box.width);
  const chart_height = Math.round(box.height);
  const width = chart_width + PADDING * 2;
  const { positions, rows } = legendLayout(legend, width);
  const legend_height = rows * LEGEND_ROW_HEIGHT + (rows > 0 ? 12 : 0);
  const height = HEADER_HEIGHT + chart_height + legend_height + PADDING;

  const clone = source.cloneNode(true) as SVGSVGElement;
  inlineStyles(source, clone);
  flattenForeignObjects(source, clone);
  clone.setAttribute("x", String(PADDING));
  clone.setAttribute("y", String(HEADER_HEIGHT));
  clone.setAttribute("width", String(chart_width));
  clone.setAttribute("height", String(chart_height));

  const root_style = window.getComputedStyle(canvas);
  const ink = root_style.color || "#323338";
  const font = root_style.fontFamily || "sans-serif";
  const background = window.getComputedStyle(document.body).backgroundColor || "#ffffff";

  const root = document.createElementNS(SVG_NS, "svg");
  root.setAttribute("xmlns", SVG_NS);
  root.setAttribute("width", String(width));
  root.setAttribute("height", String(height));
  root.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const fill = document.createElementNS(SVG_NS, "rect");
  fill.setAttribute("width", "100%");
  fill.setAttribute("height", "100%");
  fill.setAttribute("fill", background === "rgba(0, 0, 0, 0)" ? "#ffffff" : background);
  root.appendChild(fill);
  root.appendChild(textNode(title, PADDING, 30, `fill:${ink};font-family:${font};font-size:17px;font-weight:600`));
  root.appendChild(clone);

  positions.forEach(({ entry, x, row }) => {
    const y = HEADER_HEIGHT + chart_height + 12 + row * LEGEND_ROW_HEIGHT;
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", String(x + 5));
    dot.setAttribute("cy", String(y + 6));
    dot.setAttribute("r", "5");
    dot.setAttribute("fill", entry.color);
    root.appendChild(dot);
    root.appendChild(textNode(entry.label, x + 16, y + 10, `fill:${ink};font-family:${font};font-size:12.5px`));
  });

  return { markup: new XMLSerializer().serializeToString(root), width, height };
};

const svgDataUrl = (markup: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;

export const exportChartSvg = (canvas: HTMLElement, name: string, legend: ChartLegendEntry[]): boolean => {
  const svg = buildChartSvg(canvas, name, legend);
  if (!svg) return false;
  const url = URL.createObjectURL(new Blob([svg.markup], { type: "image/svg+xml;charset=utf-8" }));
  download(url, `${safeFileName(name)}.svg`);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
};

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });

/** PNG at twice the screen size, so it stays sharp in slides and documents. */
export const exportChartPng = async (canvas: HTMLElement, name: string, legend: ChartLegendEntry[]): Promise<boolean> => {
  const svg = buildChartSvg(canvas, name, legend);
  if (!svg) return false;
  const image = await loadImage(svgDataUrl(svg.markup));
  const scale = 2;
  const surface = document.createElement("canvas");
  surface.width = svg.width * scale;
  surface.height = svg.height * scale;
  const context = surface.getContext("2d");
  if (!context) return false;
  context.scale(scale, scale);
  context.drawImage(image, 0, 0, svg.width, svg.height);
  download(surface.toDataURL("image/png"), `${safeFileName(name)}.png`);
  return true;
};

/** Opens the chart alone in a print window. */
export const printChart = (canvas: HTMLElement, name: string, legend: ChartLegendEntry[]): boolean => {
  const svg = buildChartSvg(canvas, name, legend);
  if (!svg) return false;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) {
    frame.remove();
    return false;
  }
  doc.open();
  doc.write(
    `<!doctype html><html><head><title>${name.replace(/</g, "&lt;")}</title><style>@page{margin:12mm}body{margin:0;display:flex;justify-content:center}svg{max-width:100%;height:auto}</style></head><body>${svg.markup}</body></html>`
  );
  doc.close();
  window.setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => frame.remove(), 1000);
  }, 150);
  return true;
};
