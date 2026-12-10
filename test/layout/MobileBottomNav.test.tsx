import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

// The phone tab bar shows the same live inbox bubble as the top bar.

vi.mock("next/navigation", () => ({ usePathname: () => "/workspace-home" }));
vi.mock("@/context/SidebarContext", () => ({
  useSidebar: () => ({ isMobileOpen: false, toggleMobileSidebar: () => {}, closeMobileSidebar: () => {} }),
}));

import MobileBottomNav from "@/layout/MobileBottomNav";

const renderNav = (unread_updates: number) => {
  const props = {
    unread_notifications: 0,
    is_notifications_open: false,
    is_feed_open: false,
    onOpenNotifications: () => {},
    onOpenFeed: vi.fn(),
  };
  const view = render(<MobileBottomNav {...props} unread_updates={unread_updates} />);
  return { ...view, props, setUnread: (count: number) => view.rerender(<MobileBottomNav {...props} unread_updates={count} />) };
};

const updatesTab = () => screen.getByRole("button", { name: /^Updates/ });

describe("MobileBottomNav updates bubble", () => {
  test("shows the unread count on the Updates tab and names it for screen readers", () => {
    renderNav(4);

    expect(updatesTab()).toHaveAccessibleName("Updates, 4 unread");
    expect(updatesTab().querySelector(".count-bubble")?.textContent).toBe("4");
  });

  test("clearing the inbox removes the bubble without a refresh", () => {
    const { setUnread } = renderNav(2);

    setUnread(0);
    expect(updatesTab()).toHaveAccessibleName("Updates");
    const leaving = updatesTab().querySelector(".count-bubble");
    expect(leaving?.className).toContain("count-bubble--leave");

    act(() => {
      fireEvent(leaving!, new Event(typeof AnimationEvent === "undefined" ? "webkitAnimationEnd" : "animationend", { bubbles: true }));
    });
    expect(updatesTab().querySelector(".count-bubble")).toBeNull();
  });

  test("no bubble when there is nothing to read", () => {
    renderNav(0);
    expect(updatesTab().querySelector(".count-bubble")).toBeNull();
  });

  test("the tab still opens the inbox", () => {
    const { props } = renderNav(3);
    fireEvent.click(updatesTab());
    expect(props.onOpenFeed).toHaveBeenCalledTimes(1);
  });
});
