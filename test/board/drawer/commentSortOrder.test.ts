import { act, renderHook } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { sortComments } from "@/components/board/drawer/commentFilters";
import type { DrawerComment } from "@/components/board/drawer/types";
import { useCommentSortOrder } from "@/components/board/drawer/useCommentSortOrder";

const author = { id: "1", name: "Ana", initials: "AN", avatar_seed: 1 };

const comment = (id: string, posted_at_iso?: string): DrawerComment => ({
  id,
  author,
  posted_at: "",
  posted_at_iso,
  body: id,
  seen: false,
  seen_by: [],
  attachments: [],
  replies: [],
  view_count: 0,
  liked_by_me: false,
  like_count: 0,
  reactions: [],
});

const idsOf = (comments: DrawerComment[]) => comments.map((item) => item.id);

describe("sortComments", () => {
  const first = comment("first", "2026-12-01T09:00:00Z");
  const second = comment("second", "2026-12-02T09:00:00Z");
  const third = comment("third", "2026-12-03T09:00:00Z");

  test("newest puts the most recent update first", () => {
    expect(idsOf(sortComments([first, third, second], "newest"))).toEqual(["third", "second", "first"]);
  });

  test("oldest puts the earliest update first", () => {
    expect(idsOf(sortComments([third, first, second], "oldest"))).toEqual(["first", "second", "third"]);
  });

  test("an update with no timestamp yet (just posted) sorts as now, at the top when newest first", () => {
    const just_posted = comment("just-posted");
    expect(idsOf(sortComments([first, just_posted, third], "newest"))).toEqual(["just-posted", "third", "first"]);
  });

  test("does not mutate the given list", () => {
    const list = [first, second, third];
    sortComments(list, "newest");
    expect(idsOf(list)).toEqual(["first", "second", "third"]);
  });
});

describe("useCommentSortOrder", () => {
  test("uses the given default until the viewer picks an order", () => {
    const { result } = renderHook(() => useCommentSortOrder("item-drawer", "newest"));
    expect(result.current.sort_order).toBe("newest");
  });

  test("ignores an order saved under the old unversioned key", () => {
    localStorage.setItem("comment-sort-order:item-drawer", "oldest");
    const { result } = renderHook(() => useCommentSortOrder("item-drawer", "newest"));
    expect(result.current.sort_order).toBe("newest");
  });

  test("remembers the viewer's choice under the versioned key", () => {
    const { result } = renderHook(() => useCommentSortOrder("item-drawer", "newest"));
    act(() => result.current.setSortOrder("oldest"));

    expect(result.current.sort_order).toBe("oldest");
    expect(localStorage.getItem("comment-sort-order:v2:item-drawer")).toBe("oldest");
  });

  test("restores a saved choice on the next visit", () => {
    localStorage.setItem("comment-sort-order:v2:item-drawer", "oldest");
    const { result } = renderHook(() => useCommentSortOrder("item-drawer", "newest"));
    expect(result.current.sort_order).toBe("oldest");
  });

  test("keeps each kind of thread separate", () => {
    localStorage.setItem("comment-sort-order:v2:board-discussion", "oldest");
    const { result } = renderHook(() => useCommentSortOrder("item-drawer", "newest"));
    expect(result.current.sort_order).toBe("newest");
  });

  test("falls back to the default for an unknown stored value", () => {
    localStorage.setItem("comment-sort-order:v2:item-drawer", "sideways");
    const { result } = renderHook(() => useCommentSortOrder("item-drawer", "newest"));
    expect(result.current.sort_order).toBe("newest");
  });
});
