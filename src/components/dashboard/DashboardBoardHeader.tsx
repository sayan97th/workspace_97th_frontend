"use client";
import React from "react";
import Link from "next/link";
import { ChevronRightIcon } from "@/icons/workspace-icons";
import NavItemIcon from "@/components/workspace-nav/NavItemIcon";
import WorkspaceBadge from "@/layout/WorkspaceBadge";
import type { DashboardConnectedBoard } from "@/types/dashboard";

export type DashboardBoardHeaderProps = {
  entry: DashboardConnectedBoard;
  is_collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Items matching the dashboard filter, null while no filter is active or the count is not final yet. */
  match_count: number | null;
};

/**
 * A connected board's row on the dashboard, like monday.com: collapse chevron, board icon and
 * name (a link to the board), then "Workspace > Folder" with the workspace badge. A private
 * board the viewer was not added to shows as a locked row, without its name.
 */
const DashboardBoardHeader: React.FC<DashboardBoardHeaderProps> = ({ entry, is_collapsed, onToggleCollapsed, match_count }) => {
  const board = entry.board;

  if (!board) {
    return (
      <div className="dashboard-board__head">
        <span className="dashboard-board__toggle" aria-hidden="true" />
        <span className="dashboard-board__name">
          <NavItemIcon source={{ type: "leaf", view_key: null, board_type: "private" }} size={20} />
          <span>Private board</span>
        </span>
        <span className="dashboard-board__count" data-empty="true">
          You don&apos;t have access
        </span>
      </div>
    );
  }

  const badge = entry.workspace_badge;
  const folders = board.breadcrumb.map((crumb) => crumb.label);

  return (
    <div className="dashboard-board__head">
      <button
        type="button"
        className="dashboard-board__toggle"
        aria-expanded={!is_collapsed}
        aria-label={is_collapsed ? `Expand ${board.label}` : `Collapse ${board.label}`}
        onClick={onToggleCollapsed}
      >
        <ChevronRightIcon size={12} />
      </button>
      <Link href={`/boards/${board.id}`} className="dashboard-board__name" title={`Open ${board.label}`}>
        <NavItemIcon source={{ type: "leaf", view_key: board.view_key, display_style: board.display_style, board_type: board.board_type }} size={20} />
        <span>{board.label}</span>
      </Link>
      <span className="dashboard-board__separator" aria-hidden="true" />
      <span className="dashboard-board__location">
        {badge && (
          <WorkspaceBadge
            workspace={{ mono: badge.mono ?? board.workspace.name.slice(0, 1), color: badge.color ?? "", avatar_url: badge.avatar_thumbnail_url }}
            size={18}
            notchColor="var(--color-boardtree-surface)"
          />
        )}
        <span className="dashboard-board__crumb">{board.workspace.name}</span>
        {folders.map((folder, index) => (
          <React.Fragment key={`${folder}-${index}`}>
            <ChevronRightIcon size={9} className="dashboard-board__chevron" />
            <span className="dashboard-board__crumb">{folder}</span>
          </React.Fragment>
        ))}
      </span>
      {match_count !== null && (
        <span className="dashboard-board__count" data-empty={match_count === 0}>
          {match_count === 0 ? "No matching items" : `${match_count} ${match_count === 1 ? "item" : "items"}`}
        </span>
      )}
    </div>
  );
};

export default DashboardBoardHeader;
