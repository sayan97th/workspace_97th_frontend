"use client";
import React, { useEffect, useRef, useState } from "react";
import { findScrollRoot } from "@/components/board/table/scrollRoot";

/** How far ahead of the visible area a board starts loading, so it is usually ready on arrival. */
const PRELOAD_MARGIN = "600px 0px";

interface DashboardLazyBoardProps {
  /** The board's header strip (name, location, fold toggle), shown while it waits too. */
  header: React.ReactNode;
  /** Mounts the board right away, e.g. while a filter needs every board's match count. */
  is_forced?: boolean;
  /** The board itself, mounted once it comes near the visible area and kept from then on. */
  children: React.ReactNode;
}

/**
 * One connected board in the Table widget, mounted only once it scrolls near the visible area.
 * A dashboard can stack up to 50 boards holding tens of thousands of rows: the boards out of
 * sight make no request and render nothing until the viewer gets close to them.
 */
const DashboardLazyBoard: React.FC<DashboardLazyBoardProps> = ({ header, is_forced = false, children }) => {
  const placeholder_ref = useRef<HTMLElement>(null);
  const [is_near, setIsNear] = useState(false);
  const is_mounted = is_near || is_forced;

  useEffect(() => {
    if (is_mounted) return;
    const node = placeholder_ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setIsNear(true);
        observer.disconnect();
      },
      { root: findScrollRoot(node), rootMargin: PRELOAD_MARGIN }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [is_mounted]);

  if (is_mounted) return <>{children}</>;

  return (
    <section ref={placeholder_ref} className="dashboard-board">
      {header}
      <div className="dashboard-board__loading" aria-label="Loading board" />
    </section>
  );
};

export default DashboardLazyBoard;
