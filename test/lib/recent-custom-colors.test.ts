import { beforeEach, describe, expect, test, vi } from "vitest";
import { PALETTE } from "@/lib/color-palette";
import {
  MAX_RECENT_CUSTOM_COLORS,
  parseRecentCustomColors,
  readRecentCustomColors,
  rememberCustomColor,
  subscribeRecentCustomColors,
} from "@/lib/recent-custom-colors";

describe("recent custom colors", () => {
  beforeEach(() => localStorage.clear());

  test("starts empty", () => {
    expect(readRecentCustomColors()).toEqual([]);
  });

  test("the newest color comes first, lowercased, without duplicates", () => {
    rememberCustomColor("#FF6F61");
    rememberCustomColor("#3d5afe");
    rememberCustomColor("#ff6f61");
    expect(readRecentCustomColors()).toEqual(["#ff6f61", "#3d5afe"]);
  });

  test("palette colors are not remembered, they are already in the grid", () => {
    rememberCustomColor(PALETTE.plum);
    rememberCustomColor(PALETTE.red.toUpperCase());
    expect(readRecentCustomColors()).toEqual([]);
  });

  test("keeps one row of colors at most", () => {
    const colors = ["#000001", "#000002", "#000003", "#000004", "#000005", "#000006", "#000007"];
    colors.forEach(rememberCustomColor);
    expect(readRecentCustomColors()).toHaveLength(MAX_RECENT_CUSTOM_COLORS);
    expect(readRecentCustomColors()[0]).toBe("#000007");
    expect(readRecentCustomColors()).not.toContain("#000001");
  });

  test("open pickers are told when a color is remembered, until they unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeRecentCustomColors(listener);
    rememberCustomColor("#ff6f61");
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    rememberCustomColor("#3d5afe");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("bad stored data is ignored instead of breaking the picker", () => {
    expect(parseRecentCustomColors("not json")).toEqual([]);
    expect(parseRecentCustomColors('{"a":1}')).toEqual([]);
    expect(parseRecentCustomColors('["#ff6f61", 12, "red", "#FFF", "#3d5afe"]')).toEqual(["#ff6f61", "#3d5afe"]);
  });

  test("a blocked storage does not throw", () => {
    const set_item = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => rememberCustomColor("#ff6f61")).not.toThrow();
    set_item.mockRestore();
  });
});
