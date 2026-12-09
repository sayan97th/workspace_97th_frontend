"use client";
import { useLayoutEffect, useState } from "react";

/**
 * Live width and height of an element, for widgets that draw to their exact size (charts).
 *
 * With `settle_delay_ms`, the first size arrives at once and later ones only once the element
 * stopped changing for that long: a chart that redraws from scratch at each new size skips the
 * dozens of sizes a resize drag passes through.
 */
const useElementSize = <T extends HTMLElement>(settle_delay_ms = 0) => {
  const [element, setElement] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    if (!element) return;
    let timeout: number | null = null;
    let has_size = false;

    const apply = (width: number, height: number) =>
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));

    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      const height = Math.round(entry.contentRect.height);
      if (settle_delay_ms <= 0 || !has_size) {
        has_size = width > 0 && height > 0;
        apply(width, height);
        return;
      }
      if (timeout !== null) window.clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        timeout = null;
        apply(width, height);
      }, settle_delay_ms);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (timeout !== null) window.clearTimeout(timeout);
    };
  }, [element, settle_delay_ms]);

  return { attach: setElement, ...size };
};

export default useElementSize;
