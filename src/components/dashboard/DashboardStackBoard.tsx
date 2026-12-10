"use client";
import React, { memo, useCallback, useMemo } from "react";
import TableBoardView, { type DashboardBoardEmbed, type DashboardBoardScope } from "@/components/workspace-nav/TableBoardView";
import type { DashboardBoardFilter, DashboardConnectedBoard } from "@/types/dashboard";
import DashboardBoardHeader from "./DashboardBoardHeader";
import DashboardLazyBoard from "./DashboardLazyBoard";
import type { BoardMountQueue } from "./boardMountQueue";

/** The part of a board's embed every board of the dashboard shares (the text and People filter...). */
export type DashboardEmbedBase = Pick<DashboardBoardEmbed, "search_query" | "person_ids" | "onMatchCountChange" | "item_panel">;

type DashboardStackBoardProps = {
  entry: DashboardConnectedBoard;
  is_collapsed: boolean;
  /** The header's "N items" while the dashboard filter applies, null otherwise. */
  match_count: number | null;
  embed_base: DashboardEmbedBase;
  board_filter: DashboardBoardFilter | null;
  scope: DashboardBoardScope | null;
  /** Load even out of sight (a filter needs every board's count, or a chart scope points at it). */
  is_forced: boolean;
  mount_queue: BoardMountQueue;
  onToggleCollapsed: (board_id: number) => void;
};

/**
 * One connected board in the Table widget. Memoized with only plain props, so the dashboard
 * re-rendering (a keystroke in "Type to filter", another board's count arriving, a widget being
 * dragged) never re-renders this board's tables: only a change of its own props does.
 */
const DashboardStackBoard: React.FC<DashboardStackBoardProps> = ({
  entry,
  is_collapsed,
  match_count,
  embed_base,
  board_filter,
  scope,
  is_forced,
  mount_queue,
  onToggleCollapsed,
}) => {
  const board = entry.board;
  const toggle = useCallback(() => onToggleCollapsed(entry.id), [onToggleCollapsed, entry.id]);
  const header = useMemo(
    () => <DashboardBoardHeader entry={entry} is_collapsed={is_collapsed} onToggleCollapsed={toggle} match_count={match_count} />,
    [entry, is_collapsed, toggle, match_count]
  );
  const breadcrumb = useMemo(() => (board ? [...board.breadcrumb.map((crumb) => crumb.label), board.label] : []), [board]);
  const embed = useMemo<DashboardBoardEmbed>(() => ({ ...embed_base, board_filter, header, scope }), [embed_base, board_filter, header, scope]);

  if (!board || is_collapsed) {
    return <section className={`dashboard-board ${board ? "" : "dashboard-board--locked"}`}>{header}</section>;
  }

  return (
    <DashboardLazyBoard board_id={entry.id} header={header} is_forced={is_forced} mount_queue={mount_queue}>
      <TableBoardView node={board} breadcrumb={breadcrumb} workspace_slug={board.workspace.slug} embed={embed} />
    </DashboardLazyBoard>
  );
};

export default memo(DashboardStackBoard);
