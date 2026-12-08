import React from "react";
import "@/components/board/monday-palette.css";

/** Centered error/empty message shared by every `/boards/{id}` route. */
export const CenteredMessage: React.FC<{ title: string; detail: string; action?: React.ReactNode }> = ({ title, detail, action }) => (
  <div className="flex h-full flex-col items-center justify-center gap-2 bg-shell-bg px-6 text-center">
    <h2 className="text-lg font-semibold text-shell-text">{title}</h2>
    <p className="max-w-md text-[13.5px] text-shell-text-muted">{detail}</p>
    {action ? <div className="mt-2">{action}</div> : null}
  </div>
);

/**
 * Full-height loading spinner shown while a board is being resolved.
 * `is_table_page` paints it with the Table view's white page (light mode), so
 * a board route never flashes from Neutral 50 to white once the table mounts.
 */
export const BoardLoadingSpinner: React.FC<{ is_table_page?: boolean }> = ({ is_table_page = false }) => (
  <div className={`${is_table_page ? "board-shell--table " : ""}flex h-full items-center justify-center bg-shell-bg`}>
    <div className="h-9 w-9 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
  </div>
);
