import { describe, expect, test } from "vitest";
import { PALETTE, PALETTE_CYCLE } from "@/lib/color-palette";
import { CHART_FADED_OPACITY, fadeChartColor, getCategoricalPalette, getSeriesColor } from "@/components/board/chart/chartDesign";

describe("chart series palette", () => {
  test("light and dark modes each keep eight fixed hues in the same slot order", () => {
    const light = getCategoricalPalette(false);
    const dark = getCategoricalPalette(true);

    expect(light).toHaveLength(8);
    expect(dark).toHaveLength(8);
    expect(light).toEqual(PALETTE_CYCLE.slice(0, 8));
    expect(dark).toEqual(light);
    expect(new Set(light).size).toBe(8);
  });

  test("a series takes the hue of its slot", () => {
    expect(getSeriesColor(0, false)).toBe(PALETTE.green);
    expect(getSeriesColor(1, false)).toBe(PALETTE.amber);
    expect(getSeriesColor(7, true)).toBe(PALETTE.rose);
  });

  test("series past the eighth fall back to one neutral, never a cycled hue", () => {
    expect(getSeriesColor(8, false)).toBe("#9a998f");
    expect(getSeriesColor(20, false)).toBe("#9a998f");
    expect(getSeriesColor(8, true)).toBe("#6b6a63");
  });
});

describe("faded chart colors", () => {
  test("a six digit hex becomes rgba at the faded strength", () => {
    expect(fadeChartColor("#579bfc")).toBe(`rgba(87, 155, 252, ${CHART_FADED_OPACITY})`);
  });

  test("a three digit hex is expanded first, and any strength can be asked for", () => {
    expect(fadeChartColor("#f80", 0.5)).toBe("rgba(255, 136, 0, 0.5)");
    expect(fadeChartColor("  #FFFFFF ", 1)).toBe("rgba(255, 255, 255, 1)");
  });

  test("anything that is not a hex color is returned as it is", () => {
    expect(fadeChartColor("var(--color-shell-panel)")).toBe("var(--color-shell-panel)");
    expect(fadeChartColor("red")).toBe("red");
    expect(fadeChartColor("#12345")).toBe("#12345");
  });
});
