import { describe, expect, test } from "vitest";
import { clampLayout, compactLayout, findFreeSpot, placeWidget, sameLayouts, type GridEntry } from "@/components/dashboard/widgets/gridLayout";

const at = (id: number, x: number, y: number, w: number, h: number): GridEntry => ({ id, x, y, w, h });

describe("dashboard grid layout", () => {
  test("widgets float up to close gaps", () => {
    const result = compactLayout([at(1, 0, 6, 6, 4), at(2, 6, 10, 6, 4)]);
    expect(result).toEqual([at(1, 0, 0, 6, 4), at(2, 6, 0, 6, 4)]);
  });

  test("a widget dropped on another pushes it down", () => {
    const entries = [at(1, 0, 0, 6, 4), at(2, 6, 0, 6, 4)];
    const result = placeWidget(entries, 2, { x: 0, y: 0, w: 6, h: 4 });
    expect(result.find((entry) => entry.id === 2)).toMatchObject({ x: 0, y: 0 });
    expect(result.find((entry) => entry.id === 1)).toMatchObject({ x: 0, y: 4 });
  });

  test("resizing wider pushes the neighbour under it", () => {
    const entries = [at(1, 0, 0, 6, 4), at(2, 6, 0, 6, 4)];
    const result = placeWidget(entries, 1, { x: 0, y: 0, w: 9, h: 4 });
    expect(result.find((entry) => entry.id === 1)).toMatchObject({ w: 9 });
    expect(result.find((entry) => entry.id === 2)).toMatchObject({ x: 6, y: 4 });
  });

  test("layouts stay inside the 12 columns and above the minimum size", () => {
    expect(clampLayout({ x: 10, y: -2, w: 6, h: 1 })).toEqual({ x: 6, y: 0, w: 6, h: 2 });
  });

  test("a new widget takes the first free spot", () => {
    expect(findFreeSpot([at(1, 0, 0, 6, 4)], 6, 4)).toEqual({ x: 6, y: 0, w: 6, h: 4 });
    expect(findFreeSpot([at(1, 0, 0, 12, 4)], 4, 3)).toEqual({ x: 0, y: 4, w: 4, h: 3 });
  });

  test("detects when a drag ended where it started", () => {
    expect(sameLayouts([at(1, 0, 0, 6, 4)], [at(1, 0, 0, 6, 4)])).toBe(true);
    expect(sameLayouts([at(1, 0, 0, 6, 4)], [at(1, 0, 4, 6, 4)])).toBe(false);
  });
});
