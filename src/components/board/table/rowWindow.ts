import { findScrollRoot } from "./scrollRoot";

/**
 * How far above and below the visible area a block of rows (or a whole table body) stays
 * mounted. Wide enough that normal scrolling, keyboard moves and drag auto scroll always land
 * on real rows, and a block is back long before it reaches the screen.
 */
export const ROW_WINDOW_MARGIN_PX = 2000;

/**
 * Windowing is vertical only. A huge side margin keeps a block "near" while the table is
 * scrolled sideways, past the right edge of the block's own box (rows are wider than it).
 */
const ROOT_MARGIN = `${ROW_WINDOW_MARGIN_PX}px 100000px`;

type NearCheck = boolean | null;

/**
 * Whether `node` is within the window margin of its scroll root, from live geometry.
 * Null when the node has no layout box yet (not painted, or a test DOM), so no call is made.
 */
export function isNearScrollView(node: Element, root: Element | null, margin_px = ROW_WINDOW_MARGIN_PX): NearCheck {
  const rect = node.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  const view_top = root ? root.getBoundingClientRect().top : 0;
  const view_bottom = root ? root.getBoundingClientRect().bottom : window.innerHeight;
  return rect.bottom >= view_top - margin_px && rect.top <= view_bottom + margin_px;
}

/**
 * Hidden blocks waiting to come back. `IntersectionObserver` alone was not enough: the browser
 * can skip a notification while the viewer scrolls slowly, and a block missing it stayed an
 * empty spacer on screen. One shared scroll listener re-checks only these blocks, once a frame.
 */
type HiddenEntry = { node: Element; root: Element | null; onNear: () => void };
const hidden_entries = new Set<HiddenEntry>();
let frame_id: number | null = null;
let is_frame_pending = false;

function checkHiddenEntries() {
  is_frame_pending = false;
  frame_id = null;
  // Reads every rect first, then reveals, so the checks share one layout pass.
  const near_entries = [...hidden_entries].filter((entry) => isNearScrollView(entry.node, entry.root) === true);
  for (const entry of near_entries) {
    hidden_entries.delete(entry);
    entry.onNear();
  }
  if (hidden_entries.size === 0) stopListening();
}

function scheduleCheck() {
  if (is_frame_pending) return;
  is_frame_pending = true;
  const id = requestAnimationFrame(checkHiddenEntries);
  if (is_frame_pending) frame_id = id;
}

function startListening() {
  // Capture catches scrolls of every container (scroll events do not bubble).
  document.addEventListener("scroll", scheduleCheck, { capture: true, passive: true });
  window.addEventListener("resize", scheduleCheck, { passive: true });
}

function stopListening() {
  document.removeEventListener("scroll", scheduleCheck, { capture: true });
  window.removeEventListener("resize", scheduleCheck);
  if (frame_id !== null) cancelAnimationFrame(frame_id);
  frame_id = null;
  is_frame_pending = false;
}

/** Calls `onNear` once the hidden `node` scrolls near view. Returns a cleanup. */
export function watchHiddenBlock(node: Element, onNear: () => void): () => void {
  const entry: HiddenEntry = { node, root: findScrollRoot(node), onNear };
  if (hidden_entries.size === 0) startListening();
  hidden_entries.add(entry);
  return () => {
    hidden_entries.delete(entry);
    if (hidden_entries.size === 0) stopListening();
  };
}

/**
 * Reports when `node` comes near the visible area of its scroll root (`onNear`) or moves far
 * from it (`onFar`, with the node's current height). Returns a cleanup.
 *
 * The root is the board's own scroll box, never the page: the board scrolls inside an inner
 * element, and against the page the margin was clipped away by that element, so blocks were
 * set aside the moment they left the screen and only came back once already on it.
 */
export function observeRowWindow(node: Element, onNear: () => void, onFar: (height: number) => void): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const root = findScrollRoot(node);
  const observer = new IntersectionObserver(
    (entries) => {
      // Several entries for one node can arrive together: the newest one is the current state.
      const entry = entries[entries.length - 1];
      if (entry.isIntersecting) {
        onNear();
        return;
      }
      // A late "far" report for a block the viewer has already scrolled back to is ignored.
      if (isNearScrollView(node, root) === true) return;
      const height = Math.round(entry.boundingClientRect.height);
      if (height > 0) onFar(height);
    },
    { root, rootMargin: ROOT_MARGIN }
  );
  observer.observe(node);
  return () => observer.disconnect();
}
