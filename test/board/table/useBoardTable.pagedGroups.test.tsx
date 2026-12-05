import { describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useBoardTable, type UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup } from "@/components/board/table/types";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// A big table streams in page by page (`has_more_items`). "Select all items" must not leave
// the rows that haven't loaded yet unchecked: it asks for them and selects once they land.

const partialGroup = (): BoardTableGroup => ({ ...makeGroup("g1", [makeItem("a"), makeItem("b")]), has_more_items: true, item_count: 4 });
const completeGroup = (): BoardTableGroup => makeGroup("g1", [makeItem("a"), makeItem("b"), makeItem("c"), makeItem("d")]);

const setup = (config: UseBoardTableConfig) =>
  renderHook(({ initial_groups }) => useBoardTable({ ...config, initial_groups }), { initialProps: { initial_groups: [partialGroup()] } });

const selectedIds = (result: ReturnType<typeof setup>["result"]) =>
  Object.keys(result.current.state.selected_map).filter((id) => result.current.state.selected_map[id]).sort();

describe("Select all items on a partly loaded table", () => {
  test.each(["selectAllInGroup", "toggleGroupSelection"] as const)("%s asks for the remaining rows and waits for them", (action) => {
    const onRequestRemainingGroupItems = vi.fn();
    const { result, rerender } = setup({ onRequestRemainingGroupItems });

    act(() => result.current.actions[action]("g1"));
    expect(onRequestRemainingGroupItems).toHaveBeenCalledExactlyOnceWith("g1");
    expect(selectedIds(result)).toEqual([]);

    rerender({ initial_groups: [completeGroup()] });
    expect(selectedIds(result)).toEqual(["a", "b", "c", "d"]);
  });

  test("a complete table is selected right away, nothing is requested", () => {
    const onRequestRemainingGroupItems = vi.fn();
    const initial_groups = [completeGroup()];
    const { result } = renderHook(() => useBoardTable({ initial_groups, onRequestRemainingGroupItems }));

    act(() => result.current.actions.selectAllInGroup("g1"));
    expect(onRequestRemainingGroupItems).not.toHaveBeenCalled();
    expect(Object.keys(result.current.state.selected_map).sort()).toEqual(["a", "b", "c", "d"]);
  });
});
