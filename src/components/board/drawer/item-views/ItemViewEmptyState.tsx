import React from "react";

export type ItemViewEmptyStateProps = {
  icon: React.ReactNode;
  title: string;
  text?: string;
  action?: React.ReactNode;
};

/** The empty state every item drawer view shares, so each section explains itself the same way. */
const ItemViewEmptyState: React.FC<ItemViewEmptyStateProps> = ({ icon, title, text, action }) => (
  <div className="shell-scrollbar board-drawer__scroll">
    <div className="board-drawer__empty">
      <span className="board-drawer__empty-icon">{icon}</span>
      <h3 className="board-drawer__empty-title">{title}</h3>
      {text && <p className="board-drawer__empty-text">{text}</p>}
      {action}
    </div>
  </div>
);

export default ItemViewEmptyState;
