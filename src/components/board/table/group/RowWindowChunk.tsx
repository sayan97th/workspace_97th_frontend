"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { observeRowWindow, watchHiddenBlock } from "../rowWindow";

interface RowWindowChunkProps {
  /** Rows in this block, used to tell whether a remembered height still fits it. */
  row_count: number;
  /** One plain row's height, for a block whose content changed while it was set aside. */
  row_height_px: number;
  /** Keeps the rows mounted even far away: one of them is being edited, dragged, searched or has a menu open. */
  is_pinned: boolean;
  /** Renders the rows. Only called while the block is mounted, so a far away block costs nothing. */
  renderRows: () => ReactNode;
}

/** The grid line under each row. */
const GRID_BORDER_PX = 1;

type HiddenBlock = { height: number; row_count: number; row_height_px: number };

/**
 * A block of table rows that is replaced by an empty box of the same height while it is far from
 * the visible area, like monday.com's virtualized boards. Scrolling through a 30,000 item table
 * used to leave every row it passed in the page (each one a grid of cells with handlers), which
 * grew the page until it froze. Now only the blocks near the viewer exist; the rest keep their
 * place (and the scroll bar its length) with a spacer.
 */
export default function RowWindowChunk({ row_count, row_height_px, is_pinned, renderRows }: RowWindowChunkProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState<HiddenBlock | null>(null);
  const row_count_ref = useRef(row_count);
  const row_height_ref = useRef(row_height_px);
  row_count_ref.current = row_count;
  row_height_ref.current = row_height_px;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    return observeRowWindow(
      node,
      () => setHidden(null),
      (height) => setHidden((current) => current ?? { height, row_count: row_count_ref.current, row_height_px: row_height_ref.current })
    );
  }, []);

  // Safety net while set aside: comes back as soon as it scrolls near, even if the observer missed it.
  const is_set_aside = hidden !== null;
  useEffect(() => {
    const node = ref.current;
    if (!is_set_aside || !node) return;
    return watchHiddenBlock(node, () => setHidden(null));
  }, [is_set_aside]);

  const is_hidden = hidden !== null && !is_pinned;
  // Rows added, removed or resized while away: the remembered height no longer fits, estimate it.
  const spacer_height = !hidden
    ? 0
    : hidden.row_count === row_count && hidden.row_height_px === row_height_px
      ? hidden.height
      : row_count * (row_height_px + GRID_BORDER_PX);

  return (
    <div ref={ref} className="board-row-window" data-row-window-hidden={is_hidden || undefined} style={is_hidden ? { height: spacer_height } : undefined}>
      {is_hidden ? null : renderRows()}
    </div>
  );
}
