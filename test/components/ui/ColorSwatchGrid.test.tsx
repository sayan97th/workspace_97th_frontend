import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ColorSwatchGrid from "@/components/ui/color-swatch-grid/ColorSwatchGrid";
import { PALETTE, PALETTE_SWATCHES } from "@/lib/color-palette";
import { readRecentCustomColors } from "@/lib/recent-custom-colors";

const swatch = (name: string, hex: string) => screen.getByRole("radio", { name: `${name}, ${hex}` });

describe("ColorSwatchGrid", () => {
  test("offers Tonk's palette as one radio group", () => {
    render(<ColorSwatchGrid value={null} onSelect={vi.fn()} aria_label="Label color" />);
    expect(screen.getByRole("radiogroup", { name: "Label color" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(PALETTE_SWATCHES.length);
    expect(screen.getByText("Pick a color")).toBeInTheDocument();
  });

  test("checks the current color, ignoring case", () => {
    render(<ColorSwatchGrid value={PALETTE.teal.toUpperCase()} onSelect={vi.fn()} />);
    expect(swatch("Teal", PALETTE.teal)).toHaveAttribute("aria-checked", "true");
    expect(swatch("Red", PALETTE.red)).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Teal")).toBeInTheDocument();
  });

  test("names a color outside the palette as Custom", () => {
    render(<ColorSwatchGrid value="#00c875" onSelect={vi.fn()} allow_custom={false} />);
    expect(screen.getByText("Custom")).toBeInTheDocument();
    expect(screen.getByText("00C875")).toBeInTheDocument();
  });

  test("clicking a swatch reports its hex", async () => {
    const onSelect = vi.fn();
    render(<ColorSwatchGrid value={null} onSelect={onSelect} />);
    await userEvent.click(swatch("Plum", PALETTE.plum));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(PALETTE.plum);
  });

  test("has one tab stop and arrow keys move across rows", async () => {
    render(<ColorSwatchGrid value={PALETTE.red} onSelect={vi.fn()} />);
    const tab_stops = screen.getAllByRole("radio").filter((element) => element.tabIndex === 0);
    expect(tab_stops).toEqual([swatch("Red", PALETTE.red)]);

    swatch("Red", PALETTE.red).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(swatch("Crimson", PALETTE.crimson)).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(swatch("Sage", PALETTE.sage)).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(swatch("Charcoal", PALETTE.charcoal)).toHaveFocus();
  });

  test("a disabled grid ignores clicks", async () => {
    const onSelect = vi.fn();
    render(<ColorSwatchGrid value={null} onSelect={onSelect} disabled />);
    await userEvent.click(swatch("Red", PALETTE.red));
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("ColorSwatchGrid custom color", () => {
  beforeEach(() => localStorage.clear());

  const openCustom = async () => userEvent.click(screen.getByRole("button", { name: "Custom color" }));

  test("a typed hex is applied, lowercased, and remembered under Recent", async () => {
    const onSelect = vi.fn();
    const { unmount } = render(<ColorSwatchGrid value={PALETTE.red} onSelect={onSelect} allow_custom />);
    await openCustom();

    const field = screen.getByRole("textbox", { name: "Hex color" });
    await userEvent.clear(field);
    await userEvent.type(field, "FDAB3D{Enter}");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("#fdab3d");
    expect(readRecentCustomColors()).toEqual(["#fdab3d"]);
    unmount();

    render(<ColorSwatchGrid value="#fdab3d" onSelect={vi.fn()} allow_custom />);
    expect(screen.getByText("Recent")).toBeInTheDocument();
    expect(swatch("Custom", "#fdab3d")).toHaveAttribute("aria-checked", "true");
  });

  test("an invalid hex cannot be applied", async () => {
    render(<ColorSwatchGrid value={null} onSelect={vi.fn()} allow_custom />);
    await openCustom();
    const field = screen.getByRole("textbox", { name: "Hex color" });
    await userEvent.clear(field);
    await userEvent.type(field, "12");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  test("Back and Escape return to the palette without picking", async () => {
    const onSelect = vi.fn();
    render(<ColorSwatchGrid value={PALETTE.red} onSelect={onSelect} allow_custom />);
    await openCustom();
    await userEvent.click(screen.getByRole("button", { name: "Back to palette" }));
    expect(screen.getAllByRole("radio")).toHaveLength(PALETTE_SWATCHES.length);

    await openCustom();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Hex color" })).not.toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  });

  test("the arrow keys move the hue slider", async () => {
    render(<ColorSwatchGrid value="#ff0000" onSelect={vi.fn()} allow_custom />);
    await openCustom();
    const hue = screen.getByRole("slider", { name: "Hue" });
    hue.focus();
    await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(hue).toHaveAttribute("aria-valuenow", "10");
    expect(screen.getByRole("textbox", { name: "Hex color" })).toHaveValue("FF2A00");
  });

  test("Custom color is offered by default and can be turned off", () => {
    const { unmount } = render(<ColorSwatchGrid value={null} onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Custom color" })).toBeInTheDocument();
    unmount();
    render(<ColorSwatchGrid value={null} onSelect={vi.fn()} allow_custom={false} />);
    expect(screen.queryByRole("button", { name: "Custom color" })).not.toBeInTheDocument();
  });

  test("a shade of the chosen hue fills the hex field and is applied", async () => {
    const onSelect = vi.fn();
    render(<ColorSwatchGrid value="#ff0000" onSelect={onSelect} />);
    await openCustom();
    const shades = screen.getAllByRole("button", { name: /^Shade / });
    expect(shades).toHaveLength(6);
    await userEvent.click(shades[5]);
    expect(shades[5]).toHaveAttribute("aria-pressed", "true");
    const typed = (screen.getByRole("textbox", { name: "Hex color" }) as HTMLInputElement).value;
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onSelect).toHaveBeenCalledWith(`#${typed.toLowerCase()}`);
  });

  test("a disabled grid disables Custom color too", () => {
    render(<ColorSwatchGrid value={null} onSelect={vi.fn()} disabled />);
    expect(screen.getByRole("button", { name: "Custom color" })).toBeDisabled();
  });

  test("Tab moves from the palette to Custom color, and Back returns focus to it", async () => {
    render(<ColorSwatchGrid value={PALETTE.red} onSelect={vi.fn()} />);
    swatch("Red", PALETTE.red).focus();
    await userEvent.tab();
    const custom_button = screen.getByRole("button", { name: "Custom color" });
    expect(custom_button).toHaveFocus();

    await userEvent.keyboard("{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Back to palette" }));
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Custom color" })).toHaveFocus());
  });
});
