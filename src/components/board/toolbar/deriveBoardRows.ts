import type { BoardColumn, BoardGroup } from "../types";
import { isDoneStatusLabel } from "../table/progressTracking";
import { BOARD_FILTER_BLANK_OPTION_ID, buildAdvancedFilterMatcher, countActiveAdvancedRules, hasSubitemRules } from "./filterEngine";
import {
  BOARD_CONDITIONAL_COLOR_DONE_VALUE,
  BOARD_DEFAULT_GROUP_BY_ID,
  BOARD_EMPTY_GROUP_KEY,
  BOARD_VALUELESS_CONDITIONS,
  type BoardAdvancedFilterCondition,
  type BoardAdvancedFilterGroup,
  type BoardAdvancedFilterRow,
  type BoardConditionalColorRule,
  type BoardFilterContext,
  type BoardFilterField,
  type BoardFilterJoinOperator,
  type BoardQuickFilterFacet,
  type BoardGroupOrder,
  type BoardRowHold,
  type BoardRowHoldKind,
  type BoardSortRule,
  type BoardToolbarConfig,
} from "./types";

export type BoardDerivationState = {
  search_query: string;
  search_column_ids: string[];
  selected_person_ids: string[];
  quick_filter_selections: Record<string, string[]>;
  quick_filter_exclusions: Record<string, string[]>;
  include_subitems: boolean;
  person_column_ids: string[] | null;
  selected_team_ids: string[];
  search_include_subitems: boolean;
  search_include_updates: boolean;
  advanced_filter_rows: BoardAdvancedFilterRow[];
  advanced_filter_groups: BoardAdvancedFilterGroup[];
  advanced_filter_operator: BoardFilterJoinOperator;
  sort_rules: BoardSortRule[];
  hidden_column_ids: string[];
  group_by_option_id: string;
  group_order_direction: BoardGroupOrder;
  show_empty_groups: boolean;
  conditional_color_rules: BoardConditionalColorRule[];
};

/** Inputs derived once per config by `useBoardToolbar`, shared by every row check. */
export type BoardFilterInputs<TRow> = {
  quick_filter_facets: BoardQuickFilterFacet<TRow>[];
  fields_by_id: Map<string, BoardFilterField<TRow>>;
  filter_context: BoardFilterContext;
};

export type BoardDerivedRows<TRow> = {
  groups: BoardGroup<TRow>[];
  visible_columns: BoardColumn[];
  total_row_count: number;
  visible_row_count: number;
  active_filter_count: number;
  visible_subitem_ids: Record<string, string[]> | null;
  row_colors: Record<string, string>;
  cell_colors: Record<string, Record<string, string>>;
  held_rows: Record<string, BoardRowHoldKind>;
};

/** Used by Conditional coloring, which matches a column's display text against one of four text conditions. */
export const evaluateCondition = (
  text: string,
  condition: BoardAdvancedFilterCondition,
  value: string
): boolean => {
  const haystack = (text ?? "").trim().toLowerCase();
  const needle = (value ?? "").trim().toLowerCase();
  switch (condition) {
    case "equals":
      return haystack === needle;
    case "not_equals":
      return haystack !== needle;
    case "contains":
      return needle === "" || haystack.includes(needle);
    case "not_contains":
      return needle === "" || !haystack.includes(needle);
    case "is_empty":
      return haystack === "";
    case "is_not_empty":
      return haystack !== "";
  }
};

/** Conditions that compare against picked labels (`values`) when the column has labels. */
const isLabelCondition = (condition: BoardAdvancedFilterCondition | null): boolean =>
  condition === "equals" || condition === "not_equals";

/**
 * A coloring rule paints only once it names a column, a condition and, unless the condition needs none, a value
 * (picked labels for "Is"/"Is not", text otherwise). A half built rule ("Is" with no value yet) would otherwise
 * paint every empty cell while the user is still choosing.
 */
export const isConditionalColorRuleComplete = (rule: BoardConditionalColorRule): boolean => {
  if (!rule.column_id || !rule.condition) return false;
  if (BOARD_VALUELESS_CONDITIONS.has(rule.condition)) return true;
  if (isLabelCondition(rule.condition) && (rule.values?.length ?? 0) > 0) return true;
  return (rule.value ?? "").trim() !== "";
};

/**
 * Whether one row matches one complete coloring rule. "Is"/"Is not" with picked labels compare the cell's option ids
 * (so a Dropdown or People cell holding several values matches any of them), with `__blank__` standing for an empty
 * cell and "All done labels" for any label that reads as done. Everything else compares the cell's display text.
 */
export function matchesConditionalColorRule<TRow>(
  rule: BoardConditionalColorRule,
  text: string,
  field: BoardFilterField<TRow> | undefined,
  row: TRow
): boolean {
  const picked_ids = rule.values ?? [];
  if (!isLabelCondition(rule.condition) || picked_ids.length === 0) {
    return evaluateCondition(text, rule.condition!, rule.value);
  }

  const row_ids = field?.getOptionIds?.(row) ?? [];
  const labels_by_id = new Map((field?.options ?? []).map((option) => [option.id, option.label]));
  const is_blank = row_ids.length === 0 && (text ?? "").trim() === "";
  const holds_any = picked_ids.some((picked_id) => {
    if (picked_id === BOARD_FILTER_BLANK_OPTION_ID) return is_blank;
    if (picked_id === BOARD_CONDITIONAL_COLOR_DONE_VALUE) {
      return row_ids.length > 0 ? row_ids.some((id) => isDoneStatusLabel(labels_by_id.get(id))) : isDoneStatusLabel(text);
    }
    if (row_ids.length > 0) return row_ids.includes(picked_id);
    // A field without option ids still matches by the picked label's text.
    const label = labels_by_id.get(picked_id);
    return label !== undefined && label.trim().toLowerCase() === (text ?? "").trim().toLowerCase();
  });
  return rule.condition === "equals" ? holds_any : !holds_any;
}

const compareValues = (a: string | number, b: string | number): number => {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
};

/** Sort comparator where an empty (null) value always lands last, whichever the direction. */
const compareNullableValues = (
  a: string | number | null,
  b: string | number | null,
  direction_multiplier: number
): number => {
  const is_a_empty = a === null || a === "";
  const is_b_empty = b === null || b === "";
  if (is_a_empty || is_b_empty) return Number(is_a_empty) - Number(is_b_empty);
  return compareValues(a, b) * direction_multiplier;
};

/** Whether a row's facet option ids pass that facet's picks (any of them) and exclusions (none of them). */
const passesFacet = (ids: string[], selected: string[], excluded: string[]) =>
  (selected.length === 0 || ids.some((id) => selected.includes(id))) && !ids.some((id) => excluded.includes(id));

/** Which checks {@link buildRowEvaluator} leaves out, so a panel can count matches given every other filter. */
export type BoardRowMatcherOptions = {
  /** Leaves this Quick filters facet out (its own live counts). */
  exclude_facet_id?: string;
  /** Leaves the Person filter out (the Person panel's own counts). */
  exclude_person?: boolean;
};

export type BoardRowEvaluation<TRow> = {
  is_match: boolean;
  /** The subitems that match the subitem filters, or null when no subitem filter applies. */
  matching_sub_rows: TRow[] | null;
};

/** The person ids the Person filter reads on a row: the picked People columns, or every one of them. */
export function buildPersonIdsReader<TRow>(
  config: BoardToolbarConfig<TRow>,
  state: Pick<BoardDerivationState, "person_column_ids">,
  inputs: BoardFilterInputs<TRow>
): (row: TRow) => string[] {
  const field_ids = state.person_column_ids?.length ? state.person_column_ids : null;
  const fields = (field_ids ?? [])
    .map((id) => inputs.fields_by_id.get(id))
    .filter((field): field is BoardFilterField<TRow> => !!field?.getOptionIds);
  if (!field_ids || !fields.length) return config.getPersonIds;
  return (row) => Array.from(new Set(fields.flatMap((field) => field.getOptionIds!(row))));
}

/**
 * Builds the check every visible row must pass: search, Person, Quick filters
 * and Advanced filters, all combined with AND. With "Filter subitems" on, a
 * subitem rule or facet is checked against each subitem, the parent matches
 * when one of them passes together with every item rule, and those subitems
 * are reported so only they stay visible beneath it.
 */
export function buildRowEvaluator<TRow>(
  config: BoardToolbarConfig<TRow>,
  state: BoardDerivationState,
  inputs: BoardFilterInputs<TRow>,
  options: BoardRowMatcherOptions = {}
): (row: TRow) => BoardRowEvaluation<TRow> {
  const query = state.search_query.trim().toLowerCase();
  // Empty `search_column_ids` means "no restriction, search every column",
  // matching how every sibling list (`hidden_column_ids`,
  // `pinned_column_ids`, ...) treats an empty selection as the permissive
  // default rather than "select nothing".
  const search_column_ids = state.search_column_ids.length ? state.search_column_ids : config.columns.map((c) => c.id);
  const subitem_search_column_ids = config.subitem_search_column_ids ?? [];
  const containsQuery = (row: TRow, column_ids: string[]) =>
    column_ids
      .map((column_id) => config.getColumnText(row, column_id))
      .join(" ")
      .toLowerCase()
      .includes(query);
  const matchesSearch = (row: TRow) => {
    if (!query) return true;
    if (containsQuery(row, search_column_ids)) return true;
    if (state.search_include_updates && config.update_match_row_ids?.has(config.getRowId(row))) return true;
    if (state.search_include_subitems && config.getSubRows) {
      return config.getSubRows(row).some((sub_row) => containsQuery(sub_row, subitem_search_column_ids));
    }
    return false;
  };

  const active_facets = inputs.quick_filter_facets
    .filter(
      (facet) =>
        facet.id !== options.exclude_facet_id &&
        (state.quick_filter_selections[facet.id]?.length || state.quick_filter_exclusions[facet.id]?.length)
    )
    .map((facet) => ({
      facet,
      selected: state.quick_filter_selections[facet.id] ?? [],
      excluded: state.quick_filter_exclusions[facet.id] ?? [],
    }));
  const item_facets = active_facets.filter(({ facet }) => facet.scope !== "subitem");
  const subitem_facets = active_facets.filter(({ facet }) => facet.scope === "subitem");
  const matchesItemFacets = (row: TRow) =>
    item_facets.every(({ facet, selected, excluded }) => passesFacet(facet.getOptionIds(row, inputs.filter_context), selected, excluded));
  const matchesSubitemFacets = (sub_row: TRow | null) =>
    subitem_facets.every(({ facet, selected, excluded }) =>
      passesFacet(sub_row === null ? [BOARD_FILTER_BLANK_OPTION_ID] : facet.getOptionIds(sub_row, inputs.filter_context), selected, excluded)
    );

  const tree = {
    rules: state.advanced_filter_rows,
    groups: state.advanced_filter_groups,
    operator: state.advanced_filter_operator,
  };
  const matchesAdvanced = buildAdvancedFilterMatcher(tree, inputs.fields_by_id, inputs.filter_context) ?? (() => true);
  const has_subitem_filters = subitem_facets.length > 0 || hasSubitemRules(tree, inputs.fields_by_id);

  const team_member_ids = (config.teams ?? [])
    .filter((team) => state.selected_team_ids.includes(team.id))
    .flatMap((team) => team.member_ids);
  const wanted_person_ids = new Set([...state.selected_person_ids, ...team_member_ids]);
  const is_person_active = !options.exclude_person && (state.selected_person_ids.length > 0 || state.selected_team_ids.length > 0);
  const readPersonIds = buildPersonIdsReader(config, state, inputs);
  const matchesPerson = (row: TRow) => !is_person_active || readPersonIds(row).some((id) => wanted_person_ids.has(id));

  return (row: TRow) => {
    const passes_item_checks = matchesSearch(row) && matchesPerson(row) && matchesItemFacets(row);
    if (!has_subitem_filters) {
      return { is_match: passes_item_checks && matchesAdvanced(row, null), matching_sub_rows: null };
    }
    if (!passes_item_checks) return { is_match: false, matching_sub_rows: [] };
    const sub_rows = config.getSubRows?.(row) ?? [];
    if (!sub_rows.length) {
      return { is_match: matchesSubitemFacets(null) && matchesAdvanced(row, null), matching_sub_rows: [] };
    }
    const matching_sub_rows = sub_rows.filter((sub_row) => matchesSubitemFacets(sub_row) && matchesAdvanced(row, sub_row));
    return { is_match: matching_sub_rows.length > 0, matching_sub_rows };
  };
}

/** {@link buildRowEvaluator}, reduced to a yes/no per row. */
export function buildRowMatcher<TRow>(
  config: BoardToolbarConfig<TRow>,
  state: BoardDerivationState,
  inputs: BoardFilterInputs<TRow>,
  options: BoardRowMatcherOptions = {}
): (row: TRow) => boolean {
  const evaluate = buildRowEvaluator(config, state, inputs, options);
  return (row) => evaluate(row).is_match;
}

export function deriveBoardRows<TRow>(
  config: BoardToolbarConfig<TRow>,
  state: BoardDerivationState,
  inputs: BoardFilterInputs<TRow>
): BoardDerivedRows<TRow> {
  const flattened_rows = config.default_groups.flatMap((group) => group.rows);
  const evaluate = buildRowEvaluator(config, state, inputs);
  const row_holds = config.row_holds;
  const getHold = (row: TRow): BoardRowHold | undefined => (row_holds?.size ? row_holds.get(config.getRowId(row)) : undefined);
  const held_rows: Record<string, BoardRowHoldKind> = {};
  // Every row is evaluated once, which also records the subitems left visible under it.
  // A row on hold stays visible even when it no longer matches, with all of its subitems.
  let visible_subitem_ids: Record<string, string[]> | null = null;
  const match_by_row = new Map<TRow, boolean>();
  for (const row of flattened_rows) {
    const { is_match, matching_sub_rows } = evaluate(row);
    const is_held = !!getHold(row);
    if (is_held && !is_match) held_rows[config.getRowId(row)] = "filter";
    match_by_row.set(row, is_match || is_held);
    if (matching_sub_rows && is_match) {
      visible_subitem_ids ??= {};
      visible_subitem_ids[config.getRowId(row)] = matching_sub_rows.map(config.getRowId);
    }
  }
  const matchesEverything = (row: TRow) => match_by_row.get(row) ?? false;

  let groups: BoardGroup<TRow>[];

  if (state.group_by_option_id === BOARD_DEFAULT_GROUP_BY_ID) {
    groups = config.default_groups
      .map((group) => ({
        ...group,
        rows: group.rows.filter(matchesEverything),
      }))
      // Priority-client groups always render first (their tasks "above
      // all"), preserving relative order otherwise — `sort` is stable, so
      // this only ever moves priority groups up, never reshuffles ties.
      .sort((a, b) => Number(!!b.is_priority) - Number(!!a.is_priority));
  } else {
    const option = config.group_by_options.find((o) => o.id === state.group_by_option_id);
    const buckets = new Map<string, TRow[]>();
    const seen_keys_for_empty_groups = new Set<string>();

    const natural_key_by_row = new Map<TRow, string>();
    for (const row of flattened_rows) {
      const key = option?.getGroupKey?.(row) ?? "other";
      natural_key_by_row.set(row, key);
      seen_keys_for_empty_groups.add(key);
    }

    for (const row of flattened_rows) {
      const natural_key = natural_key_by_row.get(row)!;
      // A held row stays in the bucket it sat in, as long as that bucket still exists.
      const held_key = getHold(row)?.group_key;
      const key = held_key != null && seen_keys_for_empty_groups.has(held_key) ? held_key : natural_key;
      if (key !== natural_key && matchesEverything(row)) held_rows[config.getRowId(row)] ??= "move";
      if (!matchesEverything(row)) continue;
      const bucket = buckets.get(key);
      if (bucket) bucket.push(row);
      else buckets.set(key, [row]);
    }

    const keys = state.show_empty_groups
      ? Array.from(seen_keys_for_empty_groups)
      : Array.from(buckets.keys());

    // The empty bucket ("No status", "No date", ...) always renders last,
    // whichever the direction, just like empty cells in a sort. "A to Z"
    // orders by the group name people see instead of the column's own order.
    const is_alphabetical = state.group_order_direction === "alpha_asc" || state.group_order_direction === "alpha_desc";
    const direction_multiplier = state.group_order_direction === "asc" || state.group_order_direction === "alpha_asc" ? 1 : -1;
    const getSortValue = (key: string): string | number | null => {
      if (key === BOARD_EMPTY_GROUP_KEY) return null;
      if (is_alphabetical) return (option?.getGroupLabel?.(key) ?? key).toLowerCase();
      return option?.getGroupSortValue?.(key) ?? key;
    };
    keys.sort((a, b) => compareNullableValues(getSortValue(a), getSortValue(b), direction_multiplier));

    groups = keys.map((key) => ({
      id: key,
      rows: buckets.get(key) ?? [],
      name: option?.getGroupLabel?.(key) ?? key,
      accent_color: option?.getGroupColor?.(key) ?? "#8fb4c9",
    }));
  }

  // A rule pointing at a deleted column is skipped instead of crashing the comparator.
  const active_sort_rules = state.sort_rules.filter((rule) =>
    config.sort_options.some((option) => option.id === rule.sort_option_id)
  );
  if (active_sort_rules.length) {
    const comparators = active_sort_rules.map((rule) => {
      const sort_option = config.sort_options.find((o) => o.id === rule.sort_option_id)!;
      const direction_multiplier = rule.direction === "asc" ? 1 : -1;
      return (a: TRow, b: TRow) =>
        compareNullableValues(sort_option.getValue(a), sort_option.getValue(b), direction_multiplier);
    });
    groups = groups.map((group) => {
      const sorted_rows = [...group.rows].sort((a, b) => {
        for (const compare of comparators) {
          const result = compare(a, b);
          if (result !== 0) return result;
        }
        return 0;
      });
      return { ...group, rows: row_holds?.size ? keepHeldRowSlots(group.id, group.rows, sorted_rows, getHold, config.getRowId, held_rows) : sorted_rows };
    });
  }

  const visible_columns = config.columns.filter(
    (column) => column.hideable === false || !state.hidden_column_ids.includes(column.id)
  );

  const visible_row_count = groups.reduce((sum, group) => sum + group.rows.length, 0);

  const facet_ids = new Set(inputs.quick_filter_facets.map((facet) => facet.id));
  const active_filter_count =
    countActiveAdvancedRules(
      { rules: state.advanced_filter_rows, groups: state.advanced_filter_groups, operator: state.advanced_filter_operator },
      inputs.fields_by_id
    ) +
    [state.quick_filter_selections, state.quick_filter_exclusions].reduce(
      (total, selections) =>
        total + Object.entries(selections).reduce((sum, [facet_id, ids]) => sum + (facet_ids.has(facet_id) ? ids.length : 0), 0),
      0
    );

  const active_color_rules = state.conditional_color_rules.filter(isConditionalColorRuleComplete);
  const row_colors: Record<string, string> = {};
  const cell_colors: Record<string, Record<string, string>> = {};
  if (active_color_rules.length) {
    for (const row of flattened_rows) {
      const row_id = config.getRowId(row);
      let row_color: string | undefined;
      let row_cell_colors: Record<string, string> | undefined;

      for (const rule of active_color_rules) {
        const field = inputs.fields_by_id.get(rule.column_id!);
        const matches = matchesConditionalColorRule(
          rule,
          (config.getDisplayText ?? config.getExportText ?? config.getColumnText)(row, rule.column_id!),
          field?.scope === "subitem" ? undefined : field,
          row
        );
        if (!matches) continue;

        if (rule.scope === "row") {
          if (!row_color) row_color = rule.color;
        } else if (!row_cell_colors?.[rule.column_id!]) {
          row_cell_colors = { ...row_cell_colors, [rule.column_id!]: rule.color };
        }
      }

      if (row_color) row_colors[row_id] = row_color;
      if (row_cell_colors) cell_colors[row_id] = row_cell_colors;
    }
  }

  return {
    groups,
    visible_columns,
    total_row_count: flattened_rows.length,
    visible_row_count,
    active_filter_count,
    visible_subitem_ids,
    row_colors,
    cell_colors,
    held_rows,
  };
}

/**
 * Puts every held row of one group back in the slot it held when its hold started (a new row keeps the slot it was
 * inserted at), with the other rows sorted around it, and reports the ones the sort would have moved.
 */
function keepHeldRowSlots<TRow>(
  group_id: string,
  unsorted_rows: TRow[],
  sorted_rows: TRow[],
  getHold: (row: TRow) => BoardRowHold | undefined,
  getRowId: (row: TRow) => string,
  held_rows: Record<string, BoardRowHoldKind>
): TRow[] {
  const held = sorted_rows
    .map((row) => ({ row, hold: getHold(row) }))
    .filter((entry): entry is { row: TRow; hold: BoardRowHold } => !!entry.hold)
    .map(({ row, hold }) => ({
      row,
      target_index: hold.index !== null && hold.group_key === group_id ? hold.index : unsorted_rows.indexOf(row),
    }))
    .sort((a, b) => a.target_index - b.target_index);
  if (!held.length) return sorted_rows;

  const held_set = new Set(held.map((entry) => entry.row));
  const placed_rows = sorted_rows.filter((row) => !held_set.has(row));
  for (const { row, target_index } of held) {
    placed_rows.splice(Math.max(0, Math.min(target_index, placed_rows.length)), 0, row);
  }
  // Counted against the other rows only, so one held row shifting never flags its held neighbors.
  const countRowsBefore = (rows: TRow[], row: TRow) => rows.slice(0, rows.indexOf(row)).filter((other) => !held_set.has(other)).length;
  for (const { row } of held) {
    if (countRowsBefore(placed_rows, row) !== countRowsBefore(sorted_rows, row)) held_rows[getRowId(row)] ??= "move";
  }
  return placed_rows;
}
