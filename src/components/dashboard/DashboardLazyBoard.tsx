"use client";
import React, { useEffect, useRef, useState } from "react";
import { findScrollRoot } from "@/components/board/table/scrollRoot";
import DashboardBoardSkeleton from "./DashboardBoardSkeleton";
import type { BoardMountQueue } from "./boardMountQueue";

/** How far ahead of the visible area a board starts loading, so it is usually ready on arrival. */
const PRELOAD_MARGIN = "600px 0px";

interface DashboardLazyBoardProps {
  board_id: number;
  /** The board's header strip (name, location, fold toggle), shown while it waits too. */
  header: React.ReactNode;
  /** The board must load even out of sight, e.g. while a filter needs every board's match count. */
  is_forced?: boolean;
  /** Spreads forced boards over time, a few at once. Without it a forced board mounts right away. */
  mount_queue?: BoardMountQueue;
  /** The board itself, mounted once it comes near the visible area (or its queue turn comes) and kept from then on. */
  children: React.ReactNode;
}

/**
 * One connected board in the Table widget, mounted only once it scrolls near the visible area.
 * A dashboard can stack up to 50 boards holding tens of thousands of rows: the boards out of
 * sight make no request and render nothing until the viewer gets close to them. A board that
 * must load anyway (`is_forced`) waits for its turn in `mount_queue`, and still jumps the line
 * as soon as the viewer scrolls to it.
 */
const DashboardLazyBoard: React.FC<DashboardLazyBoardProps> = ({ board_id, header, is_forced = false, mount_queue, children }) => {
  const placeholder_ref = useRef<HTMLElement>(null);
  const [is_near, setIsNear] = useState(false);
  const [is_granted, setIsGranted] = useState(false);
  const is_mounted = is_near || is_granted || (is_forced && !mount_queue);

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

  // Waits for a slot while forced and not mounted yet; leaving the queue never frees a slot it holds.
  useEffect(() => {
    if (!is_forced || is_mounted || !mount_queue) return;
    return mount_queue.request(board_id, () => setIsGranted(true));
  }, [is_forced, is_mounted, mount_queue, board_id]);

  // A board taken off the page frees its slot, if it held one.
  useEffect(() => () => mount_queue?.release(board_id), [mount_queue, board_id]);

  if (is_mounted) return <>{children}</>;

  return (
    <section ref={placeholder_ref} className="dashboard-board" aria-busy="true">
      {header}
      <DashboardBoardSkeleton />
    </section>
  );
};

export default DashboardLazyBoard;
