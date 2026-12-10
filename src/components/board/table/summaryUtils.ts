import type { ColumnDef, StatusDef, BoardTableItem } from "./types";
import { ratingMaxOf, ratingValueOf, voterIdsOf } from "./cells/VoteRatingCells";
import { findDef } from "./colorUtils";
import { EMPTY_STATUS_COLOR } from "./constants";
import { fmtRange, parseRangeValue, rangeElapsedRatio } from "./dateUtils";
import { computeFormulaOutcome, isNumericFormula } from "./formulaUtils";
import { rowProgressOf, statusColumnsOf } from "./progressTracking";

export interface StatusSegment {
  key: string;
  width_pct: number;
  background: string;
}

export type NumberAggregation = "sum" | "avg" | "min" | "max" | "count";

export const NUMBER_AGGREGATION_LABELS: Record<NumberAggregation, string> = {
  sum: "sum",
  avg: "average",
  min: "min",
  max: "max",
  count: "count",
};

export interface ColumnSummary {
  column_id: string;
  is_status: boolean;
  is_number: boolean;
  is_timeline: boolean;
  segments: StatusSegment[];
  sum_value: string;
  /** Which aggregation `sum_value` actually holds, for `GroupSummaryRow`'s caption — defaults to `"sum"` for columns with no `aggregation` set (existing behavior, unchanged). */
  aggregation: NumberAggregation;
  range_label: string;
  /** The share of the widest range already gone by, see `rangeElapsedRatio`. */
  elapsed_ratio: number;
  /** Vote columns: `sum_value` holds the group's total votes. */
  is_vote: boolean;
  /** Rating columns: `sum_value` holds the average of the rated items (unrated ones left out), and `rating_max` the column's scale. */
  is_rating: boolean;
  rating_max: number;
  /** Progress tracking columns: the average progress of the items (0 to 100), null when the table has no Status column to track. */
  is_progress: boolean;
  progress_percent: number | null;
}

/** A Number cell's value, stored as text by the cell editor or as a JSON number by automations and imports. */
function numberValueOf(item: BoardTableItem, column_id: string): number {
  const raw = item.values[column_id];
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  if (typeof raw !== "string") return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Widest span covering every item's timeline range in a column: the earliest start and the latest end (falling back to that same item's start when it has no end yet). */
function widestRangeOf(items: BoardTableItem[], column_id: string): { start_iso: string; end_iso: string } {
  let start_iso = "";
  let end_iso = "";
  items.forEach((item) => {
    const parsed = parseRangeValue(item.values[column_id]);
    if (!parsed.start_iso) return;
    const item_end_iso = parsed.end_iso || parsed.start_iso;
    if (!start_iso || parsed.start_iso < start_iso) start_iso = parsed.start_iso;
    if (!end_iso || item_end_iso > end_iso) end_iso = item_end_iso;
  });
  return { start_iso, end_iso };
}

/** Rounds to at most 2 decimal places and drops a trailing ".00"/"x0" — keeps `average` readable without a fixed decimal count on whole-number results. */
function fmtAggregate(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/**
 * Aggregates a group's items into the status-distribution / numeric-sum shown by the group's summary row.
 * `scope_columns` are the columns of the items' table, which a Progress tracking column reads its Status columns from.
 */
export function summaryForColumn(items: BoardTableItem[], column: ColumnDef, status_defs: StatusDef[], scope_columns: ColumnDef[] = []): ColumnSummary {
  const base: ColumnSummary = {
    column_id: column.id, is_status: false, is_number: false, is_timeline: false, segments: [], sum_value: "0", aggregation: "sum", range_label: "", elapsed_ratio: 0,
    is_vote: false, is_rating: false, rating_max: 0, is_progress: false, progress_percent: null,
  };

  // The column menu's "Hide column summary" leaves the footer cell empty.
  if (column.hide_summary) return base;

  if (column.kind === "timeline") {
    const { start_iso, end_iso } = widestRangeOf(items, column.id);
    return { ...base, is_timeline: true, range_label: start_iso ? fmtRange(start_iso, end_iso) : "", elapsed_ratio: rangeElapsedRatio(start_iso, end_iso) };
  }

  if (column.kind === "vote") {
    const total = items.reduce((acc, item) => acc + voterIdsOf(item.values[column.id]).length, 0);
    return { ...base, is_vote: true, sum_value: String(total) };
  }

  if (column.kind === "rating") {
    const rating_max = ratingMaxOf(column);
    const ratings = items.map((item) => ratingValueOf(item.values[column.id], rating_max)).filter((rating) => rating > 0);
    const average = ratings.length ? ratings.reduce((acc, rating) => acc + rating, 0) / ratings.length : 0;
    return { ...base, is_rating: true, sum_value: ratings.length ? String(Math.round(average * 10) / 10) : "", rating_max };
  }

  // monday averages the items' batteries, so an empty group reads 0%.
  if (column.kind === "progress_tracking") {
    const status_columns = statusColumnsOf(scope_columns);
    if (status_columns.length === 0) return { ...base, is_progress: true };
    const total = items.reduce((sum, item) => sum + rowProgressOf(column, status_columns, item.values, status_defs).percent, 0);
    return { ...base, is_progress: true, progress_percent: items.length ? Math.round(total / items.length) : 0 };
  }

  if (column.kind === "status") {
    const defs = column.options ?? status_defs;
    const counts: Record<string, number> = {};
    items.forEach((item) => {
      const value = item.values[column.id];
      const raw_value = typeof value === "string" ? value : "";
      if (raw_value) counts[raw_value] = (counts[raw_value] || 0) + 1;
    });
    const total = items.length || 1;
    const segments = Object.keys(counts).map((raw_value) => ({
      key: raw_value,
      width_pct: Math.round((counts[raw_value] / total) * 100),
      background: findDef(defs, raw_value)?.color || EMPTY_STATUS_COLOR,
    }));
    return { ...base, is_status: true, segments };
  }

  if (column.kind === "number") {
    const aggregation = column.aggregation ?? "sum";
    const values = items.map((item) => numberValueOf(item, column.id));
    const sum = values.reduce((acc, v) => acc + v, 0);
    let sum_value: string;
    switch (aggregation) {
      case "avg":
        sum_value = values.length ? fmtAggregate(sum / values.length) : "0";
        break;
      case "min":
        sum_value = values.length ? fmtAggregate(Math.min(...values)) : "0";
        break;
      case "max":
        sum_value = values.length ? fmtAggregate(Math.max(...values)) : "0";
        break;
      case "count":
        sum_value = String(items.length);
        break;
      default:
        sum_value = fmtAggregate(sum);
    }
    return { ...base, is_number: true, sum_value, aggregation };
  }

  // A numeric formula (see `isNumericFormula`) has no `BoardItemValue` of its
  // own to aggregate, so it sums each item's own computed result instead,
  // mirroring the Number column's "sum" default (formula columns have no
  // `aggregation` setting of their own to pick a different one). A row whose
  // formula errors adds nothing.
  if (column.kind === "formula" && isNumericFormula(column)) {
    const sum = items.reduce((acc, item) => {
      const outcome = computeFormulaOutcome(column, item.values, item.name);
      return acc + (outcome?.ok ? Number(outcome.value) || 0 : 0);
    }, 0);
    return { ...base, is_number: true, sum_value: fmtAggregate(sum), aggregation: "sum" };
  }

  return base;
}
