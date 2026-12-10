import { afterEach, describe, expect, test, vi } from "vitest";
import { getApiErrorMessage } from "@/lib/api-error";
import { boardContentService } from "@/services/board-content.service";

// `fetch` is replaced by a stub that records the request, so these pin down the URL, verb
// and body every row menu action sends without needing the API.

type RecordedCall = { url: string; method: string; body: unknown };

let calls: RecordedCall[] = [];

const stubFetch = (status: number, payload: unknown) => {
  calls = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: String(init?.method), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });
  });
};

const rejectionOf = (promise: Promise<unknown>) => promise.then(() => null, (rejection) => rejection);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("row menu requests", () => {
  test("Convert to subitem sends the new parent to the parent endpoint and returns the item", async () => {
    stubFetch(200, { item: { id: 7, parent_id: 3, group_id: 1, position: 2, values: {} } });
    const item = await boardContentService.updateItemParent(5, 7, { parent_id: 3 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { parent_id: 3 } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/items\/7\/parent$/);
    expect(item.parent_id).toBe(3);
  });

  test("Convert to item sends a null parent together with the table it lands in", async () => {
    stubFetch(200, { item: { id: 7, parent_id: null, group_id: 9, position: 0, values: {} } });
    await boardContentService.updateItemParent(5, 7, { parent_id: null, group_id: 9 });
    expect(calls[0].body).toEqual({ parent_id: null, group_id: 9 });
  });

  test("Create new item below sends after_item_id and no table", async () => {
    stubFetch(201, { item: { id: 8 } });
    const created = await boardContentService.createItem(5, { name: "New item", after_item_id: 7 });
    expect(calls[0]).toMatchObject({ method: "POST", body: { name: "New item", after_item_id: 7 } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/items$/);
    expect(calls[0].body).not.toHaveProperty("group_id");
    expect(created.id).toBe(8);
  });

  test("Move to group sends the item ids and the target table", async () => {
    stubFetch(200, { items: [{ id: 7, group_id: 2, position: 4 }] });
    const moved = await boardContentService.moveItems(5, [7], 2);
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { item_ids: [7], group_id: 2 } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/items\/move$/);
    expect(moved[0].position).toBe(4);
  });

  test("Archive sends the ids to the archive endpoint, not the delete one", async () => {
    stubFetch(200, { message: "Items archived successfully." });
    await boardContentService.archiveItems(5, [7]);
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { item_ids: [7] } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/items\/archive$/);
  });

  test("Delete sends a DELETE for that one item", async () => {
    stubFetch(200, { message: "Item deleted successfully." });
    await boardContentService.deleteItem(5, 7);
    expect(calls[0].method).toBe("DELETE");
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/items\/7$/);
  });

  test("Duplicate sends with_subitems so the item can be copied on its own", async () => {
    stubFetch(201, { items: [{ id: 9 }] });
    await boardContentService.duplicateItems(5, [7], { with_subitems: false });
    expect(calls[0]).toMatchObject({ method: "POST", body: { item_ids: [7], with_subitems: false, with_updates: false } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/items\/duplicate$/);
  });

  test("Duplicate without options keeps the selection bar behavior: subitems, no updates", async () => {
    stubFetch(201, { items: [{ id: 9 }, { id: 10 }] });
    const items = await boardContentService.duplicateItems(5, [7, 8]);
    expect(calls[0]).toMatchObject({ method: "POST", body: { item_ids: [7, 8], with_subitems: true, with_updates: false } });
    expect(items.map((item) => item.id)).toEqual([9, 10]);
  });

  test("Duplicate surfaces a server error to the caller", async () => {
    stubFetch(500, { message: "Server Error" });
    await expect(boardContentService.duplicateItems(5, [7], { with_updates: true })).rejects.toBeTruthy();
  });

  test("Duplicate with updates sends with_updates and a request key per call", async () => {
    stubFetch(201, { items: [{ id: 9 }] });
    await boardContentService.duplicateItems(5, [7], { with_updates: true });
    await boardContentService.duplicateItems(5, [7], { with_updates: true });
    expect(calls[0]).toMatchObject({ method: "POST", body: { item_ids: [7], with_subitems: true, with_updates: true } });
    const [first_key, second_key] = calls.map((call) => (call.body as { request_key: string }).request_key);
    expect(first_key).toEqual(expect.any(String));
    expect(second_key).not.toBe(first_key);
  });

  test("Mark as priority patches is_priority on the item", async () => {
    stubFetch(200, { item: { id: 7, is_priority: true } });
    const item = await boardContentService.updateItem(5, 7, { is_priority: true });
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { is_priority: true } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/items\/7$/);
    expect(item.is_priority).toBe(true);
  });

  test("Set recurring and Stop recurring use the recurrence endpoint", async () => {
    stubFetch(200, { recurrence: { frequency: "weekly", interval_count: 2 } });
    const saved = await boardContentService.setItemRecurrence(5, 7, { frequency: "weekly", interval_count: 2 });
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { frequency: "weekly", interval_count: 2 } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/items\/7\/recurrence$/);
    expect(saved).toEqual({ frequency: "weekly", interval_count: 2 });

    stubFetch(200, { message: "Item is no longer recurring." });
    await boardContentService.clearItemRecurrence(5, 7);
    expect(calls[0].method).toBe("DELETE");
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/items\/7\/recurrence$/);
  });

  test("requests carry the stored access token", async () => {
    localStorage.setItem("access_token", "token-123");
    const seen_headers: Record<string, string>[] = [];
    vi.stubGlobal("fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
      seen_headers.push(init?.headers as Record<string, string>);
      return new Response("{}", { status: 200 });
    });
    await boardContentService.archiveItems(5, [7]);
    expect(seen_headers[0].Authorization).toBe("Bearer token-123");
  });
});

describe("failed requests", () => {
  test("a 422 from the parent endpoint rejects with the validation message the toast shows", async () => {
    stubFetch(422, {
      message: "An item with its own subitems cannot be converted into a subitem.",
      errors: { parent_id: ["An item with its own subitems cannot be converted into a subitem."] },
    });
    const error = await rejectionOf(boardContentService.updateItemParent(5, 7, { parent_id: 3 }));
    expect(error.status_code).toBe(422);
    expect(getApiErrorMessage(error, "Couldn't convert the row. Please try again.")).toBe("An item with its own subitems cannot be converted into a subitem.");
  });

  test("a 403 rejects so the caller can report it", async () => {
    stubFetch(403, { message: "This action is unauthorized." });
    const error = await rejectionOf(boardContentService.archiveItems(5, [7]));
    expect(error.status_code).toBe(403);
    expect(getApiErrorMessage(error, "fallback")).toBe("This action is unauthorized.");
  });

  test("a response with no JSON body still rejects with the generic message", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html>Server error</html>", { status: 500 }));
    const error = await rejectionOf(boardContentService.deleteItem(5, 7));
    expect(error.status_code).toBe(500);
    expect(getApiErrorMessage(error, "Couldn't delete the row. Please try again.")).toBe("An unexpected error occurred");
  });
});

describe("group menu requests", () => {
  test("Change group color sends the new accent color to the group endpoint", async () => {
    stubFetch(200, { group: { id: 4, name: "Backlog", accent_color: "#e04455", position: 0 } });
    const group = await boardContentService.updateGroup(5, 4, { accent_color: "#e04455" });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { accent_color: "#e04455" } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/groups\/4$/);
    expect(group.accent_color).toBe("#e04455");
  });

  test("Move group sends the target slot and returns the resequenced list", async () => {
    stubFetch(200, { group: { id: 4, position: 0 }, groups: [{ id: 4, position: 0 }, { id: 3, position: 1 }] });
    const result = await boardContentService.moveGroup(5, 4, 0);
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { position: 0 } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/groups\/4\/move$/);
    expect(result.groups.map((group) => group.id)).toEqual([4, 3]);
  });

  test("Archive group patches the archive endpoint, it does not delete", async () => {
    stubFetch(200, { group: { id: 4, name: "Backlog" } });
    await boardContentService.archiveGroup(5, 4);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("PATCH");
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/groups\/4\/archive$/);
  });

  test("Duplicate this group sends whether the items come along", async () => {
    stubFetch(201, { group: { id: 8, name: "Backlog copy" } });
    await boardContentService.duplicateGroup(5, 4, false);
    expect(calls[0]).toMatchObject({ method: "POST", body: { with_items: false } });
    expect(calls[0].url).toMatch(/\/api\/boards\/5\/groups\/4\/duplicate$/);
  });

  test("a rejected move surfaces the server message so the board can report it", async () => {
    stubFetch(403, { errors: { board: ["You have view-only access to this board."] } });
    const error = await rejectionOf(boardContentService.moveGroup(5, 4, 1));
    expect(error.status_code).toBe(403);
  });
});

describe("paged table rows", () => {
  test("asks for one page of one table and returns its rows with the next offset", async () => {
    stubFetch(200, { data: [{ id: 1 }, { id: 2 }], meta: { has_more: true, next_offset: 202 } });
    const page = await boardContentService.getGroupItemsPage(5, 8, 3, 200, 2);
    const url = new URL(calls[0].url, "http://localhost");
    expect(url.pathname).toMatch(/\/api\/boards\/5\/items$/);
    expect(url.searchParams.get("view_id")).toBe("8");
    expect(url.searchParams.getAll("group_ids[]")).toEqual(["3"]);
    expect(url.searchParams.get("limit")).toBe("2");
    expect(url.searchParams.get("offset")).toBe("200");
    expect(page).toEqual({ items: [{ id: 1 }, { id: 2 }], has_more: true, next_offset: 202 });
  });
});

describe("a dashboard's search and filter, paged per table", () => {
  const narrowing = {
    search: "launch",
    filter: {
      filter_state: { selected_person_ids: ["4"] } as never,
      today: "2026-12-10",
      timezone: "America/Bogota",
    },
  };

  test("first asks only for the matches per table, in one request with the search and the filter", async () => {
    stubFetch(200, { data: [], meta: { total: 3, group_counts: { "11": 2, "12": 1 } } });
    const counts = await boardContentService.getNarrowedMatchCounts(5, 8, narrowing);
    const url = new URL(calls[0].url, "http://localhost");
    expect(url.pathname).toMatch(/\/api\/boards\/5\/items$/);
    expect(url.searchParams.get("only_counts")).toBe("1");
    expect(url.searchParams.get("search")).toBe("launch");
    expect(JSON.parse(url.searchParams.get("filter_state") ?? "{}")).toEqual({ selected_person_ids: ["4"] });
    expect(url.searchParams.get("today")).toBe("2026-12-10");
    expect(url.searchParams.get("limit")).toBeNull();
    expect(counts).toEqual({ total: 3, group_counts: { "11": 2, "12": 1 } });
  });

  test("then loads one table's matches a page at a time", async () => {
    stubFetch(200, { data: [{ id: 1 }], meta: { has_more: true, next_offset: 400 } });
    const page = await boardContentService.getNarrowedGroupItemsPage(5, 8, { search: "launch", filter: null }, 11, 200, 200);
    const url = new URL(calls[0].url, "http://localhost");
    expect(url.searchParams.getAll("group_ids[]")).toEqual(["11"]);
    expect(url.searchParams.get("search")).toBe("launch");
    expect(url.searchParams.get("filter_state")).toBeNull();
    expect(url.searchParams.get("limit")).toBe("200");
    expect(url.searchParams.get("offset")).toBe("200");
    expect(page).toEqual({ items: [{ id: 1 }], has_more: true, next_offset: 400 });
  });

  test("without a limit it brings every remaining match of the table at once", async () => {
    stubFetch(200, { data: [{ id: 1 }, { id: 2 }] });
    const page = await boardContentService.getNarrowedGroupItemsPage(5, null, narrowing, 11, 0, null);
    const url = new URL(calls[0].url, "http://localhost");
    expect(url.searchParams.get("limit")).toBeNull();
    expect(url.searchParams.get("view_id")).toBeNull();
    expect(page).toEqual({ items: [{ id: 1 }, { id: 2 }], has_more: false, next_offset: 2 });
  });
});
