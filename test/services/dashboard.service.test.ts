import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { dashboardScopeKey, dashboardService } from "@/services/dashboard.service";
import type { DashboardScope } from "@/types/dashboard";

type RecordedCall = { url: string; method: string; body: unknown };

let calls: RecordedCall[] = [];
let response_body: unknown = {};

beforeEach(() => {
  calls = [];
  response_body = {};
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: String(init?.method),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return new Response(JSON.stringify(response_body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const last = () => calls[calls.length - 1];
const dashboard_scope: DashboardScope = { kind: "dashboard", dashboard_id: 7 };
const board_view_scope: DashboardScope = { kind: "board_view", board_id: 3, view_id: 11 };

describe("dashboard scope keys", () => {
  test("each scope gets its own stable key", () => {
    expect(dashboardScopeKey(dashboard_scope)).toBe("dashboard:7");
    expect(dashboardScopeKey(board_view_scope)).toBe("board_view:3:11");
  });
});

describe("connected boards requests", () => {
  test("loading the boards reads the dashboard boards endpoint", async () => {
    response_body = { data: [], settings: { search_query: "", person_ids: [], board_filters: {} }, can_edit: true, max_boards: 50 };

    const response = await dashboardService.getBoards(7);

    expect(last()).toMatchObject({ method: "GET" });
    expect(last().url).toMatch(/\/api\/dashboards\/7\/boards$/);
    expect(response.max_boards).toBe(50);
  });

  test("saving the boards sends the full ordered list and returns the connected boards", async () => {
    response_body = { data: [{ id: 3 }, { id: 1 }] };

    const data = await dashboardService.syncBoards(7, [3, 1]);

    expect(last()).toMatchObject({ method: "PUT", body: { board_ids: [3, 1] } });
    expect(last().url).toMatch(/\/api\/dashboards\/7\/boards$/);
    expect(data).toEqual([{ id: 3 }, { id: 1 }]);
  });

  test("board options send a trimmed search only when there is one", async () => {
    response_body = { data: [] };

    await dashboardService.getBoardOptions(7);
    expect(last().url).toMatch(/\/api\/dashboards\/7\/board-options$/);

    await dashboardService.getBoardOptions(7, "   ");
    expect(last().url).toMatch(/\/api\/dashboards\/7\/board-options$/);

    await dashboardService.getBoardOptions(7, "  team & co ");
    expect(last().url).toMatch(/\/api\/dashboards\/7\/board-options\?search=team\+%26\+co$/);
  });

  test("saving the filter puts the settings and returns what the server kept", async () => {
    const settings = { search_query: "late", person_ids: ["4"], board_filters: {} };
    response_body = { settings: { ...settings, person_ids: ["4", "9"] } };

    const saved = await dashboardService.saveSettings(7, settings);

    expect(last()).toMatchObject({ method: "PUT", body: settings });
    expect(last().url).toMatch(/\/api\/dashboards\/7\/settings$/);
    expect(saved.person_ids).toEqual(["4", "9"]);
  });
});

describe("widget requests", () => {
  test.each([
    ["a dashboard", dashboard_scope, "/api/dashboards/7"],
    ["a board Dashboard tab", board_view_scope, "/api/boards/3/views/11/dashboard"],
  ])("every widget call of %s goes under its own root", async (_name, scope, root) => {
    response_body = { data: { id: 5 } };
    const escaped_root = root.replace(/\//g, "\\/");

    await dashboardService.createWidget(scope, { kind: "chart", layout: { x: 0, y: 4, w: 6, h: 8 } });
    expect(last()).toMatchObject({ method: "POST", body: { kind: "chart", layout: { x: 0, y: 4, w: 6, h: 8 } } });
    expect(last().url).toMatch(new RegExp(`${escaped_root}/widgets$`));

    await dashboardService.updateWidget(scope, 5, { title: "Renamed" });
    expect(last()).toMatchObject({ method: "PATCH", body: { title: "Renamed" } });
    expect(last().url).toMatch(new RegExp(`${escaped_root}/widgets/5$`));

    await dashboardService.duplicateWidget(scope, 5);
    expect(last()).toMatchObject({ method: "POST" });
    expect(last().url).toMatch(new RegExp(`${escaped_root}/widgets/5/duplicate$`));

    await dashboardService.deleteWidget(scope, 5);
    expect(last()).toMatchObject({ method: "DELETE" });
    expect(last().url).toMatch(new RegExp(`${escaped_root}/widgets/5$`));

    response_body = { data: [] };
    await dashboardService.saveWidgetLayout(scope, [{ id: 5, x: 6, y: 0, w: 6, h: 4 }]);
    expect(last()).toMatchObject({ method: "PUT", body: { layouts: [{ id: 5, x: 6, y: 0, w: 6, h: 4 }] } });
    expect(last().url).toMatch(new RegExp(`${escaped_root}/widgets/layout$`));

    response_body = { boards: [], people: [], is_truncated: false, max_items: 50000, version: "v1" };
    await dashboardService.getWidgetData(scope);
    expect(last()).toMatchObject({ method: "GET" });
    expect(last().url).toMatch(new RegExp(`${escaped_root}/widget-data$`));

    // A refresh sends the version it holds, the API may answer "not modified".
    response_body = { not_modified: true, version: "v1" };
    await expect(dashboardService.getWidgetData(scope, "v1")).resolves.toEqual({ not_modified: true, version: "v1" });
    expect(last().url).toMatch(new RegExp(`${escaped_root}/widget-data\\?version=v1$`));
  });

  test("a dashboard lists its widgets at /widgets, a board tab at the tab root", async () => {
    response_body = { data: [], can_edit: true, max_widgets: 30 };

    await dashboardService.getWidgets(dashboard_scope);
    expect(last().url).toMatch(/\/api\/dashboards\/7\/widgets$/);

    await dashboardService.getWidgets(board_view_scope);
    expect(last().url).toMatch(/\/api\/boards\/3\/views\/11\/dashboard$/);
  });

  test("a board tab saves its filter under the tab", async () => {
    const settings = { search_query: "", person_ids: [], board_filters: {} };
    response_body = { settings };

    await dashboardService.saveBoardViewSettings(3, 11, settings);

    expect(last()).toMatchObject({ method: "PUT", body: settings });
    expect(last().url).toMatch(/\/api\/boards\/3\/views\/11\/dashboard\/settings$/);
  });
});

describe("member requests", () => {
  test("members are listed, added, crowned, removed and given board access", async () => {
    response_body = { data: [], can_manage: true };

    await dashboardService.getMembers(7);
    expect(last()).toMatchObject({ method: "GET" });
    expect(last().url).toMatch(/\/api\/dashboards\/7\/members$/);

    await dashboardService.addMembers(7, [4, 9]);
    expect(last()).toMatchObject({ method: "POST", body: { user_ids: [4, 9] } });
    expect(last().url).toMatch(/\/api\/dashboards\/7\/members$/);

    await dashboardService.setMemberOwner(7, 4, true);
    expect(last()).toMatchObject({ method: "PATCH", body: { is_owner: true } });
    expect(last().url).toMatch(/\/api\/dashboards\/7\/members\/4$/);

    await dashboardService.removeMember(7, 4);
    expect(last()).toMatchObject({ method: "DELETE" });
    expect(last().url).toMatch(/\/api\/dashboards\/7\/members\/4$/);

    await dashboardService.grantBoardAccess(7, 4);
    expect(last()).toMatchObject({ method: "POST" });
    expect(last().url).toMatch(/\/api\/dashboards\/7\/members\/4\/board-access$/);
  });
});
