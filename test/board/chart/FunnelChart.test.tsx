import React from "react";
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { FunnelResult } from "@/components/dashboard/widgets/widgetData";
import FunnelChart from "@/components/board/chart/FunnelChart";

const result: FunnelResult = {
  stages: [
    { key: "new", label: "New", color: "#c4c4c4", value: 200, item_count: 5, percent_of_previous: null },
    { key: "proposal", label: "Proposal", color: "#784bd1", value: 150, item_count: 3, percent_of_previous: 75 },
    { key: "won", label: "Won", color: "#00c875", value: 50.4, item_count: 1, percent_of_previous: 33.6 },
  ],
  labels: [],
  conversion: 25.2,
  column_label: "Stage",
  y_label: "Sum of Deal Value",
  aggregate: "sum",
  item_count: 5,
  items: [],
  stage_items: {},
};

const renderFunnel = (props: Partial<React.ComponentProps<typeof FunnelChart>> = {}) =>
  render(<FunnelChart result={result} width={800} height={320} {...props} />);

describe("funnel chart", () => {
  test("draws one bar per stage with its label, value and item count", () => {
    const { container } = renderFunnel();

    expect(screen.getByRole("img", { name: "Funnel by Stage" })).toBeInTheDocument();
    expect(container.querySelectorAll(".funnel-chart__bar")).toHaveLength(3);
    expect(container.querySelectorAll(".funnel-chart__band")).toHaveLength(2);
    expect(Array.from(container.querySelectorAll(".funnel-chart__label")).map((node) => node.textContent)).toEqual(["New", "Proposal", "Won"]);
    expect(Array.from(container.querySelectorAll(".funnel-chart__value")).map((node) => node.textContent)).toEqual(["200", "150", "50.4"]);
    expect(Array.from(container.querySelectorAll("title")).map((node) => node.textContent)).toEqual([
      "New: 200 (5 items)",
      "Proposal: 150 (3 items)",
      "Won: 50.4 (1 item)",
    ]);
  });

  test("the tallest stage fills the plot and bars keep their stage color", () => {
    const { container } = renderFunnel();
    const bars = Array.from(container.querySelectorAll(".funnel-chart__bar"));

    expect(bars.map((bar) => bar.getAttribute("fill"))).toEqual(["#c4c4c4", "#784bd1", "#00c875"]);
    // 320 tall, 30px top and bottom padding: the first stage is 260px.
    expect(Number(bars[0].getAttribute("height"))).toBe(260);
    expect(Number(bars[1].getAttribute("height"))).toBe(195);
  });

  test("every stage after the first shows the share that made it through", () => {
    const { container } = renderFunnel();
    expect(Array.from(container.querySelectorAll(".funnel-chart__badge text")).map((node) => node.textContent)).toEqual(["75%", "33.6%"]);
  });

  test("the conversion to the last stage shows on wide charts only", () => {
    const { container, rerender } = renderFunnel();
    expect(container.querySelector(".funnel-chart__conversion-value")?.textContent).toBe("25.2 %");
    expect(screen.getByText("Conversion to Won")).toBeInTheDocument();

    rerender(<FunnelChart result={result} width={400} height={320} />);
    expect(container.querySelector(".funnel-chart__conversion")).toBeNull();

    rerender(<FunnelChart result={{ ...result, stages: [result.stages[0]] }} width={800} height={320} />);
    expect(container.querySelector(".funnel-chart__conversion")).toBeNull();
  });

  test("values can be hidden", () => {
    const { container } = renderFunnel({ show_values: false });
    expect(container.querySelectorAll(".funnel-chart__value")).toHaveLength(0);
  });

  test("stages are not buttons without a click handler", () => {
    const { container } = renderFunnel();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelector("svg")?.hasAttribute("data-selectable")).toBe(false);
  });

  test("a click, Enter or Space on a stage picks it", () => {
    const onSelectStage = vi.fn();
    renderFunnel({ onSelectStage });

    fireEvent.click(screen.getByRole("button", { name: "Show the items of Proposal" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Show the items of Won" }), { key: "Enter" });
    fireEvent.keyDown(screen.getByRole("button", { name: "Show the items of New" }), { key: " " });
    fireEvent.keyDown(screen.getByRole("button", { name: "Show the items of New" }), { key: "a" });

    expect(onSelectStage.mock.calls.map(([stage]) => stage.key)).toEqual(["proposal", "won", "new"]);
  });

  test("the picked stage is pressed and the others fade", () => {
    const { container } = renderFunnel({ onSelectStage: vi.fn(), selected_key: "won" });

    expect(screen.getByRole("button", { name: "Show the items of Won" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Show the items of New" })).toHaveAttribute("aria-pressed", "false");
    expect(container.querySelector("svg")).toHaveAttribute("data-has-selection", "true");
  });

  test("a picked key that is no longer a stage fades nothing", () => {
    const { container } = renderFunnel({ onSelectStage: vi.fn(), selected_key: "lost" });
    expect(container.querySelector("svg")?.hasAttribute("data-has-selection")).toBe(false);
  });

  test("an empty funnel still draws its axis without failing", () => {
    const { container } = renderFunnel({ result: { ...result, stages: [], conversion: 0 } });
    expect(container.querySelectorAll(".funnel-chart__bar")).toHaveLength(0);
    expect(container.querySelectorAll(".funnel-chart__grid line")).toHaveLength(3);
  });
});
