"use client";
import React, { useMemo, useState } from "react";
import { ChartColumn, ChartColumnStacked, ChartLine, ChartPie, Check, ChevronDown, CircleDashed, Filter as FunnelIcon, Hash, ListOrdered, Plus, RotateCcw, Search, X } from "lucide-react";
import type {
  DashboardAggregate,
  DashboardChartSeriesSetting,
  DashboardChartSort,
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
  TOP_GROUP,
  buildChart,
  buildFunnel,
  chartGroupKey,
  chartSeriesSettings,
  funnelColumn,
  mergedColumns,
  resolveDimension,
  type ChartCategory,
  type FunnelLabel,
  type WidgetFilter,
} from "./widgetData";
import ChartColorPicker from "./ChartColorPicker";
import ChartSortableList from "./ChartSortableList";

const CHART_TYPES = [
  { value: "bar", label: "Bar", Icon: ChartColumn },
  { value: "stacked_bar", label: "Stacked", Icon: ChartColumnStacked },
  { value: "line", label: "Line", Icon: ChartLine },
  { value: "pie", label: "Pie", Icon: ChartPie },
  { value: "donut", label: "Donut", Icon: CircleDashed },
  { value: "funnel", label: "Funnel", Icon: FunnelIcon },
] as const;

const FUNNEL_COLOR_MODES: { value: DashboardFunnelColorMode; label: string }[] = [
  { value: "status", label: "Status label colors" },
  { value: "green", label: "Green" },
  { value: "blue_green", label: "Blue, green last stage" },
];

/** Settings lists categories from every item, whatever filter is on. */
const ALL_ITEMS_FILTER: WidgetFilter = { search_query: "", person_ids: [], board_filters: {}, current_person_id: null };

/** Long label lists get a search box, like monday's "Customize labels". */
const LABEL_SEARCH_MIN = 8;

const NUMBER_FUNCTIONS: DashboardAggregate[] = ["sum", "average", "median", "min", "max"];

const SORT_OPTIONS: { value: DashboardChartSort; label: string }[] = [
  { value: "default", label: "Default" },
  { value: "x_asc", label: "X-axis ascending" },
  { value: "x_desc", label: "X-axis descending" },
  { value: "y_asc", label: "Y-axis ascending" },
  { value: "y_desc", label: "Y-axis descending" },
];

const DATE_BUCKETS: { value: DashboardDateBucket; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

type SectionId = "type" | "x_axis" | "y_axis" | "more" | "customize" | "groups" | "display" | "filter";

/** A collapsible box of the settings panel, like monday's "X Axis" / "Y Axis" boxes. */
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

const Checkbox: React.FC<{ checked: boolean; onChange: () => void; children: React.ReactNode; disabled?: boolean }> = ({ checked, onChange, children, disabled }) => (
  <button type="button" role="checkbox" aria-checked={checked} disabled={disabled} className="chart-settings__check-row" onClick={onChange}>
    {children}
    <span className="widget-settings__check" data-checked={checked || undefined}>
      {checked && <Check size={12} />}
    </span>
  </button>
);

const Switch: React.FC<{ checked: boolean; onChange: () => void; children: React.ReactNode }> = ({ checked, onChange, children }) => (
  <button type="button" role="switch" aria-checked={checked} className="chart-settings__switch" onClick={onChange}>
    <span className="chart-settings__column-name">{children}</span>
    <span className="chart-settings__switch-track" aria-hidden="true" />
  </button>
);

const NumbersGlyph: React.FC = () => (
  <span className="chart-settings__glyph" aria-hidden="true">
    <Hash size={12} strokeWidth={2.5} />
  </span>
);

const CountGlyph: React.FC = () => (
  <span className="chart-settings__glyph chart-settings__glyph--count" aria-hidden="true">
    <ListOrdered size={12} strokeWidth={2.5} />
  </span>
);

export type ChartSettingsSectionsProps = {
  boards: DashboardDataBoard[];
  /** The widget's data, for the label lists (Customize labels, funnel stages). */
  data?: DashboardWidgetData | null;
  settings: DashboardWidgetSettings;
  onChange: (changes: DashboardWidgetSettings) => void;
  /** The widget's own filter (a dashboard chart). The board Chart tab filters from its toolbar instead. */
  renderFilter?: () => React.ReactNode;
  filter_badge?: string;
};

/**
 * The chart part of the settings panel, laid out like monday.com's chart settings: Chart type,
 * X Axis, Y Axis ("All at once" with one calculation function, or "One by one" with a function,
 * label and color per column), Customize (sort, empty values, values on bars) and Filter.
 */
const ChartSettingsSections: React.FC<ChartSettingsSectionsProps> = ({ boards, data = null, settings, onChange, renderFilter, filter_badge }) => {
  const [open, setOpen] = useState<SectionId[]>(["x_axis", "y_axis"]);
  const [color_picker_index, setColorPickerIndex] = useState<number | null>(null);
  const [label_search, setLabelSearch] = useState("");
  const toggle = (id: SectionId) => setOpen((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));

  const chart_type = settings.chart_type ?? "bar";
  const is_pie = chart_type === "pie" || chart_type === "donut";
  const is_funnel = chart_type === "funnel";
  const x_axis = resolveDimension(boards, settings.x_axis);
  const dimension_columns = mergedColumns(boards, DIMENSION_TYPES);
  const number_columns = mergedColumns(boards, NUMBER_TYPES);
  const series = chartSeriesSettings(boards, settings);
  const mode: DashboardYAxisMode = settings.y_axis_mode ?? (series.length > 1 && new Set(series.map((entry) => entry.aggregate)).size > 1 ? "one_by_one" : "all_at_once");
  const shared_aggregate: DashboardAggregate = series.find((entry) => entry.aggregate !== "count")?.aggregate ?? "sum";
  const is_multi = series.length > 1;
  const split_column = mergedColumns(boards).find((column) => column.key === settings.split_by);
  const uses_dates = [x_axis.column?.type, is_multi ? undefined : split_column?.type].some((type) => type && DATE_TYPES.includes(type));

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
    () => ({ ...settings, board_filters: undefined, group_ids: undefined, sort_by: "default" as const, is_cumulative: false }),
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

  const renderAllAtOnce = () => (
    <>
      <div className="chart-settings__label">Column</div>
      <div className="chart-settings__columns">
        <Checkbox checked={isPicked(COUNT_SERIES)} onChange={() => togglePicked(COUNT_SERIES)}>
          <CountGlyph />
          <span className="chart-settings__column-name">Count items</span>
        </Checkbox>
        {number_columns.map((column) => (
          <Checkbox
            key={column.key}
            checked={isPicked(column.key)}
            disabled={!isPicked(column.key) && series.length >= MAX_CHART_SERIES}
            onChange={() => togglePicked(column.key)}
          >
            <NumbersGlyph />
            <span className="chart-settings__column-name">{column.label}</span>
            {boards.length > 1 && <span className="chart-settings__column-count">({column.ids_by_board.size}/{boards.length})</span>}
          </Checkbox>
        ))}
        {number_columns.length === 0 && <p className="widget-settings__hint">Add a Numbers column to chart totals.</p>}
      </div>
      {series.some((entry) => entry.column !== COUNT_SERIES) && (
        <>
          <div className="chart-settings__label">Calculation function</div>
          <Segmented
            label="Calculation function"
            size="sm"
            value={shared_aggregate}
            options={NUMBER_FUNCTIONS.map((value) => ({ value, label: AGGREGATE_LABELS[value] }))}
            onChange={(aggregate) => saveSeries(series.map((entry) => (entry.column === COUNT_SERIES ? entry : { ...entry, aggregate })))}
          />
        </>
      )}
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
                    aria-label="Calculation function"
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

  // ── Customization ──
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

  const renderLabelRow = (category: ChartCategory) => (
    <div className="chart-settings__label-row">
      <ChartColorPicker
        color={category.color}
        base_color={category.base_color}
        aria_label={`Color of ${category.label}`}
        onChange={(color) => styleCategory(category.key, { color })}
      />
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

  const renderCustomize = () => (
    <>
      <div className="chart-settings__row-head">
        <span className="chart-settings__label">Customize labels</span>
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
          is_disabled={!is_manual_order || search !== ""}
          aria_label="Labels"
          onReorder={(keys) => onChange({ category_order: keys })}
        />
      )}
      {!is_manual_order && categories.length > 1 && <p className="widget-settings__hint">Set Sort by to Default to drag labels.</p>}
    </>
  );

  // ── More settings ──
  const supports_trend = chart_type === "bar" || chart_type === "stacked_bar" || chart_type === "line";
  const has_benchmark = settings.benchmark_value !== null && settings.benchmark_value !== undefined;

  const renderMore = () => (
    <>
      <label className="widget-settings__field">
        <span className="chart-settings__label">Sort by</span>
        <select className="widget-settings__select" aria-label="Sort by" value={settings.sort_by ?? "default"} onChange={(event) => onChange({ sort_by: event.target.value as DashboardChartSort })}>
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {uses_dates && (
        <>
          <span className="chart-settings__label">Group dates by</span>
          <Segmented label="Group dates by" value={settings.date_bucket ?? "month"} options={DATE_BUCKETS} onChange={(date_bucket) => onChange({ date_bucket })} />
        </>
      )}
      <div className="chart-settings__divider" />
      {supports_trend && (
        <Switch checked={settings.is_cumulative ?? false} onChange={() => onChange({ is_cumulative: !(settings.is_cumulative ?? false) })}>
          Cumulative
        </Switch>
      )}
      {supports_trend && (
        <>
          <Switch checked={has_benchmark} onChange={() => onChange(has_benchmark ? { benchmark_value: null } : { benchmark_value: 0 })}>
            Benchmark
          </Switch>
          {has_benchmark && (
            <div className="chart-settings__benchmark">
              <input
                className="widget-settings__input"
                type="number"
                inputMode="decimal"
                aria-label="Benchmark value"
                placeholder="Value"
                value={settings.benchmark_value ?? ""}
                onChange={(event) => onChange({ benchmark_value: event.target.value === "" ? 0 : Number(event.target.value) })}
              />
              <input
                className="widget-settings__input"
                aria-label="Benchmark label"
                placeholder="Benchmark"
                maxLength={40}
                value={settings.benchmark_label ?? ""}
                onChange={(event) => onChange({ benchmark_label: event.target.value || null })}
              />
            </div>
          )}
        </>
      )}
      <Switch checked={settings.show_empty_values ?? false} onChange={() => onChange({ show_empty_values: !(settings.show_empty_values ?? false) })}>
        Show empty values
      </Switch>
      <Switch checked={settings.show_labels ?? true} onChange={() => onChange({ show_labels: !(settings.show_labels ?? true) })}>
        Show values on the chart
      </Switch>
    </>
  );

  // ── Choose groups ──
  const picked_groups = settings.group_ids ?? [];
  const is_all_groups = picked_groups.length === 0;
  const all_group_keys = boards.flatMap((board) => board.groups.map((group) => chartGroupKey(board.id, group.id)));

  const toggleGroup = (key: string) => {
    const current = is_all_groups ? all_group_keys : picked_groups;
    const next = current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key];
    const covers_all = all_group_keys.every((entry) => next.includes(entry));
    onChange({ group_ids: covers_all || next.length === 0 ? [] : next });
  };

  const renderGroups = () => (
    <>
      <Checkbox checked={is_all_groups} onChange={() => onChange({ group_ids: [] })}>
        <span className="chart-settings__column-name">All groups</span>
      </Checkbox>
      {boards.map((board) => {
        const top = board.groups[0];
        const top_key = chartGroupKey(board.id, TOP_GROUP);
        return (
          <div key={board.id} className="chart-settings__groups">
            {boards.length > 1 && <div className="chart-settings__board-name">{board.label}</div>}
            {top && (
              <Checkbox checked={picked_groups.includes(top_key)} onChange={() => onChange({ group_ids: picked_groups.includes(top_key) ? picked_groups.filter((key) => key !== top_key) : [...picked_groups, top_key] })}>
                <span className="chart-settings__column-name">Top group (currently &apos;{top.name}&apos;)</span>
              </Checkbox>
            )}
            {board.groups.map((group) => {
              const key = chartGroupKey(board.id, group.id);
              return (
                <Checkbox key={key} checked={is_all_groups || picked_groups.includes(key)} onChange={() => toggleGroup(key)}>
                  <span className="chart-settings__group-dot" style={{ background: group.color || "#579bfc" }} aria-hidden="true" />
                  <span className="chart-settings__column-name">{group.name}</span>
                </Checkbox>
              );
            })}
          </div>
        );
      })}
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
      <label className="widget-settings__field">
        <span className="chart-settings__label">Status column</span>
        <select
          className="widget-settings__select"
          aria-label="Status column"
          value={funnel_status?.key ?? ""}
          onChange={(event) => onChange({ x_axis: event.target.value, funnel_order: [], funnel_hidden: [] })}
        >
          {status_columns.length === 0 && <option value="">No status column</option>}
          {status_columns.map((column) => (
            <option key={column.key} value={column.key}>
              {column.label}
            </option>
          ))}
        </select>
      </label>
      {funnel_labels.length > 0 && (
        <>
          <span className="chart-settings__label">Stages</span>
          <ChartSortableList
            items={funnel_labels}
            getKey={(label) => label.key}
            aria_label="Stages"
            onReorder={(keys) => onChange({ funnel_order: keys })}
            renderItem={(label) => (
              <button type="button" role="checkbox" aria-checked={!label.is_hidden} className="chart-settings__stage" onClick={() => toggleStage(label.key)}>
                <span className="widget-settings__check" data-checked={!label.is_hidden || undefined}>
                  {!label.is_hidden && <Check size={12} />}
                </span>
                <span className="chart-settings__group-dot" style={{ background: label.color }} aria-hidden="true" />
                <span className="chart-settings__column-name">{label.label}</span>
              </button>
            )}
          />
        </>
      )}
    </>
  );

  const renderFunnelY = () => (
    <>
      <label className="widget-settings__field">
        <span className="chart-settings__label">Numbers column</span>
        <select
          className="widget-settings__select"
          aria-label="Numbers column"
          value={funnel_measure.column}
          onChange={(event) => {
            const column = event.target.value;
            saveSeries([column === COUNT_SERIES ? { column, aggregate: "count" } : { column, aggregate: funnel_aggregate }]);
          }}
        >
          {column_options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <span className="chart-settings__label">Calculation function</span>
      <div data-disabled={funnel_measure.column === COUNT_SERIES || undefined} className="chart-settings__segmented-wrap">
        <Segmented
          label="Calculation function"
          value={funnel_measure.column === COUNT_SERIES ? ("sum" as DashboardAggregate) : funnel_aggregate}
          options={FUNNEL_AGGREGATES.map((value) => ({ value, label: AGGREGATE_LABELS[value] }))}
          onChange={(aggregate) => funnel_measure.column !== COUNT_SERIES && saveSeries([{ ...funnel_measure, aggregate }])}
        />
      </div>
    </>
  );

  const renderFunnelDisplay = () => (
    <label className="widget-settings__field">
      <span className="chart-settings__label">Color the bars by</span>
      <select
        className="widget-settings__select"
        aria-label="Color the bars by"
        value={settings.funnel_color_mode ?? "blue_green"}
        onChange={(event) => onChange({ funnel_color_mode: event.target.value as DashboardFunnelColorMode })}
      >
        {FUNNEL_COLOR_MODES.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );

  const group_badge = is_all_groups ? undefined : String(picked_groups.length);
  const type_section = (
    <Accordion id="type" title="Chart type" open={open} onToggle={toggle}>
      <div className="widget-settings__chart-types">
        {CHART_TYPES.map(({ value, label, Icon }) => (
          <button key={value} type="button" aria-pressed={chart_type === value} onClick={() => onChange({ chart_type: value })}>
            <Icon size={20} />
            {label}
          </button>
        ))}
      </div>
      {is_pie && is_multi && <p className="widget-settings__hint">Pie and donut charts show the first Y-axis column.</p>}
    </Accordion>
  );
  const groups_section = (
    <Accordion id="groups" title="Choose groups" open={open} onToggle={toggle} badge={group_badge}>
      {renderGroups()}
    </Accordion>
  );
  const filter_section = renderFilter && (
    <Accordion id="filter" title="Filter" open={open} onToggle={toggle} badge={filter_badge}>
      {renderFilter()}
    </Accordion>
  );

  if (is_funnel) {
    return (
      <div className="chart-settings">
        {type_section}
        <Accordion id="x_axis" title="X Axis" open={open} onToggle={toggle}>
          {renderFunnelX()}
        </Accordion>
        <Accordion id="y_axis" title="Y Axis" open={open} onToggle={toggle}>
          {renderFunnelY()}
        </Accordion>
        <Accordion id="display" title="Display options" open={open} onToggle={toggle}>
          {renderFunnelDisplay()}
          <Switch checked={settings.show_labels ?? true} onChange={() => onChange({ show_labels: !(settings.show_labels ?? true) })}>
            Show values on the chart
          </Switch>
        </Accordion>
        {groups_section}
        {filter_section}
      </div>
    );
  }

  return (
    <div className="chart-settings">
      {type_section}

      <Accordion id="x_axis" title="X Axis" open={open} onToggle={toggle}>
        <label className="widget-settings__field">
          <span className="chart-settings__label">Column</span>
          <select className="widget-settings__select" aria-label="X-Axis" value={x_axis.key} onChange={(event) => onChange({ x_axis: event.target.value })}>
            {dimension_columns.map((column) => (
              <option key={column.key} value={column.key}>
                {column.label}
              </option>
            ))}
            <option value={GROUP_DIMENSION}>Group</option>
            <option value={BOARD_DIMENSION}>Board</option>
          </select>
        </label>
      </Accordion>

      <Accordion id="y_axis" title="Y Axis" open={open} onToggle={toggle} badge={is_multi ? String(series.length) : undefined}>
        <span className="chart-settings__label">Choose how to pick columns</span>
        <Segmented
          label="Choose how to pick columns"
          value={mode}
          options={[
            { value: "all_at_once", label: "All at once" },
            { value: "one_by_one", label: "One by one" },
          ]}
          onChange={changeMode}
        />
        {mode === "all_at_once" ? renderAllAtOnce() : renderOneByOne()}

        <div className="chart-settings__divider" />
        <label className="widget-settings__field">
          <span className="chart-settings__label">Split by</span>
          <select
            className="widget-settings__select"
            aria-label="Split by"
            value={is_multi ? "" : (settings.split_by ?? "")}
            disabled={is_multi || is_pie}
            onChange={(event) => onChange({ split_by: event.target.value || null })}
          >
            <option value="">None</option>
            {dimension_columns
              .filter((column) => column.key !== x_axis.key)
              .map((column) => (
                <option key={column.key} value={column.key}>
                  {column.label}
                </option>
              ))}
            {x_axis.key !== GROUP_DIMENSION && <option value={GROUP_DIMENSION}>Group</option>}
            {x_axis.key !== BOARD_DIMENSION && <option value={BOARD_DIMENSION}>Board</option>}
          </select>
          {is_multi && <small className="widget-settings__hint">Available with one Y-axis column.</small>}
        </label>
      </Accordion>

      <Accordion id="more" title="More settings" open={open} onToggle={toggle}>
        {renderMore()}
      </Accordion>

      <Accordion id="customize" title="Customization" open={open} onToggle={toggle}>
        {renderCustomize()}
      </Accordion>

      {groups_section}
      {filter_section}
    </div>
  );
};

export default ChartSettingsSections;
