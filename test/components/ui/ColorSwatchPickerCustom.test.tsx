import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ColorSwatchPicker from "@/components/board/toolbar/ColorSwatchPicker";
import EditLabelsPanel, { type BoardOptionActions } from "@/components/board/cells/EditLabelsPanel";
import { PALETTE } from "@/lib/color-palette";
import { readRecentCustomColors } from "@/lib/recent-custom-colors";

const popover = () => document.querySelector(".color-swatch-popover") as HTMLElement | null;

const typeCustomHex = async (hex: string) => {
  await userEvent.click(screen.getByRole("button", { name: "Custom color" }));
  const field = screen.getByRole("textbox", { name: "Hex color" });
  await userEvent.clear(field);
  await userEvent.type(field, hex);
};

describe("ColorSwatchPicker with a custom color", () => {
  beforeEach(() => localStorage.clear());

  test("the popover offers Custom color next to the palette", async () => {
    render(<ColorSwatchPicker color={PALETTE.red} onSelect={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Choose color" }));
    expect(within(popover()!).getAllByRole("radio")).toHaveLength(18);
    expect(within(popover()!).getByRole("button", { name: "Custom color" })).toBeInTheDocument();
  });

  test("applying a custom color reports it and closes the popover", async () => {
    const onSelect = vi.fn();
    render(<ColorSwatchPicker color={PALETTE.red} onSelect={onSelect} />);
    const trigger = screen.getByRole("button", { name: "Choose color" });
    await userEvent.click(trigger);
    await typeCustomHex("FF6F61");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith("#ff6f61");
    expect(popover()).toBeNull();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(readRecentCustomColors()).toEqual(["#ff6f61"]);
  });

  test("Escape in the custom view goes back to the palette and keeps the popover open", async () => {
    const onSelect = vi.fn();
    render(<ColorSwatchPicker color={PALETTE.red} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: "Choose color" }));
    await userEvent.click(screen.getByRole("button", { name: "Custom color" }));

    await userEvent.keyboard("{Escape}");
    expect(popover()).not.toBeNull();
    expect(screen.queryByRole("textbox", { name: "Hex color" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Custom color" })).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(popover()).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  test("a record with a custom color shows it on the Custom color button and in the caption", async () => {
    render(<ColorSwatchPicker color="#ff6f61" onSelect={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Choose color" }));

    const custom_button = screen.getByRole("button", { name: "Custom color" });
    expect(custom_button).toHaveAttribute("data-active", "true");
    expect((custom_button.firstElementChild as HTMLElement).style.background).toBe("rgb(255, 111, 97)");
    expect(within(popover()!).getAllByRole("radio").every((radio) => radio.getAttribute("aria-checked") === "false")).toBe(true);
    expect(within(popover()!).getByText("FF6F61")).toBeInTheDocument();
  });

  test("a recent custom color is one click away in the Recent row", async () => {
    const onSelect = vi.fn();
    const { rerender } = render(<ColorSwatchPicker color={PALETTE.red} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: "Choose color" }));
    await typeCustomHex("3D5AFE{Enter}");

    rerender(<ColorSwatchPicker color={PALETTE.teal} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: "Choose color" }));
    expect(within(popover()!).getByText("Recent")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Custom, #3d5afe" }));
    expect(onSelect).toHaveBeenLastCalledWith("#3d5afe");
  });
});

describe("Edit Labels with a custom color", () => {
  beforeEach(() => localStorage.clear());

  const buildActions = (): BoardOptionActions => ({
    onRename: vi.fn(),
    onRecolor: vi.fn(),
    onDelete: vi.fn(),
  });

  test("a label is recolored with a custom hex from its paint bucket", async () => {
    const actions = buildActions();
    render(
      <EditLabelsPanel
        options={[
          { id: "open", label: "Open", color: PALETTE.aqua },
          { id: "testing", label: "Testing", color: PALETTE.plum },
        ]}
        actions={actions}
        onDone={vi.fn()}
      />
    );

    await userEvent.click(screen.getAllByRole("button", { name: "Choose color" })[1]);
    await typeCustomHex("FF6F61");
    // The panel has its own Apply too: the color one lives in the popover.
    await userEvent.click(within(popover()!).getByRole("button", { name: "Apply" }));

    expect(actions.onRecolor).toHaveBeenCalledExactlyOnceWith("testing", "#ff6f61");
    expect(popover()).toBeNull();
  });

  test("a palette pick still recolors the label with Tonk's hex", async () => {
    const actions = buildActions();
    render(<EditLabelsPanel options={[{ id: "open", label: "Open", color: PALETTE.aqua }]} actions={actions} onDone={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "Choose color" }));
    await userEvent.click(screen.getByRole("radio", { name: `Plum, ${PALETTE.plum}` }));

    expect(actions.onRecolor).toHaveBeenCalledExactlyOnceWith("open", PALETTE.plum);
  });

  test("a label that already has a custom color draws it on its paint bucket", () => {
    render(<EditLabelsPanel options={[{ id: "brand", label: "Brand", color: "#ff6f61" }]} actions={buildActions()} onDone={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Choose color" }).style.background).toBe("rgb(255, 111, 97)");
  });
});
