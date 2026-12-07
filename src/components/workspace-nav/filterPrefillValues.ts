import type { BoardColumnDto, BoardItemValue } from "@/types/board-content";
import { BOARD_FILTER_BLANK_OPTION_ID, BOARD_FILTER_ME_VALUE } from "../board/toolbar/filterEngine";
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

const OPTION_COLUMN_TYPES = new Set<BoardColumnDto["type"]>(["status", "label", "dropdown"]);
const IS_CONDITIONS = new Set<string>(["is", "equals"]);

/** People picks resolve to the viewer when they are among them, otherwise only a single pick is used. */
function pickPeople(ids: string[], current_person_id: string | null): string[] | null {
  const resolved = ids
    .flatMap((id) => (id === BOARD_FILTER_ME_VALUE ? (current_person_id ? [current_person_id] : []) : [id]))
    .filter((id) => id !== BOARD_FILTER_BLANK_OPTION_ID);
  const unique_ids = Array.from(new Set(resolved));
  if (current_person_id && unique_ids.includes(current_person_id)) return [current_person_id];
  return unique_ids.length === 1 ? unique_ids : null;
}

/** A Status or Label cell takes one option, a Dropdown cell a list. Only a single pick is ever used. */
function pickOption(column: BoardColumnDto, ids: string[]): BoardItemValue | null {
  const option_ids = ids.filter((id) => id !== BOARD_FILTER_BLANK_OPTION_ID);
  if (option_ids.length !== 1) return null;
  return column.type === "dropdown" ? [option_ids[0]] : option_ids[0];
}

/** Advanced rules every row must pass: the top level when it joins with And (or holds one entry), and each such group. */
function collectRequiredRules(state: FilterPrefillState): BoardAdvancedFilterRow[] {
  const entry_count = state.advanced_filter_rows.length + state.advanced_filter_groups.length;
  if (state.advanced_filter_operator !== "and" && entry_count > 1) return [];
  return [
    ...state.advanced_filter_rows,
    ...state.advanced_filter_groups.filter((group) => group.join_operator === "and" || group.rules.length === 1).flatMap((group) => group.rules),
  ].filter((rule) => !rule.is_disabled && rule.column_id && rule.condition && IS_CONDITIONS.has(rule.condition) && (rule.values?.length ?? 0) > 0);
}

/**
 * The values a new item starts with so it matches the board's filters, like monday.com: an item added while the
 * Person filter shows "me" is assigned to me, one added while Quick filters show a single Status label gets that
 * label. Only People, Status, Label and Dropdown columns the viewer may edit are filled, and only from picks that
 * name one value (the viewer wins among several people). Anything else is left for the row hold to cover.
 *
 * The API assigns every new item to its creator in the first People column when nothing else filled it
 * (`BoardPeopleAutoAssigner::assignCreatorToFirstPeopleColumn`), so these values matter when the filters name
 * someone else, pick another People column, or ask for a Status, Label or Dropdown value.
 */
export function buildFilterPrefillValues(
  state: FilterPrefillState,
  item_columns: BoardColumnDto[],
  current_person_id: string | null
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

  const fillFromPicks = (column_id: string, ids: string[]) => {
    const column = columns_by_id.get(column_id);
    if (!column) return;
    if (column.type === "people") setOnce(column_id, pickPeople(ids, current_person_id));
    else if (OPTION_COLUMN_TYPES.has(column.type)) setOnce(column_id, pickOption(column, ids));
  };

  for (const [facet_id, ids] of Object.entries(state.quick_filter_selections)) fillFromPicks(facet_id, ids);
  for (const rule of collectRequiredRules(state)) fillFromPicks(rule.column_id!, rule.values ?? []);

  return values;
}
