import { describe, expect, test } from "vitest";
import type { DashboardDataBoard } from "@/types/dashboard";
import {
  boardFilterModel,
  countAllBoardFilterPicks,
  facetCounts,
  normalizeBoardFilters,
  sameBoardFilters,
} from "@/components/dashboard/filter/dashboardFilter";

const board: DashboardDataBoard = {
  id: 5,
  label: "Book Deliveries 1",
  columns: [
    { id: "1", label: "Status", type: "status", options: [
      { id: "on", label: "On Route", color: "#a25ddc" },
      { id: "late", label: "Delayed", color: "#c4c4c4" },
    ] },
    { id: "2", label: "Driver", type: "people", options: [] },
    { id: "3", label: "Covers", type: "files", options: [] },
  ],
  groups: [
    { id: 10, name: "Classics Deliveries", color: "#579bfc" },
    { id: 11, name: "Kids Fiction", color: "#00c875" },
  ],
  items: [
    { id: 1, name: "War and Peace", group_id: 10, created_at: null, values: { "1": "on", "2": ["7"] } },
    { id: 2, name: "Songbirds", group_id: 10, created_at: null, values: { "1": "late" } },
    { id: 3, name: "Matilda", group_id: 11, created_at: null, values: { "1": "on" } },
  ],
};

const people = [
  { id: "7", full_name: "Lindy Park", profile_photo_url: null },
  { id: "8", full_name: "Not On Board", profile_photo_url: null },
];

const context = { today: "2026-12-04", current_person_id: null };

describe("dashboard filter", () => {
  test("columns become Quick filters facets, files are left out and only assigned people are offered", () => {
    const model = boardFilterModel(board, people);
    expect(model.facets.map((facet) => facet.label)).toEqual(["Group", "Status", "Driver"]);
    expect(model.persons.map((person) => person.name)).toEqual(["Lindy Park"]);
  });

  test("counts are faceted: a column's counts ignore its own picks but follow the others", () => {
    const model = boardFilterModel(board, people);
    const counts = facetCounts(board.items, model, {
      quick_filter_selections: { "1": ["on"] },
      advanced_filter_rows: [],
      advanced_filter_operator: "and",
    }, context);
    expect(counts["1"]).toMatchObject({ on: 2, late: 1 });
    expect(counts.__group__).toMatchObject({ "10": 1, "11": 1 });
  });

  test("empty picks are dropped and order does not make a filter dirty", () => {
    const raw = {
      "5": { quick_filter_selections: { "1": ["late", "on"], "2": [] }, advanced_filter_rows: [], advanced_filter_operator: "and" as const },
      "6": { quick_filter_selections: {}, advanced_filter_rows: [], advanced_filter_operator: "and" as const },
    };
    expect(normalizeBoardFilters(raw)).toEqual({
      "5": { quick_filter_selections: { "1": ["late", "on"] }, advanced_filter_rows: [], advanced_filter_operator: "and" },
    });
    expect(normalizeBoardFilters([])).toEqual({});
    const reordered = { "5": { quick_filter_selections: { "1": ["on", "late"] }, advanced_filter_rows: [], advanced_filter_operator: "and" as const } };
    expect(sameBoardFilters(raw, reordered)).toBe(true);
    expect(countAllBoardFilterPicks(raw)).toBe(2);
  });
});
