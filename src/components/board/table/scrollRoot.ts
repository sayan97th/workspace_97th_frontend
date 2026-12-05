/**
 * Marks an element a board's tables scroll inside of, other than the page itself (the
 * dashboard's Table widget). Its lazy loaders observe against it, see `findScrollRoot`.
 */
export const BOARD_SCROLL_ROOT_ATTRIBUTE = "data-board-scroll-root";

/**
 * The marked scroll container `node` sits in, or null for the page itself.
 * `IntersectionObserver`'s `rootMargin` only grows its root, so observing inside a scrolling
 * widget needs that widget as the root, or nothing past its edge ever counts as "near".
 */
export const findScrollRoot = (node: Element): Element | null => node.closest(`[${BOARD_SCROLL_ROOT_ATTRIBUTE}]`);
