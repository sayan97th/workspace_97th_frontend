/**
 * Marks an element a board's tables scroll inside of (the dashboard's Table widget). Its lazy
 * loaders observe against it, see `findScrollRoot`.
 */
export const BOARD_SCROLL_ROOT_ATTRIBUTE = "data-board-scroll-root";

const SCROLLING_OVERFLOW = new Set(["auto", "scroll", "overlay"]);

/**
 * The element `node` scrolls inside of: a marked scroll root, else the nearest ancestor that
 * scrolls vertically (the board's `board-shell__scroll`, the dashboard canvas), else null for
 * the page itself.
 * `IntersectionObserver`'s `rootMargin` only grows its root, and a scrolling ancestor clips
 * whatever lies past its edge, so observing against the page while the table scrolls inside
 * an inner box means nothing past that box's edge ever counts as "near".
 */
export const findScrollRoot = (node: Element): Element | null => {
  const marked = node.closest(`[${BOARD_SCROLL_ROOT_ATTRIBUTE}]`);
  if (marked) return marked;
  if (typeof window === "undefined") return null;
  for (let parent = node.parentElement; parent && parent !== document.body && parent !== document.documentElement; parent = parent.parentElement) {
    if (SCROLLING_OVERFLOW.has(window.getComputedStyle(parent).overflowY)) return parent;
  }
  return null;
};
