import { describe, expect, it } from "vitest";
import { isLabelTruncated } from "@/components/ui/dropdown/MenuRowTooltip";

/** A menu row whose label reports the given widths, since jsdom does no layout. */
const buildRow = (scroll_width: number, client_width: number): HTMLElement => {
  const row = document.createElement("button");
  const label = document.createElement("span");
  label.className = "action-menu__label";
  Object.defineProperty(label, "scrollWidth", { value: scroll_width });
  Object.defineProperty(label, "clientWidth", { value: client_width });
  row.appendChild(label);
  return row;
};

describe("isLabelTruncated", () => {
  it("is true when the label is wider than its box", () => {
    expect(isLabelTruncated(buildRow(220, 160))).toBe(true);
  });

  it("is false when the label fits, rounding included", () => {
    expect(isLabelTruncated(buildRow(160, 160))).toBe(false);
    expect(isLabelTruncated(buildRow(161, 160))).toBe(false);
  });

  it("is false for a row without a label", () => {
    expect(isLabelTruncated(document.createElement("button"))).toBe(false);
  });
});
