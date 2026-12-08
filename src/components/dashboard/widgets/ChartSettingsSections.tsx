"use client";
import React, { useState } from "react";
import { ChartColumn, ChartColumnStacked, ChartLine, ChartPie, Check, ChevronDown, CircleDashed, Hash, ListOrdered, Plus, X } from "lucide-react";
import type {
  DashboardAggregate,
  DashboardChartSeriesSetting,
  DashboardChartSort,
  DashboardDataBoard,
  DashboardDateBucket,
  DashboardWidgetSettings,
  DashboardYAxisMode,
} from "@/types/dashboard";
import {
  AGGREGATE_LABELS,
  BOARD_DIMENSION,
  COUNT_SERIES,
  DATE_TYPES,
  DIMENSION_TYPES,
  GROUP_DIMENSION,
  MAX_CHART_SERIES,
  MEASURE_PALETTE,
  NUMBER_TYPES,
  chartSeriesSettings,
  mergedColumns,
  resolveDimension,
} from "./widgetData";

const CHART_TYPES = [
  { value: "bar", label: "Bar", Icon: ChartColumn },
  { value: "stacked_bar", label: "Stacked", Icon: ChartColumnStacked },
  { value: "line", label: "Line", Icon: ChartLine },
  { value: "pie", label: "Pie", Icon: ChartPie },
  { value: "donut", label: "Donut", Icon: CircleDashed },
] as const;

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

type SectionId = "type" | "x_axis" | "y_axis" | "customize" | "filter";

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
const ChartSettingsSections: React.FC<ChartSettingsSectionsProps> = ({ boards, settings, onChange, renderFilter, filter_badge }) => {
  const [open, setOpen] = useState<SectionId[]>(["x_axis", "y_axis"]);
  const [color_picker_index, setColorPickerIndex] = useState<number | null>(null);
  const toggle = (id: SectionId) => setOpen((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));

  const chart_type = settings.chart_type ?? "bar";
  const is_pie = chart_type === "pie" || chart_type === "donut";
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

  return (
    <div className="chart-settings">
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
        {uses_dates && (
          <>
            <span className="chart-settings__label">Group dates by</span>
            <Segmented label="Group dates by" value={settings.date_bucket ?? "month"} options={DATE_BUCKETS} onChange={(date_bucket) => onChange({ date_bucket })} />
          </>
        )}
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

      <Accordion id="customize" title="Customize" open={open} onToggle={toggle}>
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
        <div className="chart-settings__divider" />
        <Checkbox checked={settings.show_empty_values ?? false} onChange={() => onChange({ show_empty_values: !(settings.show_empty_values ?? false) })}>
          <span className="chart-settings__column-name">Show empty values</span>
        </Checkbox>
        <Checkbox checked={settings.show_labels ?? true} onChange={() => onChange({ show_labels: !(settings.show_labels ?? true) })}>
          <span className="chart-settings__column-name">Show values on the chart</span>
        </Checkbox>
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
