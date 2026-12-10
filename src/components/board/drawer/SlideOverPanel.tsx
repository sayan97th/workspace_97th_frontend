"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDockedDrawerSpace } from "./useDockedDrawerSpace";
import "./board-drawer.css";

/**
 * Marks an element a drawer opened inside it renders into instead of `<body>`, e.g. a full
 * screen overlay that sits above the page: the drawer then stays above that overlay too.
 */
export const DRAWER_PORTAL_HOST_ATTRIBUTE = "data-drawer-portal-host";

/** Where a drawer rendered at `anchor` goes: the closest portal host, else `<body>`. */
export function findDrawerPortalHost(anchor: Element): HTMLElement {
  return anchor.closest<HTMLElement>(`[${DRAWER_PORTAL_HOST_ATTRIBUTE}]`) ?? document.body;
}

export type SlideOverPanelProps = {
  is_open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Extra classes for the panel, usually just its width. Surface, border, shadow and type come from `board-drawer.css`. */
  panel_class_name?: string;
  /** Extra classes for the backdrop. Defaults to the shared board drawer scrim. */
  overlay_class_name?: string;
  /** Accessible name of the drawer dialog. */
  aria_label?: string;
  /** Turns the edge drawer into a large centered dialog (wider screens only, phones stay full screen). */
  is_expanded?: boolean;
  /**
   * With the default `true` a dimmed backdrop covers the page and a click on it
   * closes the drawer. `false` docks the drawer next to the page instead, like
   * monday.com's item panel: no backdrop, the board behind stays usable (pick
   * another item, edit cells) and the drawer only closes from its own controls or Escape.
   * On wide screens the page also ends where the drawer starts, so the whole
   * board stays scrollable beside it (see {@link useDockedDrawerSpace}).
   */
  is_modal?: boolean;
  /**
   * With the default `true` a docked drawer on a wide screen narrows the page so it sits
   * beside it. `false` lets it float over the page instead, e.g. on a dashboard, where
   * narrowing the canvas would lay every widget out again.
   */
  can_reserve_page_space?: boolean;
};

const TRANSITION_DURATION_MS = 260;

/**
 * Right edge slide over shell shared by every board drawer (`BoardItemDrawer`,
 * `BoardDiscussionDrawer`, `BoardActivityLogDrawer`, `UserDetailsDrawer`):
 * fades the backdrop in and out, slides the panel in and out from the right,
 * and closes on Escape.
 *
 * Stays mounted for one extra `TRANSITION_DURATION_MS` after `is_open` flips
 * to `false` so the close has something to animate. Callers should pair
 * this with {@link useLatchWhileOpen} so the panel keeps showing its last
 * row's content while it slides away, instead of going blank mid animation.
 *
 * The panel renders through a portal (`<body>`, or the closest
 * {@link DRAWER_PORTAL_HOST_ATTRIBUTE}), so wherever its owner sits it always
 * covers the window's right edge: inside a dashboard widget, a transformed or
 * clipped ancestor would otherwise trap the fixed panel inside that widget.
 */
function SlideOverPanel({
  is_open,
  onClose,
  children,
  panel_class_name = "",
  overlay_class_name = "",
  aria_label,
  is_expanded = false,
  is_modal = true,
  can_reserve_page_space = true,
}: SlideOverPanelProps) {
  const [is_mounted, setIsMounted] = useState(is_open);
  const [is_visible, setIsVisible] = useState(false);
  const [portal_host, setPortalHost] = useState<HTMLElement | null>(null);
  const panel_ref = useRef<HTMLDivElement>(null);
  const has_docked_space = useDockedDrawerSpace(
    panel_ref,
    is_open && is_mounted && portal_host !== null && !is_modal && can_reserve_page_space
  );

  // A hidden marker stays where the drawer is declared, so the portal host is found from there.
  const attachAnchor = useCallback((anchor: HTMLSpanElement | null) => {
    if (anchor) setPortalHost(findDrawerPortalHost(anchor));
  }, []);

  useEffect(() => {
    if (is_open) {
      setIsMounted(true);
      // A single `requestAnimationFrame` isn't reliable here: React can batch
      // the `is_visible` flip into the same frame as the `is_mounted` one, so
      // the browser never paints the off screen state and has nothing to
      // transition from. A double rAF lets the off screen frame paint first.
      let inner_raf_id = 0;
      const outer_raf_id = requestAnimationFrame(() => {
        inner_raf_id = requestAnimationFrame(() => setIsVisible(true));
      });
      return () => {
        cancelAnimationFrame(outer_raf_id);
        cancelAnimationFrame(inner_raf_id);
      };
    }
    setIsVisible(false);
    const timeout_id = setTimeout(() => setIsMounted(false), TRANSITION_DURATION_MS);
    return () => clearTimeout(timeout_id);
  }, [is_open]);

  // Focus the panel once it is in, so Escape and Tab start inside it.
  useEffect(() => {
    if (is_visible) panel_ref.current?.focus({ preventScroll: true });
  }, [is_visible]);

  // Escape closes the drawer, unless something inside it already handled the
  // key (an inline editor cancelling) or focus sits in another dialog on top of
  // it. Popovers stop the key at `document`, so this window listener never sees theirs.
  useEffect(() => {
    if (!is_open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const panel_el = panel_ref.current;
      const active_element = document.activeElement;
      const is_inside_panel = !active_element || active_element === document.body || panel_el?.contains(active_element);
      if (!is_inside_panel) return;
      // First Escape leaves a focused field, the next one closes the drawer.
      if (
        active_element instanceof HTMLElement &&
        active_element !== panel_el &&
        active_element.matches("input, textarea, select, [contenteditable='true']")
      ) {
        active_element.blur();
        panel_el?.focus({ preventScroll: true });
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [is_open, onClose]);

  if (!is_mounted) return null;

  const panel = (
    <>
      {is_modal && <div onClick={onClose} data-visible={is_visible || undefined} className={`board-drawer-backdrop ${overlay_class_name}`} />}
      <div
        ref={panel_ref}
        role="dialog"
        aria-modal={is_modal}
        aria-label={aria_label}
        tabIndex={-1}
        data-visible={is_visible || undefined}
        data-expanded={is_expanded || undefined}
        data-docked={!is_modal || undefined}
        data-docked-space={has_docked_space || undefined}
        className={`board-drawer ${panel_class_name}`}
      >
        {children}
      </div>
    </>
  );

  return (
    <>
      <span ref={attachAnchor} hidden aria-hidden="true" />
      {portal_host && createPortal(panel, portal_host)}
    </>
  );
}

export default SlideOverPanel;
