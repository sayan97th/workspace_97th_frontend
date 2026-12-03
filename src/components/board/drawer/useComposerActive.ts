import { useEffect, useState, type RefObject } from "react";

/**
 * Portaled layers a composer opens (emoji palette, text type menu, link
 * dialog, slash and mention pickers, schedule menu). Pressing inside one of
 * them is still working in the box, so it must not collapse it.
 */
const COMPOSER_LAYER_SELECTOR = '[data-floating-layer], [aria-modal="true"], [role="menu"], [role="dialog"], [role="listbox"]';

const isInsideComposer = (root: HTMLElement | null, target: EventTarget | null): boolean => {
  if (!(target instanceof Node)) return false;
  if (root?.contains(target)) return true;
  return target instanceof Element && target.closest(COMPOSER_LAYER_SELECTOR) !== null;
};

/**
 * True while the user is working in the composer under `root_ref`: set as
 * soon as focus lands anywhere inside it, cleared once a press or keyboard
 * focus moves somewhere else on the page. Drives the composer's quiet idle
 * look, where the formatting toolbar only shows while typing.
 */
export function useComposerActive(root_ref: RefObject<HTMLElement | null>): [boolean, (next: boolean) => void] {
  const [is_active, setIsActive] = useState(false);

  useEffect(() => {
    const root = root_ref.current;
    if (!root) return;

    // A press counts too: Safari never focuses a clicked button.
    const handleEnter = () => setIsActive(true);
    root.addEventListener("focusin", handleEnter);
    root.addEventListener("pointerdown", handleEnter);
    return () => {
      root.removeEventListener("focusin", handleEnter);
      root.removeEventListener("pointerdown", handleEnter);
    };
  }, [root_ref]);

  useEffect(() => {
    if (!is_active) return;

    const handleOutside = (event: Event) => {
      if (!isInsideComposer(root_ref.current, event.target)) setIsActive(false);
    };
    document.addEventListener("pointerdown", handleOutside, true);
    document.addEventListener("focusin", handleOutside, true);
    return () => {
      document.removeEventListener("pointerdown", handleOutside, true);
      document.removeEventListener("focusin", handleOutside, true);
    };
  }, [is_active, root_ref]);

  return [is_active, setIsActive];
}
