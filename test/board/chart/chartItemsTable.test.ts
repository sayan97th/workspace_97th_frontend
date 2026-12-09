import { describe, expect, test } from "vitest";
import type { DashboardDataBoard } from "@/types/dashboard";
import type { WidgetItem } from "@/components/dashboard/widgets/widgetData";
import { buildBoardScopes, buildColumnScopes, NAME_COLUMN_KEY } from "@/components/board/chart/chartItemsTable";

const board = (id: number, status_id: string): DashboardDataBoard => ({
  id,
  label: `Board ${id}`,
  columns: [
    { id: status_id, label: "Status", type: "status", options: [] },
    { id: `${id}1`, label: "Budget", type: "number", options: [] },
  ],
  groups: [
    { id: id * 10, name: "Open", color: "#579bfc" },
    { id: id * 10 + 1, name: "Closed", color: "#00c875" },
  ],
  items: [],
});

const campaigns = board(1, "10");
const budgets = board(2, "20");
const boards = [campaigns, budgets];

const item = (id: number, on: DashboardDataBoard, group_id: number, parent_id?: number): WidgetItem =>
  ({ id, name: `Item ${id}`, group_id, created_at: null, values: {}, board: on, ...(parent_id !== undefined ? { parent_id } : {}) }) as WidgetItem;

describe("board tables under a chart", () => {
  test("only boards holding a charted item get a scope, with each item and group once", () => {
    const scopes = buildBoardScopes([item(1, campaigns, 10), item(2, campaigns, 11), item(3, campaigns, 10)], boards, undefined);

    expect(Object.keys(scopes)).toEqual(["1"]);
    expect(scopes[1]).toEqual({ item_ids: [1, 2, 3], group_ids: [10, 11], visible_column_ids: null });
  });

  test("subitems point at their parent row, once per parent", () => {
    const scopes = buildBoardScopes([item(51, campaigns, 10, 1), item(52, campaigns, 10, 1), item(53, budgets, 20, 7)], boards, undefined);

    expect(scopes[1].item_ids).toEqual([1]);
    expect(scopes[2].item_ids).toEqual([7]);
  });

  test("no charted item means no board table at all", () => {
    expect(buildBoardScopes([], boards, ["status:status"])).toEqual({});
  });

  test("picked columns resolve to each board's own column ids", () => {
    const scopes = buildBoardScopes([item(1, campaigns, 10), item(2, budgets, 20)], boards, [NAME_COLUMN_KEY, "status:status"]);

    expect(scopes[1].visible_column_ids).toEqual(["10"]);
    expect(scopes[2].visible_column_ids).toEqual(["20"]);
  });

  test("picks that match nothing on a board show every column there", () => {
    const scopes = buildBoardScopes([item(1, campaigns, 10)], boards, ["people:owner"]);
    expect(scopes[1].visible_column_ids).toBeNull();
  });

  test("only the name picked hides every other column", () => {
    const scopes = buildBoardScopes([item(1, campaigns, 10)], boards, [NAME_COLUMN_KEY]);
    expect(scopes[1].visible_column_ids).toEqual([]);
  });
});

describe("whole board tables with picked columns", () => {
  test("nothing picked keeps the boards as they are", () => {
    expect(buildColumnScopes(boards, undefined)).toBeNull();
    expect(buildColumnScopes(boards, [])).toBeNull();
  });

  test("every row of every board shows, only the picked columns narrowed", () => {
    expect(buildColumnScopes(boards, ["number:budget"])).toEqual({
      1: { item_ids: null, group_ids: [], visible_column_ids: ["11"] },
      2: { item_ids: null, group_ids: [], visible_column_ids: ["21"] },
    });
  });
});
