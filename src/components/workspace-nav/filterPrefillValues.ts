import { format } from "date-fns";
import type { BoardColumnDto, BoardItemValue, BoardTagDto } from "@/types/board-content";
import { BOARD_FILTER_BLANK_OPTION_ID, BOARD_FILTER_CHECKED_OPTION_ID, BOARD_FILTER_ME_VALUE } from "../board/toolbar/filterEngine";
import type { BoardAdvancedFilterGroup, BoardAdvancedFilterRow, BoardFilterJoinOperator } from "../board/toolbar/types";

/** The filter slice of the board toolbar a new item's values are read from. */
export type FilterPrefillState = {
  selected_person_ids: string[];
  person_column_ids: string[] | null;
  quick_filter_selections: Record<string, string[]>;
  advanced_filter_rows: BoardAdvancedFilterRow[];
  advanced_filter_groups: BoardAdvancedFilterGroup[];
  advanced_filter_operator: BoardFilterJoinOperator;
};

/** Columns whose cell holds one option id. */
const SINGLE_OPTION_TYPES = new Set<BoardColumnDto["type"]>(["status", "label"]);
/** Columns whose cell holds a list of option ids (Tags ids are board wide). */
const MULTI_OPTION_TYPES = new Set<BoardColumnDto["type"]>(["dropdown", "tags"]);
/** Text columns whose cell is a plain string, so a filtered "Is" text can be written as is. */
const PLAIN_TEXT_TYPES = new Set<BoardColumnDto["type"]>(["text", "long_text", "email", "phone"]);
/** Number columns a filtered "=" can be written to. */
const NUMBER_TYPES = new Set<BoardColumnDto["type"]>(["number", "rating"]);

const IS_CONDITIONS = new Set<string>(["is", "equals"]);
const EXACT_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** People picks resolve to the viewer when they are among them, otherwise only a single pick is used. */
function pickPeople(ids: string[], current_person_id: string | null): string[] | null {
  const resolved = ids
    .flatMap((id) => (id === BOARD_FILTER_ME_VALUE ? (current_person_id ? [current_person_id] : []) : [id]))
    .filter((id) => id !== BOARD_FILTER_BLANK_OPTION_ID);
  const unique_ids = Array.from(new Set(resolved));
  if (current_person_id && unique_ids.includes(current_person_id)) return [current_person_id];
  return unique_ids.length === 1 ? unique_ids : null;
}

/** A Status or Label cell takes one option, a Dropdown or Tags cell a list. Only a single pick is ever used. */
function pickOption(column: BoardColumnDto, ids: string[]): BoardItemValue | null {
  const option_ids = Array.from(new Set(ids.filter((id) => id !== BOARD_FILTER_BLANK_OPTION_ID)));
  if (option_ids.length !== 1) return null;
  return MULTI_OPTION_TYPES.has(column.type) ? [option_ids[0]] : option_ids[0];
}

/** The option id behind a label, for rules saved before typed conditions existed (they carry the label as text). */
function findOptionIdByLabel(column: BoardColumnDto, label: string, tags: BoardTagDto[]): string | null {
  const wanted = label.trim().toLowerCase();
  if (!wanted) return null;
  if (column.type === "tags") {
    const tag = tags.find((candidate) => candidate.label.trim().toLowerCase() === wanted);
    return tag ? String(tag.id) : null;
  }
  return column.config?.options?.find((option) => option.label.trim().toLowerCase() === wanted)?.id ?? null;
}

/** The day a date rule names, when it names exactly one: an exact date or "today". */
function pickDay(value: string): string | null {
  if (EXACT_DATE_PATTERN.test(value)) return value;
  if (value === "today") return format(new Date(), "yyyy-MM-dd");
  return null;
}

/** A rule the row must pass, and that names one value a new cell can start with. */
const isFillableRule = (rule: BoardAdvancedFilterRow) =>
  !rule.is_disabled &&
  !!rule.column_id &&
  !!rule.condition &&
  (IS_CONDITIONS.has(rule.condition) || rule.condition === "is_checked") &&
  ((rule.values?.length ?? 0) > 0 || rule.value.trim() !== "" || rule.condition === "is_checked");

/** Advanced rules every row must pass: the top level when it joins with And (or holds one entry), and each such group. */
function collectRequiredRules(state: FilterPrefillState): BoardAdvancedFilterRow[] {
  const entry_count = state.advanced_filter_rows.length + state.advanced_filter_groups.length;
  if (state.advanced_filter_operator !== "and" && entry_count > 1) return [];
  return [
    ...state.advanced_filter_rows,
    ...state.advanced_filter_groups.filter((group) => group.join_operator === "and" || group.rules.length === 1).flatMap((group) => group.rules),
  ].filter(isFillableRule);
}

/** The value one rule asks a column for, or null when it doesn't name exactly one. */
function valueFromRule(
  column: BoardColumnDto,
  rule: BoardAdvancedFilterRow,
  current_person_id: string | null,
  tags: BoardTagDto[]
): BoardItemValue | null {
  const ids = rule.values ?? [];
  const text = rule.value.trim();

  if (column.type === "people") return ids.length ? pickPeople(ids, current_person_id) : null;
  if (SINGLE_OPTION_TYPES.has(column.type) || MULTI_OPTION_TYPES.has(column.type)) {
    if (ids.length) return pickOption(column, ids);
    const option_id = findOptionIdByLabel(column, text, tags);
    return option_id ? pickOption(column, [option_id]) : null;
  }
  if (column.type === "checkbox") return rule.condition === "is_checked" ? true : null;
  if (PLAIN_TEXT_TYPES.has(column.type)) return text || null;
  if (NUMBER_TYPES.has(column.type)) {
    const number = Number(text);
    return text !== "" && Number.isFinite(number) ? number : null;
  }
  if (column.type === "date") return pickDay(text);
  return null;
}

/** The value a Quick filters pick asks a column for, or null when it doesn't name exactly one. */
function valueFromQuickPicks(column: BoardColumnDto, ids: string[], current_person_id: string | null): BoardItemValue | null {
  if (column.type === "people") return pickPeople(ids, current_person_id);
  if (SINGLE_OPTION_TYPES.has(column.type) || MULTI_OPTION_TYPES.has(column.type)) return pickOption(column, ids);
  if (column.type === "checkbox") return ids.length === 1 && ids[0] === BOARD_FILTER_CHECKED_OPTION_ID ? true : null;
  if (NUMBER_TYPES.has(column.type) && ids.length === 1) {
    const number = Number(ids[0]);
    return Number.isFinite(number) ? number : null;
  }
  if (column.type === "date" && ids.length === 1) return pickDay(ids[0]);
  return null;
}

/**
 * The values a new item starts with so it matches the board's filters, like monday.com: an item added while the
 * Person filter shows "me" is assigned to me, one added in a "Client is Princess Cruises" view is tagged Princess
 * Cruises. People, Status, Label, Dropdown, Tags, plain text, Number, Rating, Checkbox and Date columns the viewer
 * may edit are filled, only from picks or "Is" rules that name one value (the viewer wins among several people).
 * Anything else is left for the row hold to cover.
 *
 * The API assigns every new item to its creator in the first People column when nothing else filled it
 * (`BoardPeopleAutoAssigner::assignCreatorToFirstPeopleColumn`), so these values matter when the filters name
 * someone else, pick another People column, or ask for any other value.
 */
export function buildFilterPrefillValues(
  state: FilterPrefillState,
  item_columns: BoardColumnDto[],
  current_person_id: string | null,
  tags: BoardTagDto[] = []
): Record<string, BoardItemValue> {
  const editable_columns = item_columns.filter((column) => column.can_edit_values !== false);
  const columns_by_id = new Map(editable_columns.map((column) => [String(column.id), column]));
  const values: Record<string, BoardItemValue> = {};
  const setOnce = (column_id: string, value: BoardItemValue | null) => {
    if (value !== null && !(column_id in values)) values[column_id] = value;
  };

  // Person filter: the People columns it reads, or the first one that doesn't already start with the creator.
  if (state.selected_person_ids.length) {
    const people = pickPeople(state.selected_person_ids, current_person_id);
    const picked_columns = (state.person_column_ids ?? [])
      .map((column_id) => columns_by_id.get(column_id))
      .filter((column): column is BoardColumnDto => column?.type === "people");
    const people_columns = editable_columns.filter((column) => column.type === "people");
    const target_columns = picked_columns.length
      ? picked_columns
      : [people_columns.find((column) => !column.config?.auto_assign_creator)].filter((column): column is BoardColumnDto => !!column);
    if (people) for (const column of target_columns) setOnce(String(column.id), people);
  }

  for (const [facet_id, ids] of Object.entries(state.quick_filter_selections)) {
    const column = columns_by_id.get(facet_id);
    if (column && ids.length) setOnce(facet_id, valueFromQuickPicks(column, ids, current_person_id));
  }

  for (const rule of collectRequiredRules(state)) {
    const column = columns_by_id.get(rule.column_id!);
    if (column) setOnce(rule.column_id!, valueFromRule(column, rule, current_person_id, tags));
  }

  return values;
}
