import { describe, expect, test } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useBoardTable, type UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import { visibleRowSequence } from "@/components/board/table/treeUtils";
import { makeGroups } from "../../support/tableFixtures";

// The table hook behind "Always show subitems table": the expand arrow only flips the item's open
// state (whatever its subitem count), and "Add subitem" creates the row under that item and keeps it open.

// `initial_groups` must keep the same identity across renders, the hook re-syncs its state whenever it changes.
const setup = (config: UseBoardTableConfig = {}) => {
  const initial_groups = makeGroups();
  return renderHook(() => useBoardTable({ initial_groups, ...config }));
};

type HookResult = ReturnType<typeof setup>["result"];

const itemOf = (result: HookResult, item_id: string) => result.current.state.groups.flatMap((g) => g.items).find((it) => it.id === item_id)!;
const allNodeIds = (result: HookResult) =>
  result.current.state.groups.flatMap((g) => g.items.flatMap((it) => [it.id, ...it.subs.map((s) => s.id)]));

describe("toggleItemOpen", () => {
  test("opens and closes an item without subitems", () => {
    const { result } = setup();
    expect(itemOf(result, "b").subs).toHaveLength(0);

    act(() => result.current.actions.toggleItemOpen("b"));
    expect(result.current.state.open_map.b).toBe(true);

    act(() => result.current.actions.toggleItemOpen("b"));
    expect(result.current.state.open_map.b).toBe(false);
  });

  test("never creates, edits or removes rows", () => {
    const { result } = setup();
    const ids_before = allNodeIds(result);
    const subs_before = itemOf(result, "a").subs;

    act(() => result.current.actions.toggleItemOpen("a"));
    act(() => result.current.actions.toggleItemOpen("b"));
    act(() => result.current.actions.toggleItemOpen("a"));

    expect(allNodeIds(result)).toEqual(ids_before);
    expect(itemOf(result, "a").subs).toEqual(subs_before);
    expect(itemOf(result, "b").subs).toHaveLength(0);
    expect(result.current.state.editing_id).toBeNull();
  });

  test("only opens the item it was called for", () => {
    const { result } = setup();
    act(() => result.current.actions.toggleItemOpen("b"));
    expect(result.current.state.open_map.b).toBe(true);
    expect(result.current.state.open_map.a).toBeFalsy();
    expect(result.current.state.open_map.c).toBeFalsy();
  });
});

describe("addSubitem on an item without subitems", () => {
  test("creates the first subitem under that item and starts renaming it", () => {
    const { result } = setup();
    let new_id = "";
    act(() => {
      new_id = result.current.actions.addSubitem("b");
    });

    const subs = itemOf(result, "b").subs;
    expect(subs.map((s) => s.id)).toEqual([new_id]);
    expect(subs[0].name).toBe("New subitem");
    expect(result.current.state.editing_id).toBe(new_id);
    expect(result.current.state.edit_select_all).toBe(true);
  });

  test("keeps an already open item open", () => {
    const { result } = setup();
    act(() => result.current.actions.toggleItemOpen("b"));
    act(() => {
      result.current.actions.addSubitem("b");
    });
    expect(result.current.state.open_map.b).toBe(true);
  });

  test("opens a closed item so the new subitem is in view", () => {
    const { result } = setup();
    act(() => {
      result.current.actions.addSubitem("c");
    });
    expect(result.current.state.open_map.c).toBe(true);
  });

  test("uses the real backend id when the board passes one", () => {
    const { result } = setup();
    act(() => {
      result.current.actions.addSubitem("b", "real-42");
    });
    expect(itemOf(result, "b").subs.map((s) => s.id)).toEqual(["real-42"]);
  });

  test("does not add a board level item or touch other items", () => {
    const { result } = setup();
    const root_ids_before = result.current.state.groups.map((g) => g.items.map((it) => it.id));
    const other_subs_before = itemOf(result, "a").subs.map((s) => s.id);

    act(() => {
      result.current.actions.addSubitem("b");
    });

    expect(result.current.state.groups.map((g) => g.items.map((it) => it.id))).toEqual(root_ids_before);
    expect(itemOf(result, "a").subs.map((s) => s.id)).toEqual(other_subs_before);
  });
});

describe("visibleRowSequence with an open empty item", () => {
  test("lists no subitem rows for it, so arrow key navigation is unchanged", () => {
    const groups = makeGroups();
    const rows = visibleRowSequence(groups, {}, { b: true }).map((row) => row.node_id);
    expect(rows).toEqual(["a", "b", "c"]);
  });

  test("lists the subitems of an open item that has them", () => {
    const groups = makeGroups();
    const rows = visibleRowSequence(groups, {}, { a: true, b: true }).map((row) => row.node_id);
    expect(rows).toEqual(["a", "a1", "a2", "b", "c"]);
  });
});
