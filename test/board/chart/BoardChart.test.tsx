import React from "react";
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// `react-apexcharts` needs a real browser, the dynamic import resolves to a stub that shows its props.
vi.mock("next/dynamic", () => ({
  default: () =>
    function ApexStub(props: { type: string; height: number; series: unknown; options: unknown }) {
      return <div data-testid="apex" data-type={props.type} data-height={props.height} data-series={JSON.stringify(props.series)} data-options={JSON.stringify(props.options)} />;
    },
}));

import { BoardChart } from "@/components/board/chart";

describe("board chart wrapper", () => {
  test("passes the type, options and series through and is 420px tall by default", () => {
    render(<BoardChart type="bar" options={{ chart: { stacked: true } }} series={[{ name: "Count", data: [1, 2] }]} />);
    const chart = screen.getByTestId("apex");

    expect(chart).toHaveAttribute("data-type", "bar");
    expect(chart).toHaveAttribute("data-height", "420");
    expect(JSON.parse(chart.getAttribute("data-series")!)).toEqual([{ name: "Count", data: [1, 2] }]);
    expect(JSON.parse(chart.getAttribute("data-options")!)).toEqual({ chart: { stacked: true } });
  });

  test("takes a custom height and fills its container", () => {
    const { container } = render(<BoardChart type="donut" options={{}} series={[3, 4]} height={260} />);

    expect(screen.getByTestId("apex")).toHaveAttribute("data-height", "260");
    expect(container.firstElementChild).toHaveClass("w-full");
  });
});
