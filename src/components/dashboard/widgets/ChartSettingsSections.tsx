"use client";
import React, { useMemo, useRef, useState } from "react";
import { PALETTE } from "@/lib/color-palette";
import { ArrowDown10, ArrowDownZA, ArrowUp01, ArrowUpAZ, Check, ChevronDown, Info, PaintBucket, Plus, RotateCcw, Search, X } from "lucide-react";
import BoardPopover from "@/components/board/toolbar/BoardPopover";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import type {
  DashboardAggregate,
  DashboardBenchmarkLine,
  DashboardChartSeriesSetting,
  DashboardChartSort,
  DashboardChartType,
  DashboardDataBoard,
  DashboardDateBucket,
  DashboardFunnelColorMode,
  DashboardWidgetData,
  DashboardWidgetSettings,
  DashboardYAxisMode,
} from "@/types/dashboard";
import {
  AGGREGATE_LABELS,
  BOARD_DIMENSION,
  COUNT_SERIES,
  DATE_TYPES,
  DIMENSION_TYPES,
  FUNNEL_AGGREGATES,
  GROUP_DIMENSION,
  MAX_CHART_SERIES,
  MEASURE_PALETTE,
  NUMBER_TYPES,
  STATUS_TYPES,
  SUBITEM_PREFIX,
  TOP_GROUP,
  buildChart,
  buildFunnel,
  chartBenchmarks,
  chartGroupKey,
  chartLevel,
  chartSeriesSettings,
  chartShape,
  columnKey,
  funnelColumn,
  hasAxes,
  mergedColumns,
  resolveDimension,
  type ChartCategory,
  type FunnelLabel,
  type WidgetFilter,
} from "./widgetData";
import ChartColorPicker from "./ChartColorPicker";
import ChartColumnPicker, { ChartColumnIcon, DimensionGlyph, type ChartColumnOption } from "./ChartColumnPicker";
import ChartSortableList from "./ChartSortableList";
import ChartTypeIcon from "./ChartTypeIcon";
import { NAME_COLUMN_KEY as NAME_COLUMN } from "@/components/board/chart/chartItemsTable";

/** monday's chart type gallery: the most used types first, then every family. */
const CHART_TYPE_SECTIONS: { title: string; types: { value: DashboardChartType; label: string }[] }[] = [
  {
    title: "Most popular",
    types: [
      { value: "pie", label: "Pie" },
      { value: "bar", label: "Bar" },
      { value: "line", label: "Line" },
      { value: "stacked_bar", label: "Stacked bar" },
      { value: "bubble", label: "Bubble" },
    ],
  },
  {
    title: "Pie",
    types: [
      { value: "pie", label: "Pie" },
      { value: "donut", label: "Donut" },
    ],
  },
  {
    title: "Line",
    types: [
      { value: "line", label: "Line" },
      { value: "line_smooth", label: "Smooth line" },
      { value: "stacked_line", label: "Stacked line" },
      { value: "stacked_line_100", label: "100% stacked line" },
    ],
  },
  {
    title: "Bar",
    types: [
      { value: "bar", label: "Bar" },
      { value: "stacked_bar", label: "Stacked bar" },
      { value: "stacked_bar_100", label: "100% stacked bar" },
    ],
  },
  {
    title: "Column",
    types: [
      { value: "column", label: "Column" },
      { value: "stacked_column", label: "Stacked column" },
      { value: "stacked_column_100", label: "100% stacked column" },
    ],
  },
  {
    title: "Area",
    types: [
      { value: "area", label: "Area" },
      { value: "stacked_area", label: "Stacked area" },
      { value: "stacked_area_100", label: "100% stacked area" },
    ],
  },
  { title: "Bubble", types: [{ value: "bubble", label: "Bubble" }] },
  { title: "Funnel", types: [{ value: "funnel", label: "Funnel" }] },
];

const NUMBER_FUNCTIONS: DashboardAggregate[] = ["sum", "average", "median", "min", "max"];

/** monday's "Sort by" list. "default" (the label order set in "Edit color, name and order") is not listed. */
const SORT_OPTIONS: ChartColumnOption[] = [
  { value: "y_asc", label: "Y-axis ascending", icon: <ArrowUp01 size={16} /> },
  { value: "y_desc", label: "Y-axis descending", icon: <ArrowDown10 size={16} /> },
  { value: "x_asc", label: "X-axis ascending", icon: <ArrowUpAZ size={16} /> },
  { value: "x_desc", label: "X-axis descending", icon: <ArrowDownZA size={16} /> },
];

const DATE_BUCKETS: { value: DashboardDateBucket; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

const FUNNEL_COLOR_MODES: { value: DashboardFunnelColorMode; label: string }[] = [
  { value: "status", label: "Status label colors" },
  { value: "green", label: "Green" },
  { value: "blue_green", label: "Blue, green last stage" },
];

/** Colors offered for a benchmark line, ten from Tonk's palette. */
const BENCHMARK_COLORS = [PALETTE.moss, PALETTE.amber, PALETTE.blue, PALETTE.red, PALETTE.green, PALETTE.slate, PALETTE.teal, PALETTE.lavender, PALETTE.orange, PALETTE.charcoal];
const MAX_BENCHMARKS = 5;


/** Settings lists categories from every item, whatever filter is on. */
const ALL_ITEMS_FILTER: WidgetFilter = { search_query: "", person_ids: [], board_filters: {}, current_person_id: null };

/** Long label lists get a search box, like monday's "Edit color, name and order". */
const LABEL_SEARCH_MIN = 8;

type SectionId = "type" | "x_axis" | "y_axis" | "customize" | "benchmarks" | "groups" | "columns" | "display" | "filter";

/** A collapsible box of the settings panel, like monday's "X-axis" / "Y-axis" boxes. */
const Accordion: React.FC<{ id: SectionId; title: string; open: SectionId[]; onToggle: (id: SectionId) => void; badge?: string; children: React.ReactNode }> = ({
  id,
  title,
  open,
  onToggle,
  badge,
  children,
}) => {
  const is_open = open.includes(id);
  return (
    <section className="chart-settings__box" data-open={is_open || undefined}>
      <button type="button" className="chart-settings__box-head" aria-expanded={is_open} onClick={() => onToggle(id)}>
        <span>{title}</span>
        {badge && <span className="chart-settings__badge">{badge}</span>}
        <ChevronDown size={16} className="chart-settings__chevron" />
      </button>
      {is_open && <div className="chart-settings__box-body">{children}</div>}
    </section>
  );
};

/** A row of exclusive options (Sum | Average | ...), monday's segmented buttons. */
function Segmented<T extends string>({ value, options, onChange, label, size = "md" }: { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string; size?: "sm" | "md" }) {
  return (
    <div className="chart-settings__segmented" data-size={size} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" role="radio" aria-checked={value === option.value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

const CheckMark: React.FC<{ checked: boolean }> = ({ checked }) => (
  <span className="widget-settings__check" data-checked={checked || undefined} aria-hidden="true">
    {checked && <Check size={12} />}
  </span>
);

/** A list row with its checkbox on the right: Y-axis columns, groups, table columns. */
const Checkbox: React.FC<{ checked: boolean; onChange: () => void; children: React.ReactNode; disabled?: boolean }> = ({ checked, onChange, children, disabled }) => (
  <button type="button" role="checkbox" aria-checked={checked} disabled={disabled} className="chart-settings__check-row" onClick={onChange}>
    {children}
    <CheckMark checked={checked} />
  </button>
);

/** An on and off option, checkbox first and an info tip at the end: "Show cumulative data". */
const OptionCheck: React.FC<{ checked: boolean; onChange: () => void; label: string; info?: string; disabled?: boolean }> = ({ checked, onChange, label, info, disabled }) => (
  <div className="chart-settings__option">
    <button type="button" role="checkbox" aria-checked={checked} disabled={disabled} className="chart-settings__option-check" onClick={onChange}>
      <CheckMark checked={checked} />
      <span>{label}</span>
    </button>
    {info && (
      <Tooltip content={info} placement="left" className="flex">
        <span className="chart-settings__info" aria-label={info} role="img">
          <Info size={15} />
        </span>
      </Tooltip>
    )}
  </div>
);

/** The board a list of options belongs to, like monday's "New Board" and "Subitems of New Board" headings. */
const BoardHeading: React.FC<{ label: string; is_subitems?: boolean }> = ({ label, is_subitems = false }) => (
  <div className="chart-settings__board">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {is_subitems ? (
        <>
          <rect x="1.75" y="2" width="6" height="4" rx="1" />
          <rect x="8.25" y="10" width="6" height="4" rx="1" />
          <path d="M4.75 6v6h3.5" />
        </>
      ) : (
        <>
          <rect x="1.75" y="2.5" width="12.5" height="11" rx="1.5" />
          <path d="M1.75 6h12.5M6 6v7.5" />
        </>
      )}
    </svg>
    <span>{is_subitems ? `Subitems of ${label}` : label}</span>
  </div>
);

export type ChartSettingsSectionsProps = {
  boards: DashboardDataBoard[];
  /** The widget's data, for the label lists (labels, funnel stages, table columns). */
  data?: DashboardWidgetData | null;
  settings: DashboardWidgetSettings;
  onChange: (changes: DashboardWidgetSettings) => void;
  /** The widget's own filter (a dashboard chart). The full screen chart filters from its toolbar instead. */
  renderFilter?: () => React.ReactNode;
  filter_badge?: string;
};

/**
 * The Widget settings of a chart, laid out like monday.com's: Chart type (the gallery), X-axis,
 * Y-axis, Customize (labels, sort, top/bottom, cumulative, empty values), Benchmark lines,
 * Groups and Choose which columns to show (the table under the chart). Funnels swap the axes
 * for their stages and add Display options.
 */
const ChartSettingsSections: React.FC<ChartSettingsSectionsProps> = ({ boards, data = null, settings, onChange, renderFilter, filter_badge }) => {
  const [open, setOpen] = useState<SectionId[]>(["x_axis", "y_axis"]);
  const [color_picker_index, setColorPickerIndex] = useState<number | null>(null);
  const [label_search, setLabelSearch] = useState("");
  const [is_labels_open, setIsLabelsOpen] = useState(false);
  const labels_button_ref = useRef<HTMLButtonElement | null>(null);
  const toggle = (id: SectionId) => setOpen((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));

  const chart_type = settings.chart_type ?? "bar";
  const shape = chartShape(chart_type);
  const is_pie = shape.family === "pie";
  const is_funnel = shape.family === "funnel";
  const has_axes = hasAxes(chart_type);
  // A subitem X-axis charts the subitems: the Y-axis, split and table read the subitem columns.
  const level = useMemo(() => chartLevel(boards, { x_axis: settings.x_axis }), [boards, settings.x_axis]);
  const level_boards = level.boards;
  const x_axis = resolveDimension(level_boards, level.x_axis);
  const dimension_columns = mergedColumns(boards, DIMENSION_TYPES);
  const subitem_dimension_columns = mergedColumns(boards.map((board) => ({ ...board, columns: board.subitem_columns ?? [] })), DIMENSION_TYPES);
  const number_columns = mergedColumns(level_boards, NUMBER_TYPES);
  const series = chartSeriesSettings(level_boards, settings);
  const mode: DashboardYAxisMode = settings.y_axis_mode ?? (series.length > 1 && new Set(series.map((entry) => entry.aggregate)).size > 1 ? "one_by_one" : "all_at_once");
  const shared_aggregate: DashboardAggregate = series.find((entry) => entry.aggregate !== "count")?.aggregate ?? "sum";
  const is_multi = series.length > 1;
  const split_column = mergedColumns(level_boards).find((column) => column.key === settings.split_by);
  const uses_dates = [x_axis.column?.type, is_multi ? undefined : split_column?.type].some((type) => type && DATE_TYPES.includes(type));
  const board_label = boards.length === 1 ? boards[0].label : `${boards.length} boards`;

  /** Saves the Y axis series, and keeps `aggregate`/`value_column` on the first one for older readers. */
  const saveSeries = (next: DashboardChartSeriesSetting[], extra: DashboardWidgetSettings = {}) => {
    const list = next.length > 0 ? next.slice(0, MAX_CHART_SERIES) : [{ column: COUNT_SERIES, aggregate: "count" as const }];
    const first = list[0];
    onChange({
      ...extra,
      y_columns: list,
      aggregate: first.aggregate,
      value_column: first.column === COUNT_SERIES ? (settings.value_column ?? null) : first.column,
      ...(list.length > 1 ? { split_by: null } : {}),
    });
  };

  // Settings data: only the boards this widget reads, every item, every group.
  const scoped_data = useMemo(() => (data ? { ...data, boards } : null), [data, boards]);
  const label_settings = useMemo(
    () => ({ ...settings, board_filters: undefined, group_ids: undefined, sort_by: "default" as const, is_cumulative: false, category_limit: null }),
    [settings]
  );
  const categories = useMemo<ChartCategory[]>(
    () => (scoped_data && !is_funnel ? buildChart(scoped_data, label_settings, ALL_ITEMS_FILTER).categories : []),
    [scoped_data, label_settings, is_funnel]
  );
  const funnel_labels = useMemo<FunnelLabel[]>(
    () => (scoped_data && is_funnel ? buildFunnel(scoped_data, label_settings, ALL_ITEMS_FILTER).labels : []),
    [scoped_data, label_settings, is_funnel]
  );

  const isPicked = (column_key: string) => series.some((entry) => entry.column === column_key);

  const togglePicked = (column_key: string) => {
    if (isPicked(column_key)) {
      saveSeries(series.filter((entry) => entry.column !== column_key));
      return;
    }
    const aggregate: DashboardAggregate = column_key === COUNT_SERIES ? "count" : shared_aggregate;
    saveSeries([...series, { column: column_key, aggregate }]);
  };

  const changeMode = (next: DashboardYAxisMode) => {
    if (next === "all_at_once") {
      // One function for every numbers column, as the panel shows it.
      saveSeries(
        series.map((entry) => ({ ...entry, aggregate: entry.column === COUNT_SERIES ? "count" : shared_aggregate })),
        { y_axis_mode: next }
      );
      return;
    }
    onChange({ y_axis_mode: next });
  };

  const updateSeries = (index: number, changes: Partial<DashboardChartSeriesSetting>) =>
    saveSeries(series.map((entry, entry_index) => (entry_index === index ? { ...entry, ...changes } : entry)));

  const addSeries = () => {
    const unused = number_columns.find((column) => !isPicked(column.key));
    saveSeries([...series, unused ? { column: unused.key, aggregate: "sum" } : { column: COUNT_SERIES, aggregate: "count" }]);
  };

  const column_options = [{ value: COUNT_SERIES, label: "Count items" }, ...number_columns.map((column) => ({ value: column.key, label: column.label }))];

  const level_extras: ChartColumnOption[] = [
    { value: GROUP_DIMENSION, label: "Group", icon: <DimensionGlyph kind="group" /> },
    ...(boards.length > 1 ? [{ value: BOARD_DIMENSION, label: "Board", icon: <DimensionGlyph kind="board" /> }] : []),
  ];
  const x_axis_options: ChartColumnOption[] = [...dimension_columns.map((column) => ({ value: column.key, label: column.label, type: column.type })), ...level_extras];
  const subitem_axis_options: ChartColumnOption[] = subitem_dimension_columns.map((column) => ({ value: `${SUBITEM_PREFIX}${column.key}`, label: column.label, type: column.type }));
  const split_options: ChartColumnOption[] = [
    ...mergedColumns(level_boards, DIMENSION_TYPES).map((column) => ({ value: column.key, label: column.label, type: column.type })),
    ...level_extras,
  ].filter((option) => option.value !== x_axis.key);

  // ── Chart type ──
  const renderChartType = () =>
    CHART_TYPE_SECTIONS.map((section) => (
      <div key={section.title} className="chart-type-gallery">
        <span className="chart-type-gallery__title">{section.title}</span>
        <div className="chart-type-gallery__grid">
          {section.types.map((type) => (
            <Tooltip key={`${section.title}-${type.value}`} content={type.label} placement="top" className="flex">
              <button type="button" aria-pressed={chart_type === type.value} aria-label={type.label} onClick={() => onChange({ chart_type: type.value })}>
                <ChartTypeIcon type={type.value} />
              </button>
            </Tooltip>
          ))}
        </div>
      </div>
    ));

  // ── X-axis ──
  const renderXAxis = () => (
    <>
      <BoardHeading label={board_label} />
      <ChartColumnPicker
        value={level.is_subitems ? null : x_axis.key}
        options={x_axis_options}
        aria_label="X-axis column"
        is_clearable
        onChange={(value) => onChange({ x_axis: value ?? GROUP_DIMENSION, split_by: null })}
      />
      {subitem_axis_options.length > 0 && (
        <>
          <BoardHeading label={board_label} is_subitems />
          <ChartColumnPicker
            value={level.is_subitems ? `${SUBITEM_PREFIX}${x_axis.key}` : null}
            options={subitem_axis_options}
            aria_label="Subitems X-axis column"
            is_clearable
            onChange={(value) => onChange({ x_axis: value ?? null, split_by: null })}
          />
        </>
      )}
      {uses_dates && (
        <>
          <span className="chart-settings__label">Group dates by</span>
          <Segmented label="Group dates by" value={settings.date_bucket ?? "month"} options={DATE_BUCKETS} onChange={(date_bucket) => onChange({ date_bucket })} />
        </>
      )}
    </>
  );

  // ── Y-axis ──
  const renderAllAtOnce = () => (
    <>
      <div className="chart-settings__columns">
        <Checkbox checked={isPicked(COUNT_SERIES)} onChange={() => togglePicked(COUNT_SERIES)}>
          <DimensionGlyph kind="count" />
          <span className="chart-settings__column-name">{level.is_subitems ? "Count subitems" : "Count items"}</span>
        </Checkbox>
        {number_columns.map((column) => (
          <Checkbox key={column.key} checked={isPicked(column.key)} disabled={!isPicked(column.key) && series.length >= MAX_CHART_SERIES} onChange={() => togglePicked(column.key)}>
            <ChartColumnIcon option={{ type: column.type }} />
            <span className="chart-settings__column-name">{column.label}</span>
            {boards.length > 1 && <span className="chart-settings__column-count">({column.ids_by_board.size}/{boards.length})</span>}
          </Checkbox>
        ))}
        {number_columns.length === 0 && <p className="widget-settings__hint">No number columns.</p>}
      </div>
      <div className="chart-settings__divider" />
      <span className="chart-settings__label">Calculation</span>
      <div data-disabled={!series.some((entry) => entry.column !== COUNT_SERIES) || undefined} className="chart-settings__segmented-wrap">
        <Segmented
          label="Calculation"
          size="sm"
          value={shared_aggregate}
          options={NUMBER_FUNCTIONS.map((value) => ({ value, label: AGGREGATE_LABELS[value] }))}
          onChange={(aggregate) => saveSeries(series.map((entry) => (entry.column === COUNT_SERIES ? entry : { ...entry, aggregate })))}
        />
      </div>
    </>
  );

  const renderOneByOne = () => (
    <>
      <ul className="chart-settings__series">
        {series.map((entry, index) => {
          const color = entry.color || MEASURE_PALETTE[index % MEASURE_PALETTE.length];
          const is_count = entry.column === COUNT_SERIES;
          const default_label = is_count ? "Count" : (number_columns.find((column) => column.key === entry.column)?.label ?? "");
          return (
            <li key={`${entry.column}-${index}`} className="chart-settings__series-card">
              <div className="chart-settings__series-row">
                <button
                  type="button"
                  className="chart-settings__color"
                  style={{ background: color }}
                  aria-label="Series color"
                  aria-expanded={color_picker_index === index}
                  onClick={() => setColorPickerIndex(color_picker_index === index ? null : index)}
                />
                <select
                  className="widget-settings__select"
                  aria-label="Column"
                  value={entry.column}
                  onChange={(event) => {
                    const column = event.target.value;
                    updateSeries(index, column === COUNT_SERIES ? { column, aggregate: "count", label: null } : { column, aggregate: entry.aggregate === "count" ? "sum" : entry.aggregate, label: null });
                  }}
                >
                  {column_options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <button type="button" className="chart-settings__remove" aria-label="Remove column" disabled={series.length < 2} onClick={() => saveSeries(series.filter((_, entry_index) => entry_index !== index))}>
                  <X size={14} />
                </button>
              </div>
              {color_picker_index === index && (
                <div className="widget-settings__swatches chart-settings__palette" role="radiogroup" aria-label="Series color">
                  {MEASURE_PALETTE.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      role="radio"
                      aria-checked={color === swatch}
                      aria-label={swatch}
                      style={{ background: swatch }}
                      onClick={() => {
                        updateSeries(index, { color: swatch });
                        setColorPickerIndex(null);
                      }}
                    >
                      {color === swatch && <Check size={12} />}
                    </button>
                  ))}
                </div>
              )}
              <div className="chart-settings__series-row chart-settings__series-row--meta">
                {!is_count && (
                  <select
                    className="widget-settings__select chart-settings__function"
                    aria-label="Calculation"
                    value={entry.aggregate}
                    onChange={(event) => updateSeries(index, { aggregate: event.target.value as DashboardAggregate })}
                  >
                    {NUMBER_FUNCTIONS.map((value) => (
                      <option key={value} value={value}>
                        {AGGREGATE_LABELS[value]}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  className="widget-settings__input"
                  aria-label="Label"
                  placeholder={default_label || "Label"}
                  maxLength={40}
                  value={entry.label ?? ""}
                  onChange={(event) => updateSeries(index, { label: event.target.value || null })}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" className="chart-settings__add" disabled={series.length >= MAX_CHART_SERIES} onClick={addSeries}>
        <Plus size={14} />
        Add column
      </button>
    </>
  );

  const renderYAxis = () => (
    <>
      <BoardHeading label={board_label} is_subitems={level.is_subitems} />
      {mode === "all_at_once" ? renderAllAtOnce() : renderOneByOne()}
      <button type="button" className="chart-settings__link" onClick={() => changeMode(mode === "all_at_once" ? "one_by_one" : "all_at_once")}>
        {mode === "all_at_once" ? "Set color, label and calculation per column" : "Use one calculation for all columns"}
      </button>
      {!is_pie && (
        <>
          <div className="chart-settings__divider" />
          <span className="chart-settings__label">Split by</span>
          {is_multi ? (
            <p className="widget-settings__hint">Available with one Y-axis column.</p>
          ) : (
            <ChartColumnPicker
              value={settings.split_by ?? null}
              options={split_options}
              aria_label="Split by"
              placeholder="No split"
              is_clearable
              onChange={(value) => onChange({ split_by: value })}
            />
          )}
        </>
      )}
    </>
  );

  // ── Customize ──
  const styles = settings.category_styles ?? {};
  const styleCategory = (key: string, changes: { label?: string | null; color?: string | null }) => {
    const next = { ...styles, [key]: { ...styles[key], ...changes } };
    const entry = next[key];
    if (!entry.label && !entry.color) delete next[key];
    onChange({ category_styles: next });
  };
  const is_manual_order = (settings.sort_by ?? "default") === "default";
  const search = label_search.trim().toLowerCase();
  const shown_categories = search ? categories.filter((category) => category.label.toLowerCase().includes(search)) : categories;
  const has_custom_labels = Object.keys(styles).length > 0 || (settings.category_order?.length ?? 0) > 0;
  const limit = settings.category_limit ?? null;

  const renderLabelRow = (category: ChartCategory) => (
    <div className="chart-settings__label-row">
      <ChartColorPicker color={category.color} base_color={category.base_color} aria_label={`Color of ${category.label}`} onChange={(color) => styleCategory(category.key, { color })} />
      <input
        className="chart-settings__label-input"
        aria-label={`Name of ${category.base_label}`}
        placeholder={category.base_label}
        maxLength={60}
        value={styles[category.key]?.label ?? ""}
        onChange={(event) => styleCategory(category.key, { label: event.target.value || null })}
      />
    </div>
  );

  const renderLabelsPopover = () => (
    <BoardPopover anchor_el={labels_button_ref.current} is_open={is_labels_open} onClose={() => setIsLabelsOpen(false)} width={320} align="end">
      <div className="chart-labels-editor board-chrome-theme">
        <div className="chart-settings__row-head">
          <span className="chart-settings__label">Labels</span>
          {has_custom_labels && (
            <button type="button" className="chart-settings__link" onClick={() => onChange({ category_styles: {}, category_order: [] })}>
              <RotateCcw size={12} />
              Reset
            </button>
          )}
        </div>
        {categories.length >= LABEL_SEARCH_MIN && (
          <label className="chart-settings__search">
            <Search size={14} />
            <input value={label_search} onChange={(event) => setLabelSearch(event.target.value)} placeholder="Search" aria-label="Search labels" />
          </label>
        )}
        {categories.length === 0 ? (
          <p className="widget-settings__hint">No labels to customize.</p>
        ) : (
          <ChartSortableList
            items={shown_categories}
            getKey={(category) => category.key}
            renderItem={renderLabelRow}
            is_disabled={search !== ""}
            aria_label="Labels"
            onReorder={(keys) => onChange({ category_order: keys, sort_by: "default" })}
          />
        )}
      </div>
    </BoardPopover>
  );

  const renderCustomize = () => (
    <>
      <span className="chart-settings__label">Labels</span>
      <button ref={labels_button_ref} type="button" className="chart-settings__wide-button" aria-expanded={is_labels_open} onClick={() => setIsLabelsOpen((current) => !current)}>
        <PaintBucket size={16} />
        Edit color, name and order
      </button>
      {renderLabelsPopover()}

      {!is_pie && (
        <>
          <div className="chart-settings__divider" />
          <div className="chart-settings__row-head">
            <span className="chart-settings__label">Sort by</span>
            <Tooltip content="Order of the X-axis. Dragging labels in Edit color, name and order sets a custom order." placement="left" className="flex">
              <span className="chart-settings__info" role="img" aria-label="About Sort by">
                <Info size={15} />
              </span>
            </Tooltip>
          </div>
          <ChartColumnPicker
            value={is_manual_order ? null : (settings.sort_by ?? null)}
            options={SORT_OPTIONS}
            aria_label="Sort by"
            placeholder="Labels order"
            onChange={(value) => value && onChange({ sort_by: value as DashboardChartSort })}
          />
        </>
      )}

      <div className="chart-settings__divider" />
      <OptionCheck checked={limit !== null} label="Show only top/bottom items" onChange={() => onChange({ category_limit: limit ? null : { mode: "top", count: 5 } })} />
      {limit && (
        <div className="chart-settings__limit">
          <Segmented
            label="Top or bottom"
            size="sm"
            value={limit.mode}
            options={[
              { value: "top", label: "Top" },
              { value: "bottom", label: "Bottom" },
            ]}
            onChange={(next_mode) => onChange({ category_limit: { ...limit, mode: next_mode } })}
          />
          <input
            className="widget-settings__input"
            type="number"
            min={1}
            max={100}
            aria-label="How many items"
            value={limit.count}
            onChange={(event) => onChange({ category_limit: { ...limit, count: Math.max(1, Math.min(100, Number(event.target.value) || 1)) } })}
          />
        </div>
      )}
      {has_axes && (
        <>
          <div className="chart-settings__divider" />
          <OptionCheck
            checked={settings.is_cumulative ?? false}
            label="Show cumulative data"
            info="Each point adds up every point before it."
            onChange={() => onChange({ is_cumulative: !(settings.is_cumulative ?? false) })}
          />
        </>
      )}
      <div className="chart-settings__divider" />
      <OptionCheck
        checked={settings.show_empty_values ?? false}
        label="Show empty values"
        info="Items with no value on the X-axis show as a No value category."
        onChange={() => onChange({ show_empty_values: !(settings.show_empty_values ?? false) })}
      />
      <div className="chart-settings__divider" />
      <OptionCheck checked={settings.show_labels ?? true} label="Show values on the chart" onChange={() => onChange({ show_labels: !(settings.show_labels ?? true) })} />
    </>
  );

  // ── Benchmark lines ──
  const benchmarks: DashboardBenchmarkLine[] = chartBenchmarks(settings);
  const shown_benchmarks = benchmarks.length > 0 ? benchmarks : [{ value: null, label: null, color: null }];
  const saveBenchmarks = (next: DashboardBenchmarkLine[]) => onChange({ benchmarks: next, benchmark_value: null, benchmark_label: null });
  const updateBenchmark = (index: number, changes: Partial<DashboardBenchmarkLine>) =>
    saveBenchmarks(shown_benchmarks.map((line, line_index) => (line_index === index ? { ...line, ...changes } : line)));

  const renderBenchmarks = () => (
    <>
      {shape.stack === "percent" && <p className="widget-settings__hint">100% stacked charts show no benchmark lines.</p>}
      {shown_benchmarks.map((line, index) => {
        const color = line.color || BENCHMARK_COLORS[3];
        return (
          <div key={index} className="chart-settings__benchmark">
            <div className="chart-settings__row-head">
              <span className="chart-settings__label">Benchmark line</span>
              {shown_benchmarks.length > 1 && (
                <button type="button" className="chart-settings__remove" aria-label="Remove benchmark line" onClick={() => saveBenchmarks(shown_benchmarks.filter((_, line_index) => line_index !== index))}>
                  <X size={14} />
                </button>
              )}
            </div>
            <input
              className="widget-settings__input"
              type="number"
              inputMode="decimal"
              aria-label="Number value"
              placeholder="Number value"
              value={line.value ?? ""}
              onChange={(event) => updateBenchmark(index, { value: event.target.value === "" ? null : Number(event.target.value) })}
            />
            <div className="chart-settings__divider" />
            <input
              className="widget-settings__input"
              aria-label="Benchmark line label"
              placeholder="Benchmark line label"
              maxLength={40}
              value={line.label ?? ""}
              onChange={(event) => updateBenchmark(index, { label: event.target.value || null })}
            />
            <div className="chart-settings__divider" />
            <div className="chart-settings__dots" role="radiogroup" aria-label="Benchmark line color">
              {BENCHMARK_COLORS.map((swatch) => (
                <button key={swatch} type="button" role="radio" aria-checked={color === swatch} aria-label={swatch} style={{ background: swatch }} onClick={() => updateBenchmark(index, { color: swatch })} />
              ))}
            </div>
          </div>
        );
      })}
      <button
        type="button"
        className="chart-settings__add chart-settings__add--end"
        disabled={shown_benchmarks.length >= MAX_BENCHMARKS}
        onClick={() => saveBenchmarks([...shown_benchmarks, { value: null, label: null, color: BENCHMARK_COLORS[shown_benchmarks.length % BENCHMARK_COLORS.length] }])}
      >
        <Plus size={14} />
        Add benchmark line
      </button>
    </>
  );

  // ── Groups ──
  const picked_groups = settings.group_ids ?? [];
  const is_all_groups = picked_groups.length === 0;
  const all_group_keys = boards.flatMap((board) => board.groups.map((group) => chartGroupKey(board.id, group.id)));

  const toggleGroup = (key: string) => {
    const current = is_all_groups ? all_group_keys : picked_groups;
    const next = current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key];
    const covers_all = all_group_keys.every((entry) => next.includes(entry));
    onChange({ group_ids: covers_all || next.length === 0 ? [] : next });
  };

  const renderGroups = () =>
    boards.map((board, board_index) => {
      const top = board.groups[0];
      const top_key = chartGroupKey(board.id, TOP_GROUP);
      return (
        <div key={board.id} className="chart-settings__groups">
          <div className="chart-settings__board-name">{board.label}</div>
          {board_index === 0 && (
            <Checkbox checked={is_all_groups} onChange={() => onChange({ group_ids: [] })}>
              <span className="chart-settings__column-name">All groups</span>
            </Checkbox>
          )}
          {top && (
            <Checkbox checked={picked_groups.includes(top_key)} onChange={() => onChange({ group_ids: picked_groups.includes(top_key) ? picked_groups.filter((key) => key !== top_key) : [...picked_groups, top_key] })}>
              <span className="chart-settings__column-name">Top group (currently &apos;{top.name}&apos;)</span>
            </Checkbox>
          )}
          {board.groups.map((group) => {
            const key = chartGroupKey(board.id, group.id);
            return (
              <Checkbox key={key} checked={is_all_groups || picked_groups.includes(key)} onChange={() => toggleGroup(key)}>
                <span className="chart-settings__column-name">{group.name}</span>
              </Checkbox>
            );
          })}
        </div>
      );
    });

  // ── Choose which columns to show ──
  const table_columns = useMemo(() => {
    const seen = new Set<string>();
    const list: ChartColumnOption[] = [{ value: NAME_COLUMN, label: "Name", type: "text" }];
    level_boards.forEach((board) =>
      board.columns.forEach((column) => {
        const key = columnKey(column);
        if (seen.has(key)) return;
        seen.add(key);
        list.push({ value: key, label: column.label, type: column.type });
      })
    );
    return list;
  }, [level_boards]);
  const picked_columns = settings.table_columns ?? [];
  const is_all_columns = picked_columns.length === 0;
  const isColumnShown = (key: string) => is_all_columns || picked_columns.includes(key);
  const toggleColumn = (key: string) => {
    const current = is_all_columns ? table_columns.map((column) => column.value) : picked_columns;
    const next = current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key];
    onChange({ table_columns: next.length === table_columns.length ? [] : next.length === 0 ? [NAME_COLUMN] : next });
  };

  const renderColumns = () => (
    <>
      <span className="chart-settings__label">Choose which columns to show</span>
      <BoardHeading label={board_label} is_subitems={level.is_subitems} />
      <div className="chart-settings__columns">
        <Checkbox checked={is_all_columns} onChange={() => onChange({ table_columns: [] })}>
          <span className="chart-settings__column-name">{level.is_subitems ? "All subitem columns" : `All columns for this ${boards.length > 1 ? "dashboard" : "Board"}`}</span>
        </Checkbox>
        {table_columns.map((column) => (
          <Checkbox key={column.value} checked={isColumnShown(column.value)} onChange={() => toggleColumn(column.value)}>
            <ChartColumnIcon option={column} size={18} />
            <span className="chart-settings__column-name">{column.label}</span>
          </Checkbox>
        ))}
      </div>
    </>
  );

  // ── Funnel ──
  const status_columns = mergedColumns(boards, STATUS_TYPES);
  const funnel_status = funnelColumn(boards, settings);
  const funnel_measure = series[0];
  const funnel_aggregate: DashboardAggregate = FUNNEL_AGGREGATES.includes(funnel_measure.aggregate) ? funnel_measure.aggregate : "sum";
  const funnel_hidden = settings.funnel_hidden ?? [];

  const toggleStage = (key: string) =>
    onChange({ funnel_hidden: funnel_hidden.includes(key) ? funnel_hidden.filter((entry) => entry !== key) : [...funnel_hidden, key] });

  const renderFunnelX = () => (
    <>
      <span className="chart-settings__label">Select a status column</span>
      <ChartColumnPicker
        value={funnel_status?.key ?? null}
        options={status_columns.map((column) => ({ value: column.key, label: column.label, type: column.type }))}
        aria_label="Status column"
        placeholder="No status column"
        onChange={(value) => value && onChange({ x_axis: value, funnel_order: [], funnel_hidden: [] })}
      />
      {funnel_labels.length > 0 && (
        <ChartSortableList
          items={funnel_labels}
          getKey={(label) => label.key}
          aria_label="Stages"
          onReorder={(keys) => onChange({ funnel_order: keys })}
          renderItem={(label) => (
            <button type="button" role="checkbox" aria-checked={!label.is_hidden} className="chart-settings__stage" onClick={() => toggleStage(label.key)}>
              <CheckMark checked={!label.is_hidden} />
              <span className="chart-settings__group-dot" style={{ background: label.color }} aria-hidden="true" />
              <span className="chart-settings__column-name">{label.label}</span>
            </button>
          )}
        />
      )}
    </>
  );

  const renderFunnelY = () => (
    <>
      <span className="chart-settings__label">Select a number column</span>
      <ChartColumnPicker
        value={funnel_measure.column}
        options={[
          { value: COUNT_SERIES, label: "Count items", icon: <DimensionGlyph kind="count" /> },
          ...number_columns.map((column) => ({ value: column.key, label: column.label, type: column.type })),
        ]}
        aria_label="Number column"
        onChange={(column) => {
          if (!column) return;
          saveSeries([column === COUNT_SERIES ? { column, aggregate: "count" } : { column, aggregate: funnel_aggregate }]);
        }}
      />
      <div className="chart-settings__divider" />
      <span className="chart-settings__label">Calculation</span>
      <div data-disabled={funnel_measure.column === COUNT_SERIES || undefined} className="chart-settings__segmented-wrap">
        <Segmented
          label="Calculation"
          value={funnel_measure.column === COUNT_SERIES ? ("sum" as DashboardAggregate) : funnel_aggregate}
          options={FUNNEL_AGGREGATES.map((value) => ({ value, label: AGGREGATE_LABELS[value] }))}
          onChange={(aggregate) => funnel_measure.column !== COUNT_SERIES && saveSeries([{ ...funnel_measure, aggregate }])}
        />
      </div>
    </>
  );

  const renderFunnelDisplay = () => (
    <>
      <span className="chart-settings__label">Choose how to color the chart bars</span>
      <label className="chart-settings__select-with-icon">
        <select aria-label="Color the bars by" value={settings.funnel_color_mode ?? "blue_green"} onChange={(event) => onChange({ funnel_color_mode: event.target.value as DashboardFunnelColorMode })}>
          {FUNNEL_COLOR_MODES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </label>
      <div className="chart-settings__divider" />
      <OptionCheck checked={settings.show_labels ?? true} label="Show values on the chart" onChange={() => onChange({ show_labels: !(settings.show_labels ?? true) })} />
    </>
  );

  const group_badge = is_all_groups ? undefined : String(picked_groups.length);
  const benchmark_badge = benchmarks.filter((line) => typeof line.value === "number").length || undefined;

  return (
    <div className="chart-settings">
      <Accordion id="type" title="Chart type" open={open} onToggle={toggle}>
        {renderChartType()}
      </Accordion>
      <Accordion id="x_axis" title="X-axis" open={open} onToggle={toggle}>
        {is_funnel ? renderFunnelX() : renderXAxis()}
      </Accordion>
      <Accordion id="y_axis" title="Y-axis" open={open} onToggle={toggle} badge={is_multi && !is_funnel ? String(series.length) : undefined}>
        {is_funnel ? renderFunnelY() : renderYAxis()}
      </Accordion>
      {is_funnel ? (
        <Accordion id="display" title="Display options" open={open} onToggle={toggle}>
          {renderFunnelDisplay()}
        </Accordion>
      ) : (
        <Accordion id="customize" title="Customize" open={open} onToggle={toggle}>
          {renderCustomize()}
        </Accordion>
      )}
      {has_axes && (
        <Accordion id="benchmarks" title="Benchmark lines" open={open} onToggle={toggle} badge={benchmark_badge ? String(benchmark_badge) : undefined}>
          {renderBenchmarks()}
        </Accordion>
      )}
      <Accordion id="groups" title="Groups" open={open} onToggle={toggle} badge={group_badge}>
        {renderGroups()}
      </Accordion>
      <Accordion id="columns" title="Choose which columns to show" open={open} onToggle={toggle} badge={is_all_columns ? undefined : String(picked_columns.length)}>
        {renderColumns()}
      </Accordion>
      {renderFilter && (
        <Accordion id="filter" title="Filter" open={open} onToggle={toggle} badge={filter_badge}>
          {renderFilter()}
        </Accordion>
      )}
    </div>
  );
};

export default ChartSettingsSections;
