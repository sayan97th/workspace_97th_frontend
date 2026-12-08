"use client";
import React from "react";
import BoardHeader, { type BoardHeaderProps } from "./BoardHeader";
import BoardViewTabs, { type BoardViewTabsProps } from "./BoardViewTabs";
import "./monday-palette.css";

export type BoardShellProps = {
  header: BoardHeaderProps;
  tabs: BoardViewTabsProps;
  /** Typically a <BoardToolbar toolbar={...} />; kept as a node so BoardShell itself stays non-generic. */
  toolbar?: React.ReactNode;
  /**
   * Typically a <SelectionActionBar .../>, shown while one or more rows are
   * checked. Floats bottom-center over the body, outside its scroll
   * container, so it stays put while the table scrolls underneath it.
   */
  selectionBar?: React.ReactNode;
  /** The board table (or any scrollable board body). */
  children: React.ReactNode;
  /**
   * Hides the board title row, keeping only the view tabs (the Doc tab's
   * "Collapse header" toggle).
   */
  is_header_collapsed?: boolean;
  /**
   * The body fills the space under the tabs edge to edge, with no padding
   * and no scroll of its own, for views that lay out their own toolbar and
   * scroll area (the Doc tab).
   */
  fill_body?: boolean;
  /**
   * Paints the page like the Table view before the table mounts (the loading
   * state), so the light page starts white instead of fading from Neutral 50.
   */
  is_table_page?: boolean;
};

/**
 * Full board layout shell: dark surface, fixed header/tabs/toolbar and a single
 * scrollable body region. Reused by every board view (Client Hub and beyond).
 */
const BoardShell: React.FC<BoardShellProps> = ({ header, tabs, toolbar, selectionBar, children, is_header_collapsed = false, fill_body = false, is_table_page = false }) => (
  <div className={`board-shell ${is_table_page ? "board-shell--table " : ""}relative flex h-full min-w-0 flex-col overflow-hidden bg-shell-bg text-shell-text`}>
    {/* `board-chrome-theme` repaints the title row, tabs and toolbar with the monday palette (see `monday-palette.css`). */}
    <div className="board-chrome-theme flex-none">
      <div className={`board-shell__head ${is_header_collapsed ? "px-6 pt-2" : "px-6 pt-4"}`}>
        {!is_header_collapsed && <BoardHeader {...header} />}
        <div className={is_header_collapsed ? undefined : "mt-2"}>
          <BoardViewTabs {...tabs} />
        </div>
      </div>

      {(toolbar || !fill_body) && <div className="board-shell__toolbar px-6 py-3">{toolbar}</div>}
    </div>

    {/*
      All padding lives on this inner wrapper, not the `overflow-auto`
      element itself. Padding directly on the scrolling ancestor breaks
      `position: sticky` children (BoardTable's frozen Item/checkbox columns
      and its sticky header row): the browser sticks them against the
      scroll container's own padding edge, leaving a gap the width of that
      padding once scroll carries the sticky element into its stuck
      position, horizontally for the frozen columns and vertically for the
      header row.
    */}
    {fill_body ? (
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    ) : (
      <div className="board-shell__scroll shell-scrollbar min-h-0 flex-1 overflow-auto pb-20">
        <div className="board-shell__body px-6 pt-0.5">{children}</div>
      </div>
    )}

    {selectionBar && (
      <div className="board-shell__selection pointer-events-none absolute inset-x-0 bottom-6 z-40 flex justify-center px-6">
        <div className="pointer-events-auto">{selectionBar}</div>
      </div>
    )}
  </div>
);

export default BoardShell;
