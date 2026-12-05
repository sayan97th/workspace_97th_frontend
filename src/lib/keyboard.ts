/** Whether a key press comes from somewhere the person is typing (inputs, editors), where global shortcuts must stay out of the way. */
export const isTypingTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
};

/** Whether the person has text highlighted on the page, so Cmd/Ctrl+C must copy that text and nothing else. */
export const hasTextSelection = (): boolean => {
  if (typeof window === "undefined") return false;
  const selection = window.getSelection();
  return !!selection && !selection.isCollapsed && selection.toString().trim() !== "";
};

const MODAL_LAYER_SELECTOR = '[aria-modal="true"]';
const FLOATING_LAYER_SELECTOR = '[role="dialog"], [aria-modal="true"], [role="menu"], [role="listbox"]';

/** A layer that is mounted but closed (kept in the DOM under `aria-hidden`) covers nothing. */
const isShownLayer = (layer: Element): boolean => !layer.closest('[aria-hidden="true"]');

/**
 * Whether an open modal layer (item drawer, Update Feed, any dialog) covers `anchor`, so shortcuts that act
 * on `anchor` must stay out of the way. A layer that holds `anchor` itself (a board opened inside an
 * overlay dialog) does not count. With no anchor, any open modal layer counts.
 */
export const isCoveredByModalLayer = (anchor: Element | null): boolean => {
  if (typeof document === "undefined") return false;
  return Array.from(document.querySelectorAll(MODAL_LAYER_SELECTOR)).some((layer) => isShownLayer(layer) && !(anchor && layer.contains(anchor)));
};

/**
 * Whether a key press comes from the root of a docked side panel (the item drawer beside the board, which
 * takes focus when it opens) rather than from a control inside it. The board next to a docked panel stays
 * usable, so its arrow keys still apply from there. Every other shortcut keeps treating the panel as a dialog.
 */
export const isDockedPanelRoot = (target: EventTarget | null): boolean =>
  target instanceof Element && target.matches('[role="dialog"][data-docked]');

/** Whether a key press comes from inside a dialog, menu or other floating layer that does not hold `anchor`. */
export const isInsideFloatingLayer = (target: EventTarget | null, anchor: Element | null = null): boolean => {
  if (!(target instanceof Element)) return false;
  const layer = target.closest(FLOATING_LAYER_SELECTOR);
  return !!layer && !(anchor && layer.contains(anchor));
};

/** Whether the platform uses Cmd (macOS) rather than Ctrl as its primary shortcut modifier, for shortcut labels. */
export const isApplePlatform = (): boolean =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.userAgent);

type SubmitShortcutEvent = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey"> & {
  isComposing?: boolean;
  nativeEvent?: { isComposing?: boolean };
};

/**
 * Whether a key press is the "send" chord shared by every update, reply and
 * comment box: Command + Enter on macOS, Control + Enter elsewhere (either one
 * is accepted on both, so a Mac user on an external PC keyboard is covered).
 * Plain Enter never sends, it adds a new line, so a draft can't be posted by
 * accident. Ignored while an input method (IME) is still composing a character.
 */
export const isSubmitShortcut = (event: SubmitShortcutEvent): boolean => {
  if (event.key !== "Enter") return false;
  if (event.isComposing || event.nativeEvent?.isComposing) return false;
  return (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey;
};
