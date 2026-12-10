import { describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import DashboardPeopleFilter from "@/components/dashboard/DashboardPeopleFilter";
import type { BoardPersonOption } from "@/components/board/toolbar/types";

const person = (id: string, name: string): BoardPersonOption => ({ id, name, initials: name.slice(0, 2).toUpperCase(), avatar_seed: Number(id) });

const people = [person("1", "Ana Lopez"), person("2", "Blake Smith"), person("3", "Carla Diaz")];

/** Keeps the selection in state, the way the dashboard page does. */
const StatefulFilter = ({ onChange, initial_ids = [] }: { onChange: (ids: string[]) => void; initial_ids?: string[] }) => {
  const [selected_ids, setSelectedIds] = useState(initial_ids);
  return (
    <DashboardPeopleFilter
      people={people}
      current_person_id="1"
      selected_ids={selected_ids}
      onChange={(ids) => {
        setSelectedIds(ids);
        onChange(ids);
      }}
    />
  );
};

const openPanel = async () => {
  await userEvent.click(screen.getByRole("button", { name: "People" }));
  return screen.getByRole("dialog", { name: "Filter by person" });
};

describe("DashboardPeopleFilter", () => {
  test("lists everyone on the connected boards and marks the viewer as Me", async () => {
    render(<StatefulFilter onChange={vi.fn()} />);
    const panel = await openPanel();

    expect(within(panel).getByRole("button", { name: "Ana Lopez (Me)" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Blake Smith" })).toBeInTheDocument();
    expect(within(panel).getByText("3 people")).toBeInTheDocument();
  });

  test("picking people toggles them in the selection and counts them", async () => {
    const onChange = vi.fn();
    render(<StatefulFilter onChange={onChange} />);
    const panel = await openPanel();

    await userEvent.click(within(panel).getByRole("button", { name: "Blake Smith" }));
    await userEvent.click(within(panel).getByRole("button", { name: "Carla Diaz" }));
    expect(onChange).toHaveBeenLastCalledWith(["2", "3"]);
    expect(within(panel).getByRole("button", { name: "Blake Smith" })).toHaveAttribute("aria-pressed", "true");
    expect(within(panel).getByText("2 selected")).toBeInTheDocument();

    await userEvent.click(within(panel).getByRole("button", { name: "Blake Smith" }));
    expect(onChange).toHaveBeenLastCalledWith(["3"]);
  });

  test("the toolbar button shows how many people are picked", () => {
    render(<StatefulFilter onChange={vi.fn()} initial_ids={["2", "3"]} />);

    expect(screen.getByRole("button", { name: "People" })).toHaveTextContent(/^People\s*\/\s*2$/);
  });

  test("Clear selection empties the filter and is off when nothing is picked", async () => {
    const onChange = vi.fn();
    render(<StatefulFilter onChange={onChange} initial_ids={["2"]} />);
    const panel = await openPanel();

    await userEvent.click(within(panel).getByRole("button", { name: "Clear selection" }));

    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(within(panel).getByRole("button", { name: "Clear selection" })).toBeDisabled();
  });

  test("the search narrows people by name and says when nobody matches", async () => {
    render(<StatefulFilter onChange={vi.fn()} />);
    const panel = await openPanel();
    const search = within(panel).getByRole("textbox", { name: "Search people" });

    await userEvent.type(search, "car");
    expect(within(panel).getByRole("button", { name: "Carla Diaz" })).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Blake Smith" })).not.toBeInTheDocument();

    await userEvent.clear(search);
    await userEvent.type(search, "zed");
    expect(within(panel).getByText(/No people match/)).toBeInTheDocument();
  });

  test("a dashboard without people says so", async () => {
    render(<DashboardPeopleFilter people={[]} current_person_id={null} selected_ids={[]} onChange={vi.fn()} />);
    const panel = await openPanel();

    expect(within(panel).getByText("No people on these boards yet")).toBeInTheDocument();
  });
});
