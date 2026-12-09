import { getTodayIso } from "@/components/board/toolbar/filterEngine";
import type {
  DashboardAggregate,
  DashboardBenchmarkLine,
  DashboardBoardFilter,
  DashboardChartType,
  DashboardChartSeriesSetting,
  DashboardChartSort,
  DashboardColorBy,
  DashboardDataBoard,
  DashboardDataColumn,
  DashboardDataFile,
  DashboardDataItem,
  DashboardDataOption,
  DashboardDataPerson,
  DashboardDateBucket,
  DashboardFunnelColorMode,
  DashboardWidgetData,
  DashboardWidgetSettings,
} from "@/types/dashboard";
import { boardFilterModel, boardFilterMatcher } from "../filter/dashboardFilter";

/**
 * Turns the connected boards' data (`GET /api/dashboards/{id}/widget-data`) into what each
 * widget draws. Everything runs on the device, so a widget redraws at once when its settings
 * or the dashboard filter change.
 *
 * Built for big boards (30,000+ items): every lookup an item makes is a map read (options,
 * wrapped items are indexed once per payload), and `buildChart`/`buildFunnel` results are
 * memoized per payload, settings and filter, so the widget card, its full screen view and the
 * settings panel share one computation instead of each running their own.
 *
 * Columns are merged across boards by type and name, like monday.com does on a multi board
 * widget: a "Status" status column on two boards is one "Status" dimension, and their labels
 * are merged by name.
 */

export const GROUP_DIMENSION = "__group__";
export const BOARD_DIMENSION = "__board__";
/** "Choose groups" entry that follows whichever group is first on the board, like monday's "Top group". */
export const TOP_GROUP = "__top__";
export const NONE_KEY = "__none__";
const NONE_COLOR = "#c4c4c4";
const DONE_COLOR = "#00c875";

/** Column types each widget setting offers. */
export const DIMENSION_TYPES = ["status", "label", "dropdown", "people", "date", "timeline", "checkbox"];
/** Columns the Y axis can add up. A Vote column counts its votes. */
export const NUMBER_TYPES = ["number", "rating", "vote"];
export const STATUS_TYPES = ["status", "label"];
export const DATE_TYPES = ["date", "timeline"];

/** Palette for people, dates and boards, which have no color of their own. */
const SERIES_PALETTE = ["#579bfc", "#ff642e", "#00c875", "#fdab3d", "#e2445c", "#a25ddc", "#037f4c", "#ff158a", "#66ccff", "#784bd1"];

export type WidgetItem = DashboardDataItem & { board: DashboardDataBoard };

// ── Subitems ─────────────────────────────────────────────────────────────────

/** X-axis keys of subitem columns start with this, monday's "Subitems of <board>" picker. */
export const SUBITEM_PREFIX = "subitem:";

/** True when the chart's X-axis is a subitem column: the chart then counts subitems. */
export const isSubitemAxis = (x_axis: string | null | undefined): boolean => typeof x_axis === "string" && x_axis.startsWith(SUBITEM_PREFIX);

const subitem_board_cache = new WeakMap<DashboardDataBoard, DashboardDataBoard>();

/**
 * A board as its subitems see it: the subitem columns and the subitems in place of the items.
 * The same object every time for one board, so the caches below keep working on it.
 */
export const subitemBoard = (board: DashboardDataBoard): DashboardDataBoard => {
  const cached = subitem_board_cache.get(board);
  if (cached) return cached;
  const level: DashboardDataBoard = { ...board, columns: board.subitem_columns ?? [], items: board.subitems ?? [] };
  subitem_board_cache.set(board, level);
  return level;
};

// ── Indexes (built once per payload) ─────────────────────────────────────────

const widget_items_cache = new WeakMap<DashboardDataBoard, WidgetItem[]>();

/** A board's items, each tied to its board. Built once per board: filtering never copies 30,000 items again. */
export const widgetItemsOf = (board: DashboardDataBoard): WidgetItem[] => {
  const cached = widget_items_cache.get(board);
  if (cached) return cached;
  const items = board.items.map((item) => ({ ...item, board }));
  widget_items_cache.set(board, items);
  return items;
};

const option_index_cache = new WeakMap<DashboardDataBoard, Map<string, Map<string, DashboardDataOption>>>();

/** Column id to option id to option, for one board. */
const optionIndex = (board: DashboardDataBoard): Map<string, Map<string, DashboardDataOption>> => {
  const cached = option_index_cache.get(board);
  if (cached) return cached;
  const index = new Map(board.columns.map((column) => [column.id, new Map(column.options.map((option) => [option.id, option]))]));
  option_index_cache.set(board, index);
  return index;
};

/**
 * The level a chart reads. Filters and "Groups" always run on the items; with a subitem X-axis
 * the subitems of the items left are charted, on their own columns.
 */
export const chartLevel = (
  boards: DashboardDataBoard[],
  settings: DashboardWidgetSettings
): { boards: DashboardDataBoard[]; x_axis: string | null | undefined; is_subitems: boolean } => {
  if (!isSubitemAxis(settings.x_axis)) return { boards, x_axis: settings.x_axis, is_subitems: false };
  return { boards: boards.map(subitemBoard), x_axis: settings.x_axis!.slice(SUBITEM_PREFIX.length), is_subitems: true };
};

/** The subitems of `items`, each on its board's subitem level. */
const subitemsOf = (items: WidgetItem[], level_boards: DashboardDataBoard[]): WidgetItem[] => {
  const parent_ids = new Set(items.map((item) => `${item.board.id}:${item.id}`));
  return level_boards.flatMap((board) =>
    widgetItemsOf(board).filter((subitem) => "parent_id" in subitem && parent_ids.has(`${board.id}:${subitem.parent_id}`))
  );
};

export type MergedColumn = {
  key: string;
  label: string;
  type: string;
  /** Board id to that board's column id. */
  ids_by_board: Map<number, string>;
};

export type WidgetFilter = {
  search_query: string;
  person_ids: string[];
  /** Each connected board's Quick and Advanced filters, from the dashboard "Filter" panel. */
  board_filters: Record<string, DashboardBoardFilter>;
  /** Resolves "Me" in Advanced filters rules. */
  current_person_id: string | null;
};

export const columnKey = (column: Pick<DashboardDataColumn, "type" | "label">): string =>
  `${column.type}:${column.label.trim().toLowerCase()}`;

/** Boards the widget reads: the ones it picked that are still connected, or all of them. */
export const widgetBoards = (data: DashboardWidgetData, settings: DashboardWidgetSettings): DashboardDataBoard[] => {
  const picked = settings.board_ids ?? [];
  if (picked.length === 0) return data.boards;
  const chosen = data.boards.filter((board) => picked.includes(board.id));
  return chosen.length > 0 ? chosen : data.boards;
};

/** Every column of `boards`, merged by type and name, optionally only of `types`. */
export const mergedColumns = (boards: DashboardDataBoard[], types?: string[]): MergedColumn[] => {
  const by_key = new Map<string, MergedColumn>();
  boards.forEach((board) =>
    board.columns.forEach((column) => {
      if (types && !types.includes(column.type)) return;
      const key = columnKey(column);
      const merged = by_key.get(key) ?? { key, label: column.label, type: column.type, ids_by_board: new Map() };
      if (!merged.ids_by_board.has(board.id)) merged.ids_by_board.set(board.id, column.id);
      by_key.set(key, merged);
    })
  );
  return Array.from(by_key.values());
};

const findColumn = (boards: DashboardDataBoard[], key: string | null | undefined, types: string[]): MergedColumn | null => {
  const columns = mergedColumns(boards, types);
  return columns.find((column) => column.key === key) ?? null;
};

/**
 * The column a setting points at, or when it is unset or gone, the first column of the
 * earliest type in `types` (so `["timeline", "date"]` prefers a timeline).
 */
export const resolveColumn = (boards: DashboardDataBoard[], key: string | null | undefined, types: string[]): MergedColumn | null => {
  const chosen = findColumn(boards, key, types);
  if (chosen) return chosen;
  const columns = mergedColumns(boards, types);
  for (const type of types) {
    const match = columns.find((column) => column.type === type);
    if (match) return match;
  }
  return null;
};

export const itemValue = (item: WidgetItem, column: MergedColumn | null): unknown => {
  if (!column) return undefined;
  const column_id = column.ids_by_board.get(item.board.id);
  return column_id === undefined ? undefined : item.values[column_id];
};

/** Items of `board` that pass the "Type to filter" text and the People filter, the rest of the dashboard filter aside. */
export const searchedItems = (board: DashboardDataBoard, filter: Pick<WidgetFilter, "search_query" | "person_ids">): WidgetItem[] => {
  const query = filter.search_query.trim().toLowerCase();
  const person_ids = filter.person_ids;
  const items = widgetItemsOf(board);
  if (!query && person_ids.length === 0) return items;
  const people_column_ids = board.columns.filter((column) => column.type === "people").map((column) => column.id);
  const text_column_ids = board.columns.filter((column) => column.type === "text").map((column) => column.id);

  const picked_people = new Set(person_ids.map(String));
  return items.filter((item) => {
    if (query) {
      const in_name = item.name.toLowerCase().includes(query);
      const in_text = text_column_ids.some((id) => String(item.values[id] ?? "").toLowerCase().includes(query));
      if (!in_name && !in_text) return false;
    }
    if (person_ids.length > 0) {
      const assigned = people_column_ids.flatMap((id) => (Array.isArray(item.values[id]) ? (item.values[id] as string[]) : []));
      if (!assigned.some((id) => picked_people.has(String(id)))) return false;
    }
    return true;
  });
};

/**
 * Items of `boards` that pass the dashboard filter: item name text, people on any People
 * column, and each board's own Quick and Advanced filters (`filter/dashboardFilter.ts`).
 */
export const filteredItems = (boards: DashboardDataBoard[], filter: WidgetFilter, people: DashboardDataPerson[] = []): WidgetItem[] => {
  const context = { today: getTodayIso(), current_person_id: filter.current_person_id };

  return boards.flatMap((board) => {
    const matcher = boardFilterMatcher(boardFilterModel(board, people), filter.board_filters[String(board.id)], context);
    const items = searchedItems(board, filter);
    return matcher ? items.filter(matcher) : items;
  });
};

// ── Dates ────────────────────────────────────────────────────────────────────

/** `YYYY-MM-DD` from a stored date (which may carry a time). */
export const toDateKey = (raw: unknown): string | null => {
  if (typeof raw !== "string" || raw.length < 10) return null;
  const key = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
};

export const parseDateKey = (key: string): Date => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
};

export const formatDateKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Start and end of a date or timeline value, as date keys. */
export const dateRange = (raw: unknown): { start: string; end: string } | null => {
  if (raw && typeof raw === "object" && "start" in raw) {
    const range = raw as { start?: unknown; end?: unknown };
    const start = toDateKey(range.start);
    const end = toDateKey(range.end) ?? start;
    return start && end ? (start <= end ? { start, end } : { start: end, end: start }) : null;
  }
  const single = toDateKey(raw);
  return single ? { start: single, end: single } : null;
};

/** Weeks start on Monday, the same convention as the board filters ("This week"). */
const bucketDate = (key: string, bucket: DashboardDateBucket): string => {
  if (bucket === "month") return key.slice(0, 7);
  if (bucket === "day") return key;
  const date = parseDateKey(key);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return formatDateKey(date);
};

const bucketLabel = (key: string, bucket: DashboardDateBucket): string => {
  if (bucket === "day") return parseDateKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  if (bucket === "month") {
    const [year, month] = key.split("-").map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: "short", year: "numeric" });
  }
  return `Week of ${parseDateKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
};

// ── Buckets (chart axis, split, colors) ──────────────────────────────────────

export type Bucket = { key: string; label: string; color: string };

type DimensionContext = {
  boards: DashboardDataBoard[];
  people_by_id: Map<string, DashboardDataPerson>;
  date_bucket: DashboardDateBucket;
};

/** The bucket keys an item falls in for a dimension. People and dropdowns can fan out to several. */
const dimensionKeys = (item: WidgetItem, dimension: string, column: MergedColumn | null, context: DimensionContext): string[] => {
  if (dimension === GROUP_DIMENSION) return [`${item.board.id}:${item.group_id}`];
  if (dimension === BOARD_DIMENSION) return [String(item.board.id)];
  if (!column) return [NONE_KEY];

  const raw = itemValue(item, column);
  switch (column.type) {
    case "status":
    case "label": {
      if (raw === undefined || raw === null || raw === "") return [NONE_KEY];
      const option = optionOf(item, column, String(raw));
      return [option ? option.label.trim().toLowerCase() : NONE_KEY];
    }
    case "dropdown":
      if (!Array.isArray(raw) || raw.length === 0) return [NONE_KEY];
      return raw.map((id) => optionOf(item, column, String(id))?.label.trim().toLowerCase() ?? NONE_KEY);
    case "people":
      return Array.isArray(raw) && raw.length > 0 ? raw.map(String) : [NONE_KEY];
    case "checkbox":
      return [raw === true || raw === "true" ? "true" : "false"];
    case "date":
    case "timeline": {
      const range = dateRange(raw);
      return range ? [bucketDate(range.start, context.date_bucket)] : [NONE_KEY];
    }
    default:
      return [NONE_KEY];
  }
};

const optionOf = (item: WidgetItem, column: MergedColumn, option_id: string): DashboardDataOption | null => {
  const column_id = column.ids_by_board.get(item.board.id);
  if (column_id === undefined) return null;
  return optionIndex(item.board).get(column_id)?.get(option_id) ?? null;
};

/** Label and color of a bucket key, with options merged by label across boards. */
const describeBucket = (key: string, dimension: string, column: MergedColumn | null, context: DimensionContext, index: number): Bucket => {
  if (key === NONE_KEY) return { key, label: "No value", color: NONE_COLOR };
  const fallback = SERIES_PALETTE[index % SERIES_PALETTE.length];

  if (dimension === GROUP_DIMENSION) {
    const [board_id, group_id] = key.split(":").map(Number);
    const board = context.boards.find((entry) => entry.id === board_id);
    const group = board?.groups.find((entry) => entry.id === group_id);
    const label = group ? (context.boards.length > 1 ? `${group.name} (${board?.label})` : group.name) : "Deleted group";
    return { key, label, color: group?.color || fallback };
  }
  if (dimension === BOARD_DIMENSION) {
    return { key, label: context.boards.find((board) => String(board.id) === key)?.label ?? "Board", color: fallback };
  }
  if (!column) return { key, label: key, color: fallback };

  switch (column.type) {
    case "status":
    case "label":
    case "dropdown": {
      for (const board of context.boards) {
        const board_column = board.columns.find((entry) => entry.id === column.ids_by_board.get(board.id));
        const option = board_column?.options.find((entry) => entry.label.trim().toLowerCase() === key);
        if (option) return { key, label: option.label || "Unlabeled", color: option.color || fallback };
      }
      return { key, label: key, color: fallback };
    }
    case "people":
      return { key, label: context.people_by_id.get(key)?.full_name ?? "Unknown member", color: fallback };
    case "checkbox":
      return key === "true" ? { key, label: "Checked", color: DONE_COLOR } : { key, label: "Unchecked", color: NONE_COLOR };
    case "date":
    case "timeline":
      return { key, label: bucketLabel(key, context.date_bucket), color: fallback };
    default:
      return { key, label: key, color: fallback };
  }
};

/** Status, label and dropdown buckets follow the label order of the column, dates follow time. */
const orderBuckets = (keys: string[], dimension: string, column: MergedColumn | null, context: DimensionContext): string[] => {
  const none_last = (list: string[]) => [...list.filter((key) => key !== NONE_KEY), ...list.filter((key) => key === NONE_KEY)];
  if (dimension === GROUP_DIMENSION || dimension === BOARD_DIMENSION || !column) return none_last(keys);
  if (column.type === "date" || column.type === "timeline") return none_last([...keys].sort());
  if (["status", "label", "dropdown"].includes(column.type)) {
    const order: string[] = [];
    context.boards.forEach((board) => {
      const board_column = board.columns.find((entry) => entry.id === column.ids_by_board.get(board.id));
      board_column?.options.forEach((option) => {
        const key = option.label.trim().toLowerCase();
        if (!order.includes(key)) order.push(key);
      });
    });
    return none_last([...keys].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999)));
  }
  return none_last(keys);
};

// ── Chart types ──────────────────────────────────────────────────────────────

export type ChartFamily = "bar" | "line" | "area" | "pie" | "bubble" | "funnel";

/** How a chart type draws: its family, bars on their side, stacking and line curve. */
export type ChartShape = {
  family: ChartFamily;
  is_horizontal: boolean;
  stack: "none" | "normal" | "percent";
  curve: "straight" | "smooth" | "stepline";
  is_donut: boolean;
};

const shape = (family: ChartFamily, changes: Partial<ChartShape> = {}): ChartShape => ({
  family,
  is_horizontal: false,
  stack: "none",
  curve: "smooth",
  is_donut: false,
  ...changes,
});

const CHART_SHAPES: Record<DashboardChartType, ChartShape> = {
  bar: shape("bar"),
  stacked_bar: shape("bar", { stack: "normal" }),
  stacked_bar_100: shape("bar", { stack: "percent" }),
  column: shape("bar", { is_horizontal: true }),
  stacked_column: shape("bar", { is_horizontal: true, stack: "normal" }),
  stacked_column_100: shape("bar", { is_horizontal: true, stack: "percent" }),
  line: shape("line", { curve: "straight" }),
  line_smooth: shape("line", { curve: "smooth" }),
  line_stepped: shape("line", { curve: "stepline" }),
  stacked_line: shape("line", { curve: "straight", stack: "normal" }),
  stacked_line_100: shape("line", { curve: "straight", stack: "percent" }),
  area: shape("area"),
  stacked_area: shape("area", { stack: "normal" }),
  stacked_area_100: shape("area", { stack: "percent" }),
  pie: shape("pie"),
  donut: shape("pie", { is_donut: true }),
  bubble: shape("bubble"),
  funnel: shape("funnel"),
};

/** A chart type's shape. Unknown types (a newer client's) draw as bars. */
export const chartShape = (type: DashboardChartType | string | null | undefined): ChartShape =>
  CHART_SHAPES[(type ?? "bar") as DashboardChartType] ?? CHART_SHAPES.bar;

/** Types that draw an X and a Y axis and can run cumulative, top/bottom and benchmark lines. */
export const hasAxes = (type: DashboardChartType | string | null | undefined): boolean => {
  const family = chartShape(type).family;
  return family === "bar" || family === "line" || family === "area" || family === "bubble";
};

/** The chart's benchmark lines, with the one line older charts saved as `benchmark_value`. */
export const chartBenchmarks = (settings: DashboardWidgetSettings): DashboardBenchmarkLine[] => {
  if (settings.benchmarks) return settings.benchmarks;
  return settings.benchmark_value !== null && settings.benchmark_value !== undefined ? [{ value: settings.benchmark_value, label: settings.benchmark_label ?? null }] : [];
};

// ── Aggregation ──────────────────────────────────────────────────────────────

const numericValue = (raw: unknown): number | null => {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw))) return Number(raw);
  return null;
};

/** The number an item adds to a Y axis column: its number, its rating, or how many votes it has. */
export const measureValue = (item: WidgetItem, column: MergedColumn | null): number | null => {
  if (!column) return null;
  const raw = itemValue(item, column);
  if (column.type === "vote") return Array.isArray(raw) && raw.length > 0 ? raw.length : null;
  return numericValue(raw);
};

export const aggregateValues = (values: number[], aggregate: DashboardAggregate, item_count: number): number => {
  if (aggregate === "count") return item_count;
  if (values.length === 0) return 0;
  switch (aggregate) {
    case "sum":
      return values.reduce((sum, value) => sum + value, 0);
    case "average":
      return values.reduce((sum, value) => sum + value, 0) / values.length;
    case "min":
      return Math.min(...values);
    case "max":
      return Math.max(...values);
    case "median": {
      const sorted = [...values].sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    }
    default:
      return item_count;
  }
};

export const AGGREGATE_LABELS: Record<DashboardAggregate, string> = {
  count: "Count",
  sum: "Sum",
  average: "Average",
  median: "Median",
  min: "Min",
  max: "Max",
};

/** The "Count items" entry of a chart's Y axis columns. */
export const COUNT_SERIES = "__count__";

/** Colors of Y axis series, in order: monday's blue, yellow, green, red, purple... */
export const MEASURE_PALETTE = ["#579bfc", "#fdab3d", "#00c875", "#e2445c", "#a25ddc", "#66ccff", "#ff642e", "#037f4c", "#ff158a", "#784bd1"];

/** Most Y axis series one chart draws. */
export const MAX_CHART_SERIES = 6;

export type ChartSeries = {
  key: string;
  name: string;
  color: string;
  /** One value per category. Null when no item there has a number in this series' column. */
  data: (number | null)[];
  /** This series over every charted item. */
  total: number;
};

/** An X axis category with its "Customize labels" overrides applied, and what it was before them. */
export type ChartCategory = Bucket & { base_label: string; base_color: string };

export type ChartResult = {
  categories: ChartCategory[];
  series: ChartSeries[];
  /** The first series' total, kept for single series charts. */
  total: number;
  x_label: string;
  y_label: string;
  /** Series come from several Y axis columns (grouped or stacked bars), not from a split. */
  is_multi_measure: boolean;
  /** Items that passed every filter and have a value on the X axis. */
  item_count: number;
  /** Those items, for the table under the chart. */
  items: WidgetItem[];
  /** Series come from a "Split by" column: a segment is one category of one series. */
  has_split: boolean;
  /** Where each charted item sits: its X axis keys and its split key, see {@link chartSegmentItems}. */
  placements: ChartPlacement[];
};

type ChartPlacement = { item: WidgetItem; x_keys: string[]; split_key: string };

/**
 * A chart segment picked by a click, like monday's: one bar, slice, point or funnel stage.
 * `series_key` is set only on split charts, where a bar of one category holds several series.
 */
export type ChartSelection = {
  category_key: string;
  series_key: string | null;
  label: string;
  color: string;
};

export const sameChartSelection = (a: ChartSelection | null, b: ChartSelection | null): boolean =>
  !!a && !!b && a.category_key === b.category_key && a.series_key === b.series_key;

/** The items behind one segment of a chart. Cumulative charts still list only that category's own items. */
export const chartSegmentItems = (result: ChartResult, selection: ChartSelection): WidgetItem[] =>
  result.placements
    .filter((entry) => entry.x_keys.includes(selection.category_key) && (selection.series_key === null || entry.split_key === selection.series_key))
    .map((entry) => entry.item);

type ResolvedSeries = { key: string; column: MergedColumn | null; aggregate: DashboardAggregate; label: string; color: string };

/**
 * The Y axis series a chart's settings ask for. Charts saved before multi series have no
 * `y_columns`, their `aggregate` and `value_column` make the one series they always had.
 */
export const chartSeriesSettings = (boards: DashboardDataBoard[], settings: DashboardWidgetSettings): DashboardChartSeriesSetting[] => {
  if (settings.y_columns && settings.y_columns.length > 0) return settings.y_columns.slice(0, MAX_CHART_SERIES);
  const aggregate = settings.aggregate ?? "count";
  const column = aggregate === "count" ? null : resolveColumn(boards, settings.value_column, NUMBER_TYPES);
  return column ? [{ column: column.key, aggregate }] : [{ column: COUNT_SERIES, aggregate: "count" }];
};

/** Series settings resolved to real columns. Columns that are gone are left out, never charted as zeros. */
const resolveSeries = (boards: DashboardDataBoard[], settings: DashboardWidgetSettings): ResolvedSeries[] => {
  const numbers = mergedColumns(boards, NUMBER_TYPES);
  const resolved = chartSeriesSettings(boards, settings).flatMap((entry, index): ResolvedSeries[] => {
    const color = entry.color || MEASURE_PALETTE[index % MEASURE_PALETTE.length];
    if (entry.column === COUNT_SERIES || entry.aggregate === "count") {
      const column = entry.column === COUNT_SERIES ? null : (numbers.find((candidate) => candidate.key === entry.column) ?? null);
      return [{ key: `${COUNT_SERIES}:${index}`, column, aggregate: "count", label: entry.label?.trim() || "Count", color }];
    }
    const column = numbers.find((candidate) => candidate.key === entry.column);
    if (!column) return [];
    return [{ key: `${column.key}:${index}`, column, aggregate: entry.aggregate, label: entry.label?.trim() || column.label, color }];
  });
  return resolved.length > 0 ? resolved : [{ key: COUNT_SERIES, column: null, aggregate: "count", label: "Count", color: MEASURE_PALETTE[0] }];
};

/** The dashboard filter, then the widget's own filter: both narrow items before anything is added up. */
export const widgetFilteredItems = (data: DashboardWidgetData, boards: DashboardDataBoard[], settings: DashboardWidgetSettings, filter: WidgetFilter): WidgetItem[] => {
  const items = filteredItems(boards, filter, data.people);
  const own_filters = settings.board_filters;
  if (!own_filters || Object.keys(own_filters).length === 0) return items;

  const context = { today: getTodayIso(), current_person_id: filter.current_person_id };
  const matchers = new Map(
    boards.map((board) => [board.id, boardFilterMatcher(boardFilterModel(board, data.people), own_filters[String(board.id)], context)])
  );
  return items.filter((item) => {
    const matcher = matchers.get(item.board.id);
    return !matcher || matcher(item);
  });
};

/** `board_id:group_id` key of one group in "Choose groups". */
export const chartGroupKey = (board_id: number, group_id: number | string): string => `${board_id}:${group_id}`;

/**
 * Items of the groups picked in "Choose groups". No pick means every group. The "Top group"
 * entry follows whichever group is first on its board right now.
 */
export const chartGroupItems = (items: WidgetItem[], group_ids: string[] | undefined): WidgetItem[] => {
  if (!group_ids || group_ids.length === 0) return items;
  const picked = new Set(group_ids);
  return items.filter((item) => {
    if (picked.has(chartGroupKey(item.board.id, item.group_id))) return true;
    return picked.has(chartGroupKey(item.board.id, TOP_GROUP)) && item.board.groups[0]?.id === item.group_id;
  });
};

/** A category's renamed label and custom color from "Customize labels", over its own. */
const styledBucket = (bucket: Bucket, settings: DashboardWidgetSettings): ChartCategory => {
  const style = settings.category_styles?.[bucket.key];
  return {
    ...bucket,
    label: style?.label?.trim() || bucket.label,
    color: style?.color || bucket.color,
    base_label: bucket.label,
    base_color: bucket.color,
  };
};

/** Keys in the order "Customize labels" was dragged to. Keys never dragged keep their place after them. */
const manualOrder = (keys: string[], order: string[] | undefined): string[] => {
  if (!order || order.length === 0) return keys;
  const rank = new Map(order.map((key, index) => [key, index]));
  return keys
    .map((key, index) => ({ key, index }))
    .sort((a, b) => (rank.get(a.key) ?? order.length + a.index) - (rank.get(b.key) ?? order.length + b.index))
    .map((entry) => entry.key);
};

/** Running totals for "Cumulative": each point adds up every point before it. An empty point keeps the total so far. */
const cumulate = (values: (number | null)[]): (number | null)[] => {
  let running = 0;
  let has_value = false;
  return values.map((value) => {
    if (value !== null) {
      running += value;
      has_value = true;
    }
    return has_value ? round(running) : null;
  });
};

type ChartCell = { count: number; values: Map<string, number[]> };

/**
 * Chart widget: items bucketed on the X axis, then one bar per Y axis column (grouped or
 * stacked), or one series per value of a "Split by" column. In order: filters (dashboard,
 * then the widget's own), empty X axis values (left out unless "Show empty values"), then
 * each series adds up its own column. An empty number never counts as a value: it neither
 * adds a zero to an average nor drops the item from the other series.
 */
const computeChart = (data: DashboardWidgetData, settings: DashboardWidgetSettings, filter: WidgetFilter): ChartResult => {
  const item_boards = widgetBoards(data, settings);
  const level = chartLevel(item_boards, settings);
  const boards = level.boards;
  const context: DimensionContext = {
    boards,
    people_by_id: new Map(data.people.map((person) => [person.id, person])),
    date_bucket: settings.date_bucket ?? "month",
  };
  const show_empty = settings.show_empty_values ?? false;
  const parent_items = chartGroupItems(widgetFilteredItems(data, item_boards, settings, filter), settings.group_ids);
  const items = level.is_subitems ? subitemsOf(parent_items, boards) : parent_items;

  const x_dimension = resolveDimension(boards, level.x_axis);
  const x_column = x_dimension.column;
  const measures = resolveSeries(boards, settings);
  const is_multi_measure = measures.length > 1;
  // Several Y axis columns already make the series: a split would multiply them, monday disables it too.
  const split_dimension = !is_multi_measure && settings.split_by ? resolveDimension(boards, settings.split_by, false) : null;
  const has_split = split_dimension !== null && split_dimension.key !== x_dimension.key;

  const cells = new Map<string, Map<string, ChartCell>>();
  const x_keys: string[] = [];
  const split_keys: string[] = [];
  const split_key_set = new Set<string>();
  const charted: WidgetItem[] = [];
  const placements: ChartPlacement[] = [];

  items.forEach((item) => {
    const keys = dimensionKeys(item, x_dimension.key, x_column, context).filter((key) => show_empty || key !== NONE_KEY);
    if (keys.length === 0) return;
    const split_key = has_split ? dimensionKeys(item, split_dimension!.key, split_dimension!.column, context)[0] : "__all__";
    if (!show_empty && split_key === NONE_KEY) return;
    charted.push(item);
    placements.push({ item, x_keys: keys, split_key });

    // Each series reads its own column: an empty Actual leaves the Estimate of the same item counted.
    const item_values = measures.map((measure) => measureValue(item, measure.column));

    keys.forEach((key) => {
      if (!cells.has(key)) {
        cells.set(key, new Map());
        x_keys.push(key);
      }
      const row = cells.get(key)!;
      if (!row.has(split_key)) row.set(split_key, { count: 0, values: new Map() });
      if (!split_key_set.has(split_key)) {
        split_key_set.add(split_key);
        split_keys.push(split_key);
      }
      const cell = row.get(split_key)!;
      cell.count += 1;
      measures.forEach((measure, index) => {
        const value = item_values[index];
        if (value === null) return;
        const list = cell.values.get(measure.key) ?? [];
        list.push(value);
        cell.values.set(measure.key, list);
      });
    });
  });

  const cellValue = (cell: ChartCell | undefined, measure: ResolvedSeries): number | null => {
    if (!cell) return measure.aggregate === "count" ? 0 : null;
    if (measure.aggregate === "count") return cell.count;
    const values = cell.values.get(measure.key) ?? [];
    return values.length === 0 ? null : round(aggregateValues(values, measure.aggregate, cell.count));
  };

  let ordered_x = orderBuckets(x_keys, x_dimension.key, x_column, context);
  const ordered_split = has_split ? orderBuckets(split_keys, split_dimension!.key, split_dimension!.column, context) : ["__all__"];

  const seriesTotal = (measure: ResolvedSeries): number => {
    if (measure.aggregate === "count") return charted.length;
    const values = charted.map((item) => measureValue(item, measure.column)).filter((value): value is number => value !== null);
    return round(aggregateValues(values, measure.aggregate, charted.length));
  };

  const buildSeries = (x_order: string[]): ChartSeries[] =>
    has_split
      ? ordered_split.map((split_key, index) => {
          const bucket = describeBucket(split_key, split_dimension!.key, split_dimension!.column, context, index);
          const measure = measures[0];
          const data_points = x_order.map((x_key) => cellValue(cells.get(x_key)?.get(split_key), measure));
          return { key: split_key, name: bucket.label, color: bucket.color, data: data_points, total: round(data_points.reduce<number>((sum, value) => sum + (value ?? 0), 0)) };
        })
      : measures.map((measure) => ({
          key: measure.key,
          name: is_multi_measure ? measure.label : measureLabel(measure),
          color: measure.color,
          data: x_order.map((x_key) => cellValue(cells.get(x_key)?.get("__all__"), measure)),
          total: seriesTotal(measure),
        }));

  const sort_by = settings.sort_by ?? "default";
  ordered_x = sort_by === "default" ? manualOrder(ordered_x, settings.category_order) : sortCategories(ordered_x, sort_by, x_dimension.key, x_column, context, buildSeries(ordered_x));
  ordered_x = limitCategories(ordered_x, settings.category_limit ?? null, buildSeries(ordered_x));
  const categories = ordered_x.map((key, index) => styledBucket(describeBucket(key, x_dimension.key, x_column, context, index), settings));
  const is_cumulative = (settings.is_cumulative ?? false) && hasAxes(settings.chart_type);
  const series = buildSeries(ordered_x).map((entry) => (is_cumulative ? { ...entry, data: cumulate(entry.data) } : entry));

  return {
    categories,
    series,
    total: has_split ? seriesTotal(measures[0]) : (series[0]?.total ?? 0),
    x_label: x_dimension.label,
    y_label: is_multi_measure ? "Value" : level.is_subitems && measureLabel(measures[0]) === "Items" ? "Subitems" : measureLabel(measures[0]),
    is_multi_measure,
    item_count: charted.length,
    items: charted,
    has_split,
    placements,
  };
};

/** "Show only top/bottom items": the N categories with the highest or lowest bars, in their current order. */
const limitCategories = (keys: string[], limit: { mode: "top" | "bottom"; count: number } | null, series: ChartSeries[]): string[] => {
  if (!limit || limit.count <= 0 || keys.length <= limit.count) return keys;
  const totals = keys.map((key, index) => ({ key, value: series.reduce((sum, entry) => sum + (entry.data[index] ?? 0), 0) }));
  totals.sort((a, b) => (limit.mode === "top" ? b.value - a.value : a.value - b.value));
  const kept = new Set(totals.slice(0, limit.count).map((entry) => entry.key));
  return keys.filter((key) => kept.has(key));
};

const measureLabel = (measure: ResolvedSeries): string =>
  measure.aggregate === "count" ? (measure.label === "Count" ? "Items" : measure.label) : measure.column && measure.label === measure.column.label ? `${AGGREGATE_LABELS[measure.aggregate]} of ${measure.column.label}` : measure.label;

/** Orders the X axis by its labels or by the bar height (all series added up), like monday's "Sort by". */
const sortCategories = (
  keys: string[],
  sort_by: DashboardChartSort,
  dimension: string,
  column: MergedColumn | null,
  context: DimensionContext,
  series: ChartSeries[]
): string[] => {
  if (sort_by === "default") return keys;
  const indexed = keys.map((key, index) => ({
    key,
    label: describeBucket(key, dimension, column, context, index).label,
    value: series.reduce((sum, entry) => sum + (entry.data[index] ?? 0), 0),
  }));
  const direction = sort_by.endsWith("_desc") ? -1 : 1;
  indexed.sort((a, b) =>
    sort_by.startsWith("x_") ? direction * a.label.localeCompare(b.label, undefined, { numeric: true }) : direction * (a.value - b.value)
  );
  return indexed.map((entry) => entry.key);
};

/** An X axis or split setting resolved to a real dimension, defaulting to the first status column, else groups. */
export const resolveDimension = (
  boards: DashboardDataBoard[],
  key: string | null | undefined,
  use_default = true
): { key: string; label: string; column: MergedColumn | null } => {
  if (key === GROUP_DIMENSION) return { key, label: "Group", column: null };
  if (key === BOARD_DIMENSION) return { key, label: "Board", column: null };
  const column = findColumn(boards, key, DIMENSION_TYPES) ?? (use_default ? mergedColumns(boards, STATUS_TYPES)[0] ?? null : null);
  if (column) return { key: column.key, label: column.label, column };
  return { key: GROUP_DIMENSION, label: "Group", column: null };
};

const round = (value: number): number => Math.round(value * 100) / 100;

// ── Funnel ───────────────────────────────────────────────────────────────────

/** Functions a funnel's Y axis offers, like monday's funnel chart. */
export const FUNNEL_AGGREGATES: DashboardAggregate[] = ["sum", "average", "median"];

const FUNNEL_BLUE = "#579bfc";
const FUNNEL_GREEN = "#00c875";

export type FunnelStage = {
  key: string;
  label: string;
  color: string;
  /** Sum, average or median (or count) of every item at this stage or a later one. */
  value: number;
  item_count: number;
  /** This stage's value against the stage before it, in percent. Null on the first stage. */
  percent_of_previous: number | null;
};

/** One status label of the funnel's column, for the stages checklist. */
export type FunnelLabel = { key: string; label: string; color: string; is_hidden: boolean };

export type FunnelResult = {
  stages: FunnelStage[];
  labels: FunnelLabel[];
  /** Last stage against the first, in percent. */
  conversion: number;
  column_label: string | null;
  y_label: string;
  aggregate: DashboardAggregate;
  item_count: number;
  /** Items placed on a stage, for the table under the chart. */
  items: WidgetItem[];
  /** Per stage key, the items that reached it (the ones it counts). */
  stage_items: Record<string, WidgetItem[]>;
};

/** The status column a funnel reads: the X axis when it is a status column, else the first one. */
export const funnelColumn = (boards: DashboardDataBoard[], settings: DashboardWidgetSettings): MergedColumn | null =>
  resolveColumn(boards, settings.x_axis, STATUS_TYPES);

/** Every label key of a status column, in the column's order, then the saved funnel order on top. */
const funnelLabelOrder = (column: MergedColumn, context: DimensionContext, saved: string[] | undefined): string[] => {
  const keys: string[] = [];
  context.boards.forEach((board) => {
    const board_column = board.columns.find((entry) => entry.id === column.ids_by_board.get(board.id));
    board_column?.options.forEach((option) => {
      const key = option.label.trim().toLowerCase();
      if (!keys.includes(key)) keys.push(key);
    });
  });
  return manualOrder(keys, saved);
};

const funnelColor = (mode: DashboardFunnelColorMode, status_color: string, is_last: boolean): string => {
  if (mode === "status") return status_color;
  if (mode === "green") return FUNNEL_GREEN;
  return is_last ? FUNNEL_GREEN : FUNNEL_BLUE;
};

/**
 * Funnel chart, like monday's: the status labels of one column are the stages, in the order
 * they were dragged to. A stage counts every item at that stage or any later one (labels left
 * out of the stages included), so the bars only go down and each step shows how many made it
 * through. The Y axis counts items or adds up a numbers column with Sum, Average or Median.
 */
const computeFunnel = (data: DashboardWidgetData, settings: DashboardWidgetSettings, filter: WidgetFilter): FunnelResult => {
  const boards = widgetBoards(data, settings);
  const context: DimensionContext = { boards, people_by_id: new Map(), date_bucket: "month" };
  const column = funnelColumn(boards, settings);
  const measure = chartSeriesSettings(boards, settings)[0];
  const value_column = measure.column === COUNT_SERIES ? null : (mergedColumns(boards, NUMBER_TYPES).find((entry) => entry.key === measure.column) ?? null);
  const aggregate: DashboardAggregate = value_column ? (FUNNEL_AGGREGATES.includes(measure.aggregate) ? measure.aggregate : "sum") : "count";
  const y_label = value_column ? `${AGGREGATE_LABELS[aggregate]} of ${value_column.label}` : "Items";
  const empty: FunnelResult = { stages: [], labels: [], conversion: 0, column_label: column?.label ?? null, y_label, aggregate, item_count: 0, items: [], stage_items: {} };
  if (!column) return empty;

  const order = funnelLabelOrder(column, context, settings.funnel_order);
  const hidden = new Set(settings.funnel_hidden ?? []);
  const rank = new Map(order.map((key, index) => [key, index]));
  const items = chartGroupItems(widgetFilteredItems(data, boards, settings, filter), settings.group_ids);

  // Each item sits at one stage index. Items with no label, or a label that is gone, stay out.
  const placed = items.flatMap((item) => {
    const index = rank.get(dimensionKeys(item, column.key, column, context)[0]);
    if (index === undefined) return [];
    return [{ index, item, value: measureValue(item, value_column) }];
  });

  const labels: FunnelLabel[] = order.map((key, index) => {
    const bucket = styledBucket(describeBucket(key, column.key, column, context, index), settings);
    return { key, label: bucket.label, color: bucket.color, is_hidden: hidden.has(key) };
  });
  const visible = labels.filter((label) => !label.is_hidden);
  const mode = settings.funnel_color_mode ?? "blue_green";

  const stage_items: Record<string, WidgetItem[]> = {};
  const stages = visible.map((label, stage_index): FunnelStage => {
    const reached = placed.filter((entry) => entry.index >= (rank.get(label.key) ?? 0));
    stage_items[label.key] = reached.map((entry) => entry.item);
    const values = reached.map((entry) => entry.value).filter((value): value is number => value !== null);
    const value = round(aggregateValues(values, aggregate, reached.length));
    return { key: label.key, label: label.label, color: funnelColor(mode, label.color, stage_index === visible.length - 1), value, item_count: reached.length, percent_of_previous: null };
  });
  stages.forEach((stage, index) => {
    if (index === 0) return;
    const previous = stages[index - 1].value;
    stage.percent_of_previous = previous > 0 ? round((stage.value / previous) * 100) : 0;
  });

  const first = stages[0]?.value ?? 0;
  const last = stages[stages.length - 1]?.value ?? 0;
  return { ...empty, stages, labels, conversion: first > 0 ? round((last / first) * 100) : 0, item_count: placed.length, items: placed.map((entry) => entry.item), stage_items };
};

// ── Memoized results ─────────────────────────────────────────────────────────

/** Results kept per payload. A new payload (a refresh with changes) starts empty, the old one is garbage collected. */
const MAX_CACHED_RESULTS = 32;
const result_cache = new WeakMap<DashboardWidgetData, Map<string, unknown>>();

/**
 * One computation per payload, settings and filter: the same chart drawn on the card, in full
 * screen and in the settings preview is added up once. Today's date is part of the key, as
 * date filters ("This week") and "Me" depend on it. Results are shared, callers never mutate them.
 */
const memoized = <T>(kind: string, data: DashboardWidgetData, settings: DashboardWidgetSettings, filter: WidgetFilter, compute: () => T): T => {
  let results = result_cache.get(data);
  if (!results) {
    results = new Map();
    result_cache.set(data, results);
  }
  const key = `${kind}|${getTodayIso()}|${JSON.stringify(settings)}|${JSON.stringify(filter)}`;
  if (results.has(key)) {
    // Most recently used last, so the oldest one is the first to go.
    const hit = results.get(key) as T;
    results.delete(key);
    results.set(key, hit);
    return hit;
  }
  const value = compute();
  results.set(key, value);
  if (results.size > MAX_CACHED_RESULTS) {
    const oldest = results.keys().next().value;
    if (oldest !== undefined) results.delete(oldest);
  }
  return value;
};

/** See {@link computeChart}. Memoized: equal payload, settings and filter give the same result object. */
export const buildChart = (data: DashboardWidgetData, settings: DashboardWidgetSettings, filter: WidgetFilter): ChartResult =>
  memoized("chart", data, settings, filter, () => computeChart(data, settings, filter));

/** See {@link computeFunnel}. Memoized like {@link buildChart}. */
export const buildFunnel = (data: DashboardWidgetData, settings: DashboardWidgetSettings, filter: WidgetFilter): FunnelResult =>
  memoized("funnel", data, settings, filter, () => computeFunnel(data, settings, filter));

// ── Numbers ──────────────────────────────────────────────────────────────────

export type NumbersResult = { value: number; label: string; item_count: number };

export const buildNumbers = (data: DashboardWidgetData, settings: DashboardWidgetSettings, filter: WidgetFilter): NumbersResult => {
  const boards = widgetBoards(data, settings);
  const items = filteredItems(boards, filter, data.people);
  const aggregate = settings.aggregate ?? (mergedColumns(boards, NUMBER_TYPES).length > 0 ? "sum" : "count");
  const column = aggregate === "count" ? null : resolveColumn(boards, settings.value_column, NUMBER_TYPES);
  if (!column) return { value: items.length, label: "Items", item_count: items.length };

  const values = items.map((item) => measureValue(item, column)).filter((value): value is number => value !== null);
  return { value: aggregateValues(values, aggregate, items.length), label: `${AGGREGATE_LABELS[aggregate]} of ${column.label}`, item_count: items.length };
};

// ── Battery ──────────────────────────────────────────────────────────────────

export type BatterySegment = Bucket & { count: number; percent: number };
export type BatteryResult = { segments: BatterySegment[]; done_percent: number; total: number; column_label: string | null };

/** "Done" is the label named done, else the green label, like monday's battery. */
const isDoneBucket = (bucket: Bucket): boolean =>
  bucket.label.trim().toLowerCase() === "done" || bucket.color.toLowerCase() === DONE_COLOR || bucket.key === "true";

export const buildBattery = (data: DashboardWidgetData, settings: DashboardWidgetSettings, filter: WidgetFilter): BatteryResult => {
  const boards = widgetBoards(data, settings);
  const column = resolveColumn(boards, settings.status_column, [...STATUS_TYPES, "checkbox"]);
  const items = filteredItems(boards, filter, data.people);
  if (!column) return { segments: [], done_percent: 0, total: items.length, column_label: null };

  const chart = buildChart(data, { ...settings, x_axis: column.key, split_by: null, aggregate: "count", y_columns: undefined, show_empty_values: true, sort_by: "default" }, filter);
  const total = items.length;
  const segments = chart.categories.map((category, index) => {
    const count = chart.series[0]?.data[index] ?? 0;
    return { ...category, count, percent: total > 0 ? (count / total) * 100 : 0 };
  });
  const done = segments.filter(isDoneBucket).reduce((sum, segment) => sum + segment.count, 0);
  return { segments, done_percent: total > 0 ? Math.round((done / total) * 100) : 0, total, column_label: column.label };
};

// ── Calendar and Gantt ───────────────────────────────────────────────────────

export type DatedItem = {
  id: string;
  item: WidgetItem;
  start: string;
  end: string;
  color: string;
  legend_key: string;
};

export type DatedResult = { entries: DatedItem[]; legend: Bucket[]; column_label: string | null };

/** Items placed on dates (calendar) or spans (gantt), colored by status, group or board. */
export const buildDated = (
  data: DashboardWidgetData,
  settings: DashboardWidgetSettings,
  filter: WidgetFilter,
  date_types: string[] = DATE_TYPES
): DatedResult => {
  const boards = widgetBoards(data, settings);
  const items = filteredItems(boards, filter, data.people);
  const date_column = resolveColumn(boards, settings.date_column, date_types);
  if (!date_column) return { entries: [], legend: [], column_label: null };

  const color_by: DashboardColorBy = settings.color_by ?? (mergedColumns(boards, STATUS_TYPES).length > 0 ? "status" : "group");
  const context: DimensionContext = { boards, people_by_id: new Map(), date_bucket: "month" };
  const status_column = color_by === "status" ? resolveColumn(boards, settings.status_column, STATUS_TYPES) : null;
  const dimension = color_by === "board" ? BOARD_DIMENSION : color_by === "group" || !status_column ? GROUP_DIMENSION : status_column.key;

  const legend_by_key = new Map<string, Bucket>();
  const entries: DatedItem[] = [];
  items.forEach((item) => {
    const range = dateRange(itemValue(item, date_column));
    if (!range) return;
    const key = dimensionKeys(item, dimension, status_column, context)[0];
    if (!legend_by_key.has(key)) legend_by_key.set(key, describeBucket(key, dimension, status_column, context, legend_by_key.size));
    entries.push({ id: `${item.board.id}-${item.id}`, item, ...range, color: legend_by_key.get(key)!.color, legend_key: key });
  });

  const legend = orderBuckets(Array.from(legend_by_key.keys()), dimension, status_column, context).map((key) => legend_by_key.get(key)!);
  entries.sort((a, b) => a.start.localeCompare(b.start) || a.item.name.localeCompare(b.item.name));
  return { entries, legend, column_label: date_column.label };
};

// ── Files ────────────────────────────────────────────────────────────────────

export type GalleryFile = DashboardDataFile & { item: WidgetItem; column_label: string };

export const buildFiles = (data: DashboardWidgetData, settings: DashboardWidgetSettings, filter: WidgetFilter): GalleryFile[] => {
  const boards = widgetBoards(data, settings);
  const items = filteredItems(boards, filter, data.people);
  const columns = settings.file_column
    ? mergedColumns(boards, ["files"]).filter((column) => column.key === settings.file_column)
    : mergedColumns(boards, ["files"]);

  return items.flatMap((item) =>
    columns.flatMap((column) => {
      const raw = itemValue(item, column);
      return Array.isArray(raw) ? (raw as DashboardDataFile[]).map((file) => ({ ...file, item, column_label: column.label })) : [];
    })
  );
};

export const isImageFile = (file: Pick<DashboardDataFile, "mime_type" | "kind">): boolean =>
  file.kind !== "link" && file.kind !== "doc" && file.mime_type.startsWith("image/");

export const formatNumber = (value: number, decimals = 0): string =>
  value.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** 1.2K, 3.4M, like monday's Numbers widget for big values. */
export const formatCompact = (value: number, decimals = 1): string =>
  Math.abs(value) >= 10000 ? value.toLocaleString(undefined, { notation: "compact", maximumFractionDigits: decimals }) : formatNumber(value, Math.abs(value) % 1 ? Math.min(decimals, 2) : 0);
