import { COLUMN_KIND_SWATCH } from "@/components/board/columnTypes";
import {
  BOARD_FILTER_GROUP_FIELD_ID,
  buildAdvancedFilterMatcher,
  buildQuickFilterFacets,
  isRuleApplicable,
} from "@/components/board/toolbar/filterEngine";
import type {
  BoardFilterContext,
  BoardFilterField,
  BoardFilterFieldKind,
  BoardPersonOption,
  BoardQuickFilterFacet,
  BoardQuickFilterFacetOption,
} from "@/components/board/toolbar/types";
import type { BoardColumnKind } from "@/components/board/columnTypes";
import type { DashboardBoardFilter, DashboardDataBoard, DashboardDataItem, DashboardDataPerson } from "@/types/dashboard";

/**
 * The dashboard "Filter" panel's engine, like monday.com: pick a connected board, then the
 * columns and values to filter it by. Each board keeps its own Quick and Advanced filters with
 * that board's column ids, so the very same state:
 *
 * - narrows every widget here, through the board filter engine (`filterEngine.ts`), and
 * - is handed to the Table widget's embedded board, whose server filter evaluates it.
 *
 * Fields mirror `buildBoardFilterFields` (Name, Group, then each column), limited to the
 * column types the widget data carries.
 */

/** The board engine's id for the item name field, see `ITEM_COLUMN_ID` in TableBoardView. */
export const NAME_FIELD_ID = "name";

const KIND_BY_TYPE: Record<string, BoardFilterFieldKind> = {
  status: "option",
  label: "option",
  dropdown: "option",
  people: "people",
  date: "date",
  timeline: "date",
  number: "number",
  rating: "number",
  checkbox: "checkbox",
  text: "text",
};

const RATING_OPTIONS: BoardQuickFilterFacetOption[] = [5, 4, 3, 2, 1].map((stars) => ({
  id: String(stars),
  label: stars === 1 ? "1 star" : `${stars} stars`,
  dot_color: "#e29703",
}));

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}/;
const toDay = (raw: unknown): string | null => (typeof raw === "string" && DAY_PATTERN.test(raw) ? raw.slice(0, 10) : null);

const isEmpty = (value: unknown) => value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

const valueIds = (type: string, value: unknown): string[] => {
  if (isEmpty(value)) return [];
  if (type === "status" || type === "label") return [String(value)];
  return Array.isArray(value) ? value.map(String) : [String(value)];
};

const valueNumber = (value: unknown): number | null => {
  if (isEmpty(value)) return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
};

const valueDateRange = (type: string, value: unknown): { start: string; end: string } | null => {
  if (type === "timeline") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const timeline = value as { start?: unknown; end?: unknown };
    const start = toDay(timeline.start) ?? toDay(timeline.end);
    const end = toDay(timeline.end) ?? start;
    return start && end ? { start, end } : null;
  }
  const day = toDay(value);
  return day ? { start: day, end: day } : null;
};

const isChecked = (value: unknown) => value === true || value === "true" || value === 1 || value === "1";

export const toPersonOption = (person: DashboardDataPerson, index: number): BoardPersonOption => ({
  id: person.id,
  name: person.full_name,
  initials: person.full_name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase(),
  avatar_seed: index,
  avatar_url: person.profile_photo_url ?? undefined,
});

/** Everything the panel and the widgets need to filter one board, built once per data payload. */
export type DashboardBoardFilterModel = {
  fields: BoardFilterField<DashboardDataItem>[];
  fields_by_id: Map<string, BoardFilterField<DashboardDataItem>>;
  facets: BoardQuickFilterFacet<DashboardDataItem>[];
  persons: BoardPersonOption[];
};

const model_cache = new WeakMap<DashboardDataBoard, DashboardBoardFilterModel>();

/** The board's filterable fields and Quick filters columns, cached per board payload. */
export const boardFilterModel = (board: DashboardDataBoard, people: DashboardDataPerson[]): DashboardBoardFilterModel => {
  const cached = model_cache.get(board);
  if (cached) return cached;

  // Only the people assigned somewhere on this board, like monday lists them.
  const people_column_ids = board.columns.filter((column) => column.type === "people").map((column) => column.id);
  const assigned_ids = new Set(
    board.items.flatMap((item) => people_column_ids.flatMap((column_id) => valueIds("people", item.values[column_id])))
  );
  const persons = people.filter((person) => assigned_ids.has(person.id)).map(toPersonOption);
  const person_options = persons.map((person) => ({ id: person.id, label: person.name, person_id: person.id }));
  const groups_by_id = new Map(board.groups.map((group) => [group.id, group]));

  const name_field: BoardFilterField<DashboardDataItem> = {
    id: NAME_FIELD_ID,
    label: "Name",
    kind: "text",
    swatch: { accent_color: "#9a7ab6", glyph: "It" },
    getText: (item) => item.name,
  };

  const group_field: BoardFilterField<DashboardDataItem> = {
    id: BOARD_FILTER_GROUP_FIELD_ID,
    label: "Group",
    kind: "group",
    swatch: { accent_color: "#7e8889", glyph: "Gr" },
    options: board.groups.map((group) => ({ id: String(group.id), label: group.name, dot_color: group.color ?? "#7e8889" })),
    getText: (item) => groups_by_id.get(item.group_id)?.name ?? "",
    getOptionIds: (item) => [String(item.group_id)],
  };

  const column_fields = board.columns.flatMap((column): BoardFilterField<DashboardDataItem>[] => {
    const kind = KIND_BY_TYPE[column.type];
    if (!kind) return [];
    const options_by_id = new Map(column.options.map((option) => [option.id, option]));
    const base = {
      id: column.id,
      label: column.label,
      kind,
      swatch: COLUMN_KIND_SWATCH[column.type as BoardColumnKind],
      getText: (item: DashboardDataItem) => {
        const value = item.values[column.id];
        if (kind === "option") return valueIds(column.type, value).map((id) => options_by_id.get(id)?.label ?? "").join(", ");
        if (kind === "people") return valueIds(column.type, value).map((id) => persons.find((person) => person.id === id)?.name ?? "").join(", ");
        if (kind === "date") return valueDateRange(column.type, value)?.start ?? "";
        return isEmpty(value) || typeof value === "object" ? "" : String(value);
      },
    };
    switch (kind) {
      case "option":
        return [
          {
            ...base,
            options: column.options.map((option) => ({ id: option.id, label: option.label || "Unlabeled", dot_color: option.color })),
            getOptionIds: (item) => valueIds(column.type, item.values[column.id]),
          },
        ];
      case "people":
        return [{ ...base, options: person_options, getOptionIds: (item) => valueIds(column.type, item.values[column.id]) }];
      case "number":
        return [
          {
            ...base,
            options: column.type === "rating" ? RATING_OPTIONS : undefined,
            getNumber: (item) => valueNumber(item.values[column.id]),
          },
        ];
      case "date":
        return [{ ...base, getDateRange: (item) => valueDateRange(column.type, item.values[column.id]) }];
      case "checkbox":
        return [{ ...base, getChecked: (item) => isChecked(item.values[column.id]) }];
      default:
        return [base];
    }
  });

  const fields = [name_field, group_field, ...column_fields];
  const model: DashboardBoardFilterModel = {
    fields,
    fields_by_id: new Map(fields.map((field) => [field.id, field])),
    facets: buildQuickFilterFacets(fields, persons),
    persons,
  };
  model_cache.set(board, model);
  return model;
};

export const EMPTY_BOARD_FILTER: DashboardBoardFilter = {
  quick_filter_selections: {},
  advanced_filter_rows: [],
  advanced_filter_operator: "and",
};

/** How many quick picks and switched on rules narrow the board, the "Filter / N" count. */
export const countBoardFilterPicks = (filter: DashboardBoardFilter | undefined): number => {
  if (!filter) return 0;
  const picks = Object.values(filter.quick_filter_selections ?? {}).reduce((sum, ids) => sum + ids.length, 0);
  const rules = (filter.advanced_filter_rows ?? []).filter((rule) => !rule.is_disabled && rule.column_id && rule.condition).length;
  return picks + rules;
};

export const countAllBoardFilterPicks = (board_filters: Record<string, DashboardBoardFilter>): number =>
  Object.values(board_filters).reduce((sum, filter) => sum + countBoardFilterPicks(filter), 0);

/**
 * Drops empty picks and boards with nothing left, so saved filters compare equal regardless
 * of the order they were picked in, and an empty map from PHP (`[]`) reads as no filter.
 */
export const normalizeBoardFilters = (
  board_filters: Record<string, DashboardBoardFilter> | unknown[] | null | undefined
): Record<string, DashboardBoardFilter> => {
  if (!board_filters || Array.isArray(board_filters)) return {};
  const normalized: Record<string, DashboardBoardFilter> = {};
  Object.entries(board_filters).forEach(([board_id, filter]) => {
    const raw_selections = filter?.quick_filter_selections;
    const selections: Record<string, string[]> = {};
    if (raw_selections && !Array.isArray(raw_selections)) {
      Object.keys(raw_selections)
        .sort()
        .forEach((column_id) => {
          const ids = Array.from(new Set((raw_selections[column_id] ?? []).map(String))).sort();
          if (ids.length > 0) selections[column_id] = ids;
        });
    }
    const rows = Array.isArray(filter?.advanced_filter_rows) ? filter.advanced_filter_rows : [];
    if (Object.keys(selections).length === 0 && rows.length === 0) return;
    normalized[board_id] = {
      quick_filter_selections: selections,
      advanced_filter_rows: rows,
      advanced_filter_operator: filter.advanced_filter_operator === "or" ? "or" : "and",
    };
  });
  return normalized;
};

export const sameBoardFilters = (a: Record<string, DashboardBoardFilter>, b: Record<string, DashboardBoardFilter>): boolean => {
  const strip = (filters: Record<string, DashboardBoardFilter>) =>
    JSON.stringify(
      Object.entries(normalizeBoardFilters(filters))
        .sort(([x], [y]) => x.localeCompare(y))
        .map(([board_id, filter]) => [
          board_id,
          filter.quick_filter_selections,
          filter.advanced_filter_rows.map(({ column_id, condition, value, values, is_disabled }) => [column_id, condition, value, values ?? [], !!is_disabled]),
          filter.advanced_filter_operator,
        ])
    );
  return strip(a) === strip(b);
};

/** Checks an item against the board's Quick filters, optionally ignoring one column (for that column's own counts). */
const quickMatches = (
  item: DashboardDataItem,
  model: DashboardBoardFilterModel,
  selections: Record<string, string[]>,
  context: BoardFilterContext,
  skip_facet_id?: string
): boolean =>
  model.facets.every((facet) => {
    if (facet.id === skip_facet_id) return true;
    const wanted = selections[facet.id];
    if (!wanted || wanted.length === 0) return true;
    return facet.getOptionIds(item, context).some((id) => wanted.includes(id));
  });

/** One board's dashboard filter as an item check, or null when it narrows nothing. */
export const boardFilterMatcher = (
  model: DashboardBoardFilterModel,
  filter: DashboardBoardFilter | undefined,
  context: BoardFilterContext
): ((item: DashboardDataItem) => boolean) | null => {
  if (!filter || countBoardFilterPicks(filter) === 0) return null;
  const selections = filter.quick_filter_selections ?? {};
  const rules = (filter.advanced_filter_rows ?? []).filter((rule) => isRuleApplicable(rule, model.fields_by_id));
  const advanced = buildAdvancedFilterMatcher(
    { rules, groups: [], operator: filter.advanced_filter_operator ?? "and" },
    model.fields_by_id,
    context
  );
  return (item) => quickMatches(item, model, selections, context) && (advanced === null || advanced(item, null));
};

/**
 * Per Quick filters column, how many of `items` hold each value once every other column's picks
 * apply (faceted counts, like monday), so a count always says what a click would show.
 */
export const facetCounts = (
  items: DashboardDataItem[],
  model: DashboardBoardFilterModel,
  filter: DashboardBoardFilter,
  context: BoardFilterContext
): Record<string, Record<string, number>> => {
  const selections = filter.quick_filter_selections ?? {};
  const rules = (filter.advanced_filter_rows ?? []).filter((rule) => isRuleApplicable(rule, model.fields_by_id));
  const advanced = buildAdvancedFilterMatcher({ rules, groups: [], operator: filter.advanced_filter_operator ?? "and" }, model.fields_by_id, context);
  const base_items = advanced ? items.filter((item) => advanced(item, null)) : items;

  const counts: Record<string, Record<string, number>> = {};
  model.facets.forEach((facet) => {
    const facet_counts: Record<string, number> = {};
    base_items.forEach((item) => {
      if (!quickMatches(item, model, selections, context, facet.id)) return;
      new Set(facet.getOptionIds(item, context)).forEach((id) => {
        facet_counts[id] = (facet_counts[id] ?? 0) + 1;
      });
    });
    counts[facet.id] = facet_counts;
  });
  return counts;
};
