"use client";
import React from "react";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import { WidgetEmpty } from "./WidgetState";
import type { WidgetBodyProps } from "./types";

/**
 * Table widget, like monday.com's: the Main table of each connected board, editable in place
 * under that board's own permissions, filtered by the dashboard filter. Reads only the boards
 * picked in its settings, or all of them.
 */
const TableWidget: React.FC<WidgetBodyProps> = ({ widget }) => {
  const { connected_count, can_edit, openConnectBoards, renderBoardsStack } = useDashboardWidgetContext();

  if (connected_count === 0) {
    return (
      <WidgetEmpty
        kind="table"
        title="No connected boards"
        hint="Your dashboard shows data from the boards you connect to it."
        action={can_edit ? { label: "Connect boards", onClick: openConnectBoards } : null}
      />
    );
  }

  return <div className="table-widget shell-scrollbar">{renderBoardsStack(widget.settings.board_ids ?? [])}</div>;
};

export default TableWidget;
