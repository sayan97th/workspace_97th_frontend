import { describe, expect, test } from "vitest";
import { DEFAULT_OPTION_COLOR, OPTION_LABEL_INK, optionPillVars } from "@/components/board/table/colorUtils";

const varsOf = (color: string | null | undefined) => optionPillVars(color) as Record<string, string>;

describe("optionPillVars", () => {
  test("keeps the chosen brand color exactly, with white text on a dark fill", () => {
    expect(varsOf("#1b2f8f")).toEqual({ "--option-pill-color": "#1b2f8f", "--option-pill-ink": "#ffffff" });
  });

  test("uses the Status column's white text on a light fill too", () => {
    expect(varsOf("#f6e7a1")["--option-pill-ink"]).toBe(OPTION_LABEL_INK);
    expect(OPTION_LABEL_INK).toBe("#ffffff");
  });

  test("expands a short hex", () => {
    expect(varsOf("#abc")["--option-pill-color"]).toBe("#aabbcc");
  });

  test("falls back to the default gray when the color is missing or invalid", () => {
    expect(varsOf("")["--option-pill-color"]).toBe(DEFAULT_OPTION_COLOR);
    expect(varsOf(null)["--option-pill-color"]).toBe(DEFAULT_OPTION_COLOR);
    expect(varsOf("blue")["--option-pill-color"]).toBe(DEFAULT_OPTION_COLOR);
  });
});
