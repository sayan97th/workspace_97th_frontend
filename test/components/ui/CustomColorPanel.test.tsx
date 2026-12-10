import { afterEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CustomColorPanel from "@/components/ui/color-swatch-grid/CustomColorPanel";

const hexField = () => screen.getByRole("textbox", { name: "Hex color" }) as HTMLInputElement;
const applyButton = () => screen.getByRole("button", { name: "Apply" });
const shades = () => screen.getAllByRole("button", { name: /^Shade / });

const renderPanel = (initial_hex: string | null = "#ff0000") => {
  const onApply = vi.fn();
  const onBack = vi.fn();
  render(<CustomColorPanel initial_hex={initial_hex} onApply={onApply} onBack={onBack} />);
  return { onApply, onBack };
};

describe("CustomColorPanel", () => {
  afterEach(() => {
    delete (window as Window & { EyeDropper?: unknown }).EyeDropper;
  });

  test("starts from the current color, with the hex field focused and selected", () => {
    renderPanel("#7F2B81");
    expect(hexField()).toHaveValue("7F2B81");
    expect(hexField()).toHaveFocus();
  });

  test("starts from Tonk blue when the record has no color yet", () => {
    renderPanel(null);
    expect(hexField()).toHaveValue("2783C5");
  });

  test("Apply sends the color lowercased with its hash", async () => {
    const { onApply } = renderPanel("#7F2B81");
    await userEvent.click(applyButton());
    expect(onApply).toHaveBeenCalledExactlyOnceWith("#7f2b81");
  });

  test("a short hex is expanded and Enter applies it", async () => {
    const { onApply } = renderPanel();
    await userEvent.clear(hexField());
    await userEvent.type(hexField(), "fa3{Enter}");
    expect(onApply).toHaveBeenCalledExactlyOnceWith("#ffaa33");
  });

  test("characters that are not hex digits are dropped while typing", async () => {
    renderPanel();
    await userEvent.clear(hexField());
    await userEvent.type(hexField(), "#zz12-ab-cd");
    expect(hexField()).toHaveValue("12ABCD");
  });

  test("a pasted hex with its hash moves the picker", async () => {
    const { onApply } = renderPanel();
    fireEvent.paste(hexField(), { clipboardData: { getData: () => "#3D5AFE" } });
    expect(hexField()).toHaveValue("3D5AFE");
    await userEvent.click(applyButton());
    expect(onApply).toHaveBeenCalledWith("#3d5afe");
  });

  test("an incomplete hex disables Apply, marks the field and ignores Enter", async () => {
    const { onApply } = renderPanel();
    await userEvent.clear(hexField());
    await userEvent.type(hexField(), "12345{Enter}");
    expect(applyButton()).toBeDisabled();
    expect(hexField().closest("label")).toHaveAttribute("data-invalid", "true");
    expect(onApply).not.toHaveBeenCalled();
  });

  test("offers 6 shades of the hue, light to dark, that stay put when one is picked", async () => {
    const { onApply } = renderPanel("#ff0000");
    const before = shades().map((shade) => shade.getAttribute("title"));
    expect(before).toHaveLength(6);

    await userEvent.click(shades()[2]);
    expect(shades().map((shade) => shade.getAttribute("title"))).toEqual(before);
    expect(shades()[2]).toHaveAttribute("aria-pressed", "true");
    expect(shades().filter((shade) => shade.getAttribute("aria-pressed") === "true")).toHaveLength(1);
    expect(hexField()).toHaveValue(before[2]);

    await userEvent.click(applyButton());
    expect(onApply).toHaveBeenCalledWith(`#${before[2]!.toLowerCase()}`);
  });

  test("the shades follow the hue slider", async () => {
    renderPanel("#ff0000");
    const red_shades = shades().map((shade) => shade.getAttribute("title"));
    const hue = screen.getByRole("slider", { name: "Hue" });
    hue.focus();
    await userEvent.keyboard("{Shift>}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{/Shift}");
    expect(hue).toHaveAttribute("aria-valuenow", "60");
    expect(shades().map((shade) => shade.getAttribute("title"))).not.toEqual(red_shades);
  });

  test("the arrow keys move the saturation and brightness area", async () => {
    renderPanel("#ff0000");
    const area = screen.getByRole("slider", { name: "Saturation and brightness" });
    area.focus();
    await userEvent.keyboard("{Shift>}{ArrowLeft}{/Shift}{ArrowDown}");
    expect(area).toHaveAttribute("aria-valuenow", "90");
    expect(area).toHaveAttribute("aria-valuetext", "Saturation 90%, brightness 99%");
    expect(hexField()).toHaveValue("FC1919");
  });

  test("the preview shows the current color as a dot only once the color changes", async () => {
    const { container } = render(<CustomColorPanel initial_hex="#ff0000" onApply={vi.fn()} onBack={vi.fn()} />);
    expect(container.querySelector(".color-custom-panel__preview-before")).toBeNull();

    await userEvent.click(shades()[0]);
    const dot = container.querySelector(".color-custom-panel__preview-before") as HTMLElement;
    expect(dot).not.toBeNull();
    expect(dot.style.background).toBe("rgb(255, 0, 0)");
  });

  test("the preview label uses readable ink on light and dark colors", async () => {
    const { container } = render(<CustomColorPanel initial_hex="#ffffff" onApply={vi.fn()} onBack={vi.fn()} />);
    const preview = container.querySelector(".color-custom-panel__preview") as HTMLElement;
    expect(preview.style.getPropertyValue("--color-custom-preview-ink")).toBe("#1f2a2d");

    await userEvent.clear(hexField());
    await userEvent.type(hexField(), "000000");
    expect(preview.style.getPropertyValue("--color-custom-preview-ink")).toBe("#ffffff");
  });

  test("Back and Escape both return without applying", async () => {
    const { onApply, onBack } = renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Back to palette" }));
    await userEvent.keyboard("{Escape}");
    expect(onBack).toHaveBeenCalledTimes(2);
    expect(onApply).not.toHaveBeenCalled();
  });

  test("the eyedropper is hidden where the browser has none", () => {
    renderPanel();
    expect(screen.queryByRole("button", { name: "Pick a color from the screen" })).not.toBeInTheDocument();
  });

  test("the eyedropper fills the field with the sampled color", async () => {
    (window as Window & { EyeDropper?: unknown }).EyeDropper = class {
      open = () => Promise.resolve({ sRGBHex: "#14B8A6" });
    };
    const { onApply } = renderPanel();
    await userEvent.click(screen.getByRole("button", { name: "Pick a color from the screen" }));
    await waitFor(() => expect(hexField()).toHaveValue("14B8A6"));
    await userEvent.click(applyButton());
    expect(onApply).toHaveBeenCalledWith("#14b8a6");
  });

  test("closing the eyedropper with Escape changes nothing", async () => {
    (window as Window & { EyeDropper?: unknown }).EyeDropper = class {
      open = () => Promise.reject(new DOMException("canceled", "AbortError"));
    };
    renderPanel("#7f2b81");
    await userEvent.click(screen.getByRole("button", { name: "Pick a color from the screen" }));
    expect(hexField()).toHaveValue("7F2B81");
  });
});
