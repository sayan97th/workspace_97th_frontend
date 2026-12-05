"use client";
import { useEffect, useState, type RefObject } from "react";

/** Narrowest board left beside a docked drawer, below it the drawer floats over the board instead. */
export const MIN_BOARD_WIDTH_BESIDE_DRAWER = 480;

export const DOCKED_DRAWER_ATTRIBUTE = "data-board-drawer-docked";
export const DOCKED_DRAWER_WIDTH_VARIABLE = "--board-drawer-docked-width";

const PAGE_SELECTOR = ".app-shell__main";

/**
 * Whether a drawer of `drawer_width` still leaves a usable board beside it:
 * the room between the page's left edge (after the workspace sidebar) and the
 * drawer must fit {@link MIN_BOARD_WIDTH_BESIDE_DRAWER}.
 */
export function fitsBesidePage(viewport_width: number, page_left: number, drawer_width: number): boolean {
  if (drawer_width <= 0) return false;
  return viewport_width - page_left - drawer_width >= MIN_BOARD_WIDTH_BESIDE_DRAWER;
}

/**
 * Makes a docked drawer take its own column, like monday.com's item panel:
 * the app page (`.app-shell__main`) ends where the drawer starts, so the
 * board keeps all of its rows, columns and both scrollbars in view and can be
 * scrolled while the drawer stays open. Publishes the drawer width as a CSS
 * variable plus a flag on `<html>`, the margin itself lives in `board-drawer.css`.
 *
 * On screens too narrow for a usable board beside it (phones, small laptops
 * with the sidebar open) nothing is reserved and the drawer floats over the
 * board as before. Returns whether the space is reserved right now.
 */
export function useDockedDrawerSpace(panel_ref: RefObject<HTMLElement | null>, is_active: boolean): boolean {
  const [is_reserved, setIsReserved] = useState(false);

  useEffect(() => {
    const panel_el = panel_ref.current;
    const page_el = document.querySelector<HTMLElement>(PAGE_SELECTOR);
    if (!is_active || !panel_el || !page_el) return;

    const root_el = document.documentElement;

    const measure = () => {
      const drawer_width = panel_el.offsetWidth;
      const page_left = page_el.getBoundingClientRect().left;
      const should_reserve = fitsBesidePage(window.innerWidth, page_left, drawer_width);
      if (should_reserve) {
        root_el.style.setProperty(DOCKED_DRAWER_WIDTH_VARIABLE, `${drawer_width}px`);
        root_el.setAttribute(DOCKED_DRAWER_ATTRIBUTE, "");
      } else {
        root_el.removeAttribute(DOCKED_DRAWER_ATTRIBUTE);
        root_el.style.removeProperty(DOCKED_DRAWER_WIDTH_VARIABLE);
      }
      setIsReserved(should_reserve);
    };

    measure();
    // The drawer width follows the viewport, the page moves when the workspace sidebar opens or collapses.
    const resize_observer = new ResizeObserver(measure);
    resize_observer.observe(panel_el);
    resize_observer.observe(page_el);
    window.addEventListener("resize", measure);

    return () => {
      resize_observer.disconnect();
      window.removeEventListener("resize", measure);
      root_el.removeAttribute(DOCKED_DRAWER_ATTRIBUTE);
      root_el.style.removeProperty(DOCKED_DRAWER_WIDTH_VARIABLE);
      setIsReserved(false);
    };
  }, [panel_ref, is_active]);

  return is_active && is_reserved;
}
