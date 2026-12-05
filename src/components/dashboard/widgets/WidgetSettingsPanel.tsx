"use client";
import React, { useMemo, useState } from "react";
import { ChartColumn, ChartColumnStacked, ChartLine, ChartPie, Check, CircleDashed, X } from "lucide-react";
import type { DashboardAggregate, DashboardWidget, DashboardWidgetSettings } from "@/types/dashboard";
import { useDashboardWidgetContext } from "./DashboardWidgetContext";
import { getCatalogEntry } from "./widgetCatalog";
import {
  AGGREGATE_LABELS,
  BOARD_DIMENSION,
  DATE_TYPES,
  DIMENSION_TYPES,
  GROUP_DIMENSION,
  NUMBER_TYPES,
  STATUS_TYPES,
  mergedColumns,
  resolveColumn,
  resolveDimension,
  widgetBoards,
} from "./widgetData";
import { DEFAULT_TIME_ZONES, cityOf } from "./kinds/ClockWidget";

const CHART_TYPES = [
  { value: "bar", label: "Bar", Icon: ChartColumn },
  { value: "stacked_bar", label: "Stacked", Icon: ChartColumnStacked },
  { value: "line", label: "Line", Icon: ChartLine },
  { value: "pie", label: "Pie", Icon: ChartPie },
  { value: "donut", label: "Donut", Icon: CircleDashed },
] as const;

const ACCENTS = ["#0073ea", "#00c875", "#fdab3d", "#e2445c", "#a25ddc", "#323338"];
const TEXT_BACKGROUNDS = ["#ffffff", "#fff4cc", "#e6f0ff", "#dcf5e9", "#fde8ec", "#efe6fa"];

const Field: React.FC<{ label: string; children: React.ReactNode; hint?: string }> = ({ label, children, hint }) => (
  <label className="widget-settings__field">
    <span className="widget-settings__label">{label}</span>
    {children}
    {hint && <small className="widget-settings__hint">{hint}</small>}
  </label>
);

type SelectOption = { value: string; label: string };

const Select: React.FC<{ value: string; options: SelectOption[]; onChange: (value: string) => void; label: string }> = ({ value, options, onChange, label }) => (
  <select className="widget-settings__select" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}>
    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ))}
  </select>
);

const Swatches: React.FC<{ colors: string[]; value: string; onChange: (color: string) => void; label: string }> = ({ colors, value, onChange, label }) => (
  <div className="widget-settings__swatches" role="radiogroup" aria-label={label}>
    {colors.map((color) => (
      <button
        key={color}
        type="button"
        role="radio"
        aria-checked={value === color}
        aria-label={color}
        style={{ background: color }}
        onClick={() => onChange(color)}
      >
        {value === color && <Check size={13} />}
      </button>
    ))}
  </div>
);

const supportedTimeZones = (): string[] => {
  try {
    return (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("timeZone") ?? DEFAULT_TIME_ZONES;
  } catch {
    return DEFAULT_TIME_ZONES;
  }
};

export type WidgetSettingsPanelProps = {
  widget: DashboardWidget;
  onChange: (changes: DashboardWidgetSettings) => void;
  onClose: () => void;
};

/**
 * The settings side panel of a widget (monday.com opens it next to the widget in full screen):
 * which boards it reads and how, per kind. Every change shows on the widget right away.
 */
const WidgetSettingsPanel: React.FC<WidgetSettingsPanelProps> = ({ widget, onChange, onClose }) => {
  const { data, source } = useDashboardWidgetContext();
  const settings = widget.settings;
  const entry = getCatalogEntry(widget.kind);
  const boards = useMemo(() => (data ? widgetBoards(data, settings) : []), [data, settings]);
  const [zone_to_add, setZoneToAdd] = useState("");

  const columnOptions = (types: string[]): SelectOption[] =>
    mergedColumns(boards, types).map((column) => ({ value: column.key, label: column.label }));

  const renderBoards = () => {
    if (!entry.needs_boards || !data || data.boards.length < 2) return null;
    const picked = settings.board_ids ?? [];
    const toggle = (board_id: number) => {
      const current = picked.length === 0 ? data.boards.map((board) => board.id) : picked;
      const next = current.includes(board_id) ? current.filter((id) => id !== board_id) : [...current, board_id];
      onChange({ board_ids: next.length === data.boards.length || next.length === 0 ? [] : next });
    };
    return (
      <fieldset className="widget-settings__section">
        <legend>Boards</legend>
        <ul className="widget-settings__boards">
          {data.boards.map((board) => {
            const is_on = picked.length === 0 || picked.includes(board.id);
            return (
              <li key={board.id}>
                <button type="button" role="checkbox" aria-checked={is_on} onClick={() => toggle(board.id)}>
                  <span className="widget-settings__check" data-checked={is_on || undefined}>
                    {is_on && <Check size={12} />}
                  </span>
                  {board.label}
                </button>
              </li>
            );
          })}
        </ul>
      </fieldset>
    );
  };

  const renderChart = () => {
    const dimension_options: SelectOption[] = [
      ...columnOptions(DIMENSION_TYPES),
      { value: GROUP_DIMENSION, label: "Group" },
      { value: BOARD_DIMENSION, label: "Board" },
    ];
    const x_axis = resolveDimension(boards, settings.x_axis);
    const aggregate = settings.aggregate ?? "count";
    const numbers = columnOptions(NUMBER_TYPES);
    const value_column = resolveColumn(boards, settings.value_column, NUMBER_TYPES);
    const uses_dates = [x_axis.column?.type, mergedColumns(boards).find((column) => column.key === settings.split_by)?.type].some(
      (type) => type && DATE_TYPES.includes(type)
    );

    return (
      <>
        <fieldset className="widget-settings__section">
          <legend>Chart type</legend>
          <div className="widget-settings__chart-types">
            {CHART_TYPES.map(({ value, label, Icon }) => (
              <button key={value} type="button" aria-pressed={(settings.chart_type ?? "bar") === value} onClick={() => onChange({ chart_type: value })}>
                <Icon size={20} />
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="widget-settings__section">
          <legend>Data</legend>
          <Field label="X-Axis">
            <Select label="X-Axis" value={x_axis.key} options={dimension_options} onChange={(value) => onChange({ x_axis: value })} />
          </Field>
          <Field label="Y-Axis">
            <Select
              label="Y-Axis"
              value={aggregate}
              options={[
                { value: "count", label: "Count items" },
                ...(numbers.length > 0
                  ? (["sum", "average", "median", "min", "max"] as DashboardAggregate[]).map((value) => ({ value, label: AGGREGATE_LABELS[value] }))
                  : []),
              ]}
              onChange={(value) => onChange({ aggregate: value as DashboardAggregate })}
            />
          </Field>
          {aggregate !== "count" && value_column && (
            <Field label="Of column">
              <Select label="Of column" value={value_column.key} options={numbers} onChange={(value) => onChange({ value_column: value })} />
            </Field>
          )}
          <Field label="Split by" hint="Stacks or colors each bar by a second column.">
            <Select
              label="Split by"
              value={settings.split_by ?? ""}
              options={[{ value: "", label: "None" }, ...dimension_options.filter((option) => option.value !== x_axis.key)]}
              onChange={(value) => onChange({ split_by: value || null })}
            />
          </Field>
          {uses_dates && (
            <Field label="Group dates by">
              <Select
                label="Group dates by"
                value={settings.date_bucket ?? "month"}
                options={[
                  { value: "week", label: "Week" },
                  { value: "month", label: "Month" },
                ]}
                onChange={(value) => onChange({ date_bucket: value as "week" | "month" })}
              />
            </Field>
          )}
          <button type="button" role="switch" aria-checked={settings.show_labels ?? true} className="widget-settings__switch" onClick={() => onChange({ show_labels: !(settings.show_labels ?? true) })}>
            <span />
            Show values on the chart
          </button>
        </fieldset>
      </>
    );
  };

  const renderNumbers = () => {
    const numbers = columnOptions(NUMBER_TYPES);
    const aggregate = settings.aggregate ?? (numbers.length > 0 ? "sum" : "count");
    const value_column = resolveColumn(boards, settings.value_column, NUMBER_TYPES);
    return (
      <>
        <fieldset className="widget-settings__section">
          <legend>Calculation</legend>
          <Field label="Function">
            <Select
              label="Function"
              value={aggregate}
              options={[
                { value: "count", label: "Count items" },
                ...(numbers.length > 0
                  ? (["sum", "average", "median", "min", "max"] as DashboardAggregate[]).map((value) => ({ value, label: AGGREGATE_LABELS[value] }))
                  : []),
              ]}
              onChange={(value) => onChange({ aggregate: value as DashboardAggregate })}
            />
          </Field>
          {aggregate !== "count" && value_column && (
            <Field label="Column">
              <Select label="Column" value={value_column.key} options={numbers} onChange={(value) => onChange({ value_column: value })} />
            </Field>
          )}
        </fieldset>
        <fieldset className="widget-settings__section">
          <legend>Format</legend>
          <div className="widget-settings__row">
            <Field label="Unit">
              <input
                className="widget-settings__input"
                value={settings.unit ?? ""}
                maxLength={8}
                placeholder="$, %, hrs"
                onChange={(event) => onChange({ unit: event.target.value })}
              />
            </Field>
            <Field label="Position">
              <Select
                label="Unit position"
                value={settings.unit_position ?? "left"}
                options={[
                  { value: "left", label: "Left" },
                  { value: "right", label: "Right" },
                ]}
                onChange={(value) => onChange({ unit_position: value as "left" | "right" })}
              />
            </Field>
          </div>
          <Field label="Decimal places">
            <Select
              label="Decimal places"
              value={String(settings.decimals ?? 0)}
              options={[0, 1, 2, 3].map((value) => ({ value: String(value), label: String(value) }))}
              onChange={(value) => onChange({ decimals: Number(value) })}
            />
          </Field>
          <Field label="Color">
            <Swatches label="Color" colors={ACCENTS} value={settings.accent ?? ACCENTS[0]} onChange={(accent) => onChange({ accent })} />
          </Field>
        </fieldset>
      </>
    );
  };

  const renderColumnPicker = (label: string, setting: "status_column" | "date_column" | "file_column", types: string[], allow_all = false) => {
    const options = columnOptions(types);
    if (options.length === 0) return <p className="widget-settings__hint">No matching columns on these boards.</p>;
    const resolved = allow_all ? null : resolveColumn(boards, settings[setting], types);
    return (
      <Field label={label}>
        <Select
          label={label}
          value={allow_all ? (settings[setting] ?? "") : (resolved?.key ?? "")}
          options={allow_all ? [{ value: "", label: "All files columns" }, ...options] : options}
          onChange={(value) => onChange({ [setting]: value || null })}
        />
      </Field>
    );
  };

  const renderDated = (types: string[]) => (
    <fieldset className="widget-settings__section">
      <legend>Data</legend>
      {renderColumnPicker(widget.kind === "gantt" ? "Timeline column" : "Date column", "date_column", types)}
      <Field label="Color items by">
        <Select
          label="Color items by"
          value={settings.color_by ?? (widget.kind === "gantt" ? "group" : "status")}
          options={[
            { value: "status", label: "Status" },
            { value: "group", label: "Group" },
            { value: "board", label: "Board" },
          ]}
          onChange={(value) => onChange({ color_by: value as "status" | "group" | "board" })}
        />
      </Field>
      {(settings.color_by ?? (widget.kind === "gantt" ? "group" : "status")) === "status" && renderColumnPicker("Status column", "status_column", STATUS_TYPES)}
    </fieldset>
  );

  const renderClock = () => {
    const zones = settings.time_zones?.length ? settings.time_zones : DEFAULT_TIME_ZONES;
    const available = supportedTimeZones().filter((zone) => !zones.includes(zone));
    return (
      <fieldset className="widget-settings__section">
        <legend>Cities</legend>
        <ul className="widget-settings__zones">
          {zones.map((zone) => (
            <li key={zone}>
              <span>
                {cityOf(zone)} <small>{zone}</small>
              </span>
              <button type="button" aria-label={`Remove ${cityOf(zone)}`} onClick={() => onChange({ time_zones: zones.filter((entry) => entry !== zone) })}>
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
        <div className="widget-settings__row">
          <select className="widget-settings__select" value={zone_to_add} onChange={(event) => setZoneToAdd(event.target.value)} aria-label="Add a city">
            <option value="">Add a city</option>
            {available.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="widget-settings__add"
            disabled={!zone_to_add || zones.length >= 12}
            onClick={() => {
              onChange({ time_zones: [...zones, zone_to_add] });
              setZoneToAdd("");
            }}
          >
            Add
          </button>
        </div>
      </fieldset>
    );
  };

  const toLocalInput = (iso: string | null | undefined): string => {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const offset = date.getTimezoneOffset() * 60_000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
  };

  const renderKind = () => {
    switch (widget.kind) {
      case "chart":
        return renderChart();
      case "numbers":
        return renderNumbers();
      case "battery":
        return (
          <fieldset className="widget-settings__section">
            <legend>Data</legend>
            {renderColumnPicker("Status column", "status_column", [...STATUS_TYPES, "checkbox"])}
            <p className="widget-settings__hint">Items with the &ldquo;Done&rdquo; or the green label count as done.</p>
          </fieldset>
        );
      case "calendar":
        return renderDated(DATE_TYPES);
      case "gantt":
        return renderDated(["timeline", "date"]);
      case "files_gallery":
        return (
          <fieldset className="widget-settings__section">
            <legend>Data</legend>
            {renderColumnPicker("Files column", "file_column", ["files"], true)}
          </fieldset>
        );
      case "text":
        return (
          <fieldset className="widget-settings__section">
            <legend>Style</legend>
            <Field label="Background">
              <Swatches label="Background" colors={TEXT_BACKGROUNDS} value={settings.background ?? TEXT_BACKGROUNDS[0]} onChange={(background) => onChange({ background })} />
            </Field>
            <Field label="Text">
              <textarea
                className="widget-settings__textarea"
                value={settings.content ?? ""}
                maxLength={10000}
                rows={6}
                onChange={(event) => onChange({ content: event.target.value })}
              />
            </Field>
          </fieldset>
        );
      case "countdown":
        return (
          <fieldset className="widget-settings__section">
            <legend>Count down to</legend>
            <Field label="Date and time">
              <input
                type="datetime-local"
                className="widget-settings__input"
                value={toLocalInput(settings.target_at)}
                onChange={(event) => onChange({ target_at: event.target.value ? new Date(event.target.value).toISOString() : null })}
              />
            </Field>
          </fieldset>
        );
      case "clock":
        return renderClock();
      default:
        return null;
    }
  };

  return (
    <aside className="widget-settings" aria-label={`${widget.title} settings`}>
      <header className="widget-settings__head">
        <h2>Settings</h2>
        <button type="button" className="widget-icon-button" onClick={onClose} aria-label="Close settings">
          <X size={18} />
        </button>
      </header>
      <div className="widget-settings__body shell-scrollbar">
        {renderBoards()}
        {renderKind()}
        {widget.kind === "table" && source === "dashboard" && (!data || data.boards.length < 2) && <p className="widget-settings__hint">Connect more boards to choose which ones this table shows.</p>}
      </div>
    </aside>
  );
};

export default WidgetSettingsPanel;
