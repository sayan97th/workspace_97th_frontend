import { act, fireEvent, render } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import CountBubble from "@/components/common/CountBubble";

// The red inbox bubble: what it shows, when it is gone, and which animation each change plays.

/** jsdom has no `AnimationEvent`, so React listens for the prefixed name there. */
const endAnimation = (element: Element, init: Record<string, unknown> = {}) =>
  act(() => {
    const event = new Event(typeof AnimationEvent === "undefined" ? "webkitAnimationEnd" : "animationend", { bubbles: true });
    Object.assign(event, init);
    fireEvent(element, event);
  });

const bubble = (container: HTMLElement) => container.querySelector(".count-bubble");

describe("CountBubble", () => {
  test("renders nothing for an empty inbox", () => {
    const { container } = render(<CountBubble count={0} />);
    expect(container.firstChild).toBeNull();
  });

  test("shows the count right away when the page loads with unread updates, without a pop in", () => {
    const { container } = render(<CountBubble count={4} />);

    expect(bubble(container)?.textContent).toBe("4");
    expect(bubble(container)?.className).toContain("count-bubble--idle");
  });

  test("caps at 99+ by default and at a custom max when given", () => {
    const { container, rerender } = render(<CountBubble count={100} />);
    expect(container.textContent).toBe("99+");

    rerender(<CountBubble count={99} />);
    expect(container.textContent).toBe("99");

    rerender(<CountBubble count={12} max={9} />);
    expect(container.textContent).toBe("9+");
  });

  test("two digits get the wide pill", () => {
    const { container, rerender } = render(<CountBubble count={9} />);
    expect(bubble(container)?.className).not.toContain("count-bubble--wide");

    rerender(<CountBubble count={10} />);
    expect(bubble(container)?.className).toContain("count-bubble--wide");
  });

  test("keeps the host's position class", () => {
    const { container } = render(<CountBubble count={2} className="count-bubble--top-bar" />);
    expect(bubble(container)?.className).toContain("count-bubble--top-bar");
  });

  test("is decorative, the host button carries the count for screen readers", () => {
    const { container } = render(<CountBubble count={2} />);
    expect(bubble(container)?.getAttribute("aria-hidden")).toBe("true");
  });

  test("goes back to idle once an animation ends", () => {
    const { container, rerender } = render(<CountBubble count={1} />);
    rerender(<CountBubble count={2} />);
    expect(bubble(container)?.className).toContain("count-bubble--up");

    endAnimation(bubble(container)!);

    expect(bubble(container)?.className).toContain("count-bubble--idle");
  });

  test("the pulse ring ending first does not cut the bump short", () => {
    const { container, rerender } = render(<CountBubble count={1} />);
    rerender(<CountBubble count={2} />);

    endAnimation(bubble(container)!, { pseudoElement: "::after" });

    expect(bubble(container)?.className).toContain("count-bubble--up");
  });

  test("an update arriving while the bubble leaves pops it back in with the new count", () => {
    const { container, rerender } = render(<CountBubble count={3} />);
    rerender(<CountBubble count={0} />);
    expect(bubble(container)?.className).toContain("count-bubble--leave");

    rerender(<CountBubble count={1} />);

    expect(bubble(container)?.className).toContain("count-bubble--enter");
    expect(bubble(container)?.textContent).toBe("1");
  });

  test("the same change twice restarts its animation", () => {
    const { container, rerender } = render(<CountBubble count={1} />);
    rerender(<CountBubble count={2} />);
    const first = bubble(container);

    rerender(<CountBubble count={3} />);

    expect(bubble(container)).not.toBe(first);
    expect(bubble(container)?.className).toContain("count-bubble--up");
  });
});
