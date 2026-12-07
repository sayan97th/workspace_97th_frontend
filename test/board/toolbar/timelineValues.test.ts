import { describe, expect, test } from "vitest";
import { buildBoardFilterFields, buildBoardSortOptions, getValueDateRange } from "@/components/workspace-nav/boardToolbarFields";
import type { BoardColumnDto, BoardItemDto } from "@/types/board-content";

// The table's Timeline cell stores "start..end" (see `encodeRangeValue`), imports and automations store
// { start, end }. Sort and filters must read both, or a board sorted by Timeline never reorders.

const timeline = { id: 5, label: "Timeline", type: "timeline", config: null } as unknown as BoardColumnDto;

const sources = {
  item_columns: [timeline],
  groups: [],
  tags: [],
  persons: [],
  people_names_by_id: {},
  item_column_id: "name",
  item_column_label: "Item",
  getColumnText: (row: BoardItemDto) => row.name,
};

const rowWith = (id: number, value: unknown) =>
  ({ id, name: `Task ${id}`, group_id: 1, values: value === undefined ? {} : { "5": value }, children: [] }) as unknown as BoardItemDto;

describe("Timeline values", () => {
  test("the table's \"start..end\" string reads as a day range", () => {
    expect(getValueDateRange(timeline, "2026-09-24..2026-09-27")).toEqual({ start: "2026-09-24", end: "2026-09-27" });
  });

  test("a one day string range and a string with only one edge read as that day", () => {
    expect(getValueDateRange(timeline, "2026-09-22..2026-09-22")).toEqual({ start: "2026-09-22", end: "2026-09-22" });
    expect(getValueDateRange(timeline, "2026-09-22..")).toEqual({ start: "2026-09-22", end: "2026-09-22" });
    expect(getValueDateRange(timeline, "..2026-09-22")).toEqual({ start: "2026-09-22", end: "2026-09-22" });
  });

  test("the object form still reads the same", () => {
    expect(getValueDateRange(timeline, { start: "2026-09-24", end: "2026-09-27" } as never)).toEqual({ start: "2026-09-24", end: "2026-09-27" });
  });

  test("empty or malformed values read as no date", () => {
    expect(getValueDateRange(timeline, "..")).toBeNull();
    expect(getValueDateRange(timeline, "not a date")).toBeNull();
    expect(getValueDateRange(timeline, "")).toBeNull();
  });

  test("sorting by Timeline orders string ranges by their start day, empty last", () => {
    const sort = buildBoardSortOptions(sources).find((option) => option.id === "5")!;
    const rows = [
      rowWith(1, "2026-09-25..2026-09-26"),
      rowWith(2, undefined),
      rowWith(3, "2026-09-22..2026-09-22"),
      rowWith(4, { start: "2026-09-24", end: "2026-09-27" }),
    ];
    expect(rows.map((row) => sort.getValue(row))).toEqual(["2026-09-25", null, "2026-09-22", "2026-09-24"]);
  });

  test("a Timeline filter field matches string ranges", () => {
    const field = buildBoardFilterFields(sources).find((candidate) => candidate.id === "5")!;
    expect(field.kind).toBe("date");
    expect(field.getDateRange!(rowWith(1, "2026-09-25..2026-09-26"))).toEqual({ start: "2026-09-25", end: "2026-09-26" });
  });
});
