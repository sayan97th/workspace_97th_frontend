import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ChartResult, FunnelResult } from "@/components/dashboard/widgets/widgetData";
import { buildChartSvg, chartTable, exportChartCsv, exportChartSvg, funnelTable, printChart } from "@/components/board/chart/chartExport";

const chart_result = (overrides: Partial<ChartResult> = {}): ChartResult => ({
  categories: [
    { key: "done", label: "Done", color: "#00c875", base_label: "Done", base_color: "#00c875" },
    { key: "stuck", label: "Stuck", color: "#e2445c", base_label: "Stuck", base_color: "#e2445c" },
  ],
  series: [
    { key: "number:estimate:0", name: "Estimate", color: "#579bfc", data: [30, 5], total: 35 },
    { key: "number:actual:1", name: "Actual", color: "#fdab3d", data: [33, null], total: 33 },
  ],
  total: 35,
  x_label: "Status",
  y_label: "Sum",
  is_multi_measure: true,
  item_count: 3,
  items: [],
  has_split: false,
  placements: [],
  ...overrides,
});

const funnel_result: FunnelResult = {
  stages: [
    { key: "new", label: "New", color: "#c4c4c4", value: 5, item_count: 5, percent_of_previous: null },
    { key: "won", label: "Won", color: "#00c875", value: 1, item_count: 1, percent_of_previous: 20 },
  ],
  labels: [],
  conversion: 20,
  column_label: "Stage",
  y_label: "Count",
  aggregate: "count",
  item_count: 5,
  items: [],
  stage_items: {},
};

type Download = { href: string; download: string };

let downloads: Download[] = [];
let blobs: Blob[] = [];

beforeEach(() => {
  downloads = [];
  blobs = [];
  vi.useFakeTimers();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ href: this.getAttribute("href") ?? "", download: this.download });
  });
  URL.createObjectURL = vi.fn((blob: Blob) => {
    blobs.push(blob);
    return `blob:chart-${blobs.length}`;
  });
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** A chart card the way Apex leaves it on screen: an svg with its own size. */
const chartCanvas = (inner = '<rect width="10" height="10" fill="#579bfc"></rect>') => {
  const canvas = document.createElement("div");
  canvas.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">${inner}</svg>`;
  document.body.appendChild(canvas);
  const svg = canvas.querySelector("svg")!;
  svg.getBoundingClientRect = () => ({ width: 400, height: 200, top: 0, left: 0, right: 400, bottom: 200, x: 0, y: 0, toJSON: () => ({}) });
  return canvas;
};

/** jsdom's serializer writes `xmlns` twice (browsers write it once), so the markup is read with the lenient HTML parser. */
const parseSvg = (markup: string) => {
  const holder = document.createElement("div");
  holder.innerHTML = markup;
  return holder.firstElementChild!;
};

describe("the rows behind a chart", () => {
  test("one row per category and one column per series, an empty bar stays empty", () => {
    expect(chartTable(chart_result())).toEqual({
      headers: ["Status", "Estimate", "Actual"],
      rows: [
        ["Done", 30, 33],
        ["Stuck", 5, null],
      ],
    });
  });

  test("a series shorter than the categories leaves the missing cells empty", () => {
    const result = chart_result({ series: [{ key: "count", name: "Count", color: "#579bfc", data: [4], total: 4 }] });
    expect(chartTable(result).rows).toEqual([
      ["Done", 4],
      ["Stuck", null],
    ]);
  });

  test("a funnel lists each stage, its value, items and the share of the stage before", () => {
    expect(funnelTable(funnel_result)).toEqual({
      headers: ["Stage", "Count", "Items", "From previous stage"],
      rows: [
        ["New", 5, 5, null],
        ["Won", 1, 1, "20%"],
      ],
    });
    expect(funnelTable({ ...funnel_result, column_label: null }).headers[0]).toBe("Stage");
  });
});

describe("CSV export", () => {
  test("downloads a CSV named after the chart, with a BOM, quoted cells and CRLF rows", async () => {
    exportChartCsv({ headers: ["Owner", "Hours"], rows: [["Stone, Jamie", 10], ['The "big" one', null], ["Line\nbreak", 2.5]] }, "Team: workload?");

    expect(downloads).toEqual([{ href: "blob:chart-1", download: "Team  workload.csv" }]);
    expect(blobs[0].type).toBe("text/csv;charset=utf-8");
    // `Blob.text()` drops a leading BOM while decoding, so the raw bytes are read.
    const bytes = new Uint8Array(await blobs[0].arrayBuffer());
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes.slice(3))).toBe(['Owner,Hours', '"Stone, Jamie",10', '"The ""big"" one",', '"Line\nbreak",2.5'].join("\r\n"));

    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:chart-1");
  });

  test("a name made only of forbidden characters falls back to chart", () => {
    exportChartCsv({ headers: [], rows: [] }, '/\\:*?"<>|');
    expect(downloads[0].download).toBe("chart.csv");
  });
});

describe("chart picture", () => {
  test("nothing to draw without an svg on the canvas", () => {
    const empty = document.createElement("div");
    expect(buildChartSvg(empty, "Workload", [])).toBeNull();
    expect(exportChartSvg(empty, "Workload", [])).toBe(false);
    expect(printChart(empty, "Workload", [])).toBe(false);
    expect(downloads).toEqual([]);
  });

  test("the picture adds a title on top and keeps the chart at its screen size", () => {
    const svg = buildChartSvg(chartCanvas(), "Workload", [])!;

    // 20px padding each side, 44px header, no legend, 20px bottom padding.
    expect(svg.width).toBe(440);
    expect(svg.height).toBe(264);
    const root = parseSvg(svg.markup);
    expect(root.getAttribute("viewBox")).toBe("0 0 440 264");
    expect(root.querySelector("text")?.textContent).toBe("Workload");
    const chart = root.querySelector("svg")!;
    expect(chart.getAttribute("x")).toBe("20");
    expect(chart.getAttribute("y")).toBe("44");
    expect(chart.querySelector("rect")?.getAttribute("style")).toContain("fill:");
  });

  test("legend entries get a dot in their color and wrap to new rows", () => {
    const legend = Array.from({ length: 6 }, (_, index) => ({ label: `Designer number ${index + 1}`, color: `#00000${index}` }));
    const svg = buildChartSvg(chartCanvas(), "Workload", legend)!;
    const root = parseSvg(svg.markup);

    const dots = Array.from(root.querySelectorAll(":scope > circle"));
    expect(dots.map((dot) => dot.getAttribute("fill"))).toEqual(legend.map((entry) => entry.color));
    const rows = new Set(dots.map((dot) => dot.getAttribute("cy")));
    expect(rows.size).toBeGreaterThan(1);
    // Each legend row adds 22px, plus 12px above the first.
    expect(svg.height).toBe(264 + rows.size * 22 + 12);
  });

  test("HTML labels become svg text and Apex's own legend is dropped", () => {
    const canvas = chartCanvas(
      '<foreignObject x="0" y="0" width="100" height="20"><div>A very long category label that will not fit</div></foreignObject>' +
        '<foreignObject x="0" y="40" width="100" height="20"><div class="apexcharts-legend">Legend</div></foreignObject>' +
        '<foreignObject x="0" y="80" width="100" height="20"><div>   </div></foreignObject>'
    );
    const root = parseSvg(buildChartSvg(canvas, "Workload", [])!.markup);
    const chart = root.querySelector("svg")!;

    expect(chart.querySelectorAll("foreignObject")).toHaveLength(0);
    const labels = Array.from(chart.querySelectorAll("text")).map((node) => node.textContent);
    expect(labels).toEqual(["A very long category label ..."]);
    expect(chart.querySelector("text")?.getAttribute("x")).toBe("50");
  });

  test("SVG export downloads the picture named after the chart", async () => {
    expect(exportChartSvg(chartCanvas(), "Q4 / Sales", [])).toBe(true);

    expect(downloads).toEqual([{ href: "blob:chart-1", download: "Q4   Sales.svg" }]);
    expect(blobs[0].type).toBe("image/svg+xml;charset=utf-8");
    expect(await blobs[0].text()).toContain("Q4 / Sales");
  });

  test("print opens the picture alone in a hidden frame and removes it afterwards", () => {
    expect(printChart(chartCanvas(), "<Workload>", [])).toBe(true);

    const frame = document.querySelector("iframe")!;
    expect(frame.getAttribute("aria-hidden")).toBe("true");
    expect(frame.contentDocument?.title).toBe("<Workload>");
    expect(frame.contentDocument?.body.querySelector("svg")).not.toBeNull();

    const print = vi.fn();
    Object.defineProperty(frame.contentWindow!, "print", { value: print, configurable: true });
    vi.advanceTimersByTime(150);
    expect(print).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(document.querySelector("iframe")).toBeNull();
  });
});
