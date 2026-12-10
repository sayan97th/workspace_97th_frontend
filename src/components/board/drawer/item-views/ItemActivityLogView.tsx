"use client";
import React from "react";
import ActivityLogActivityTab from "../../activity-log/ActivityLogActivityTab";
import PersonAvatar from "../../PersonAvatar";
import { ActivityLogTabIcon } from "@/icons/drawer-icons";
import type { ResolvedItemView } from "./itemViewKeys";
import { useItemDrawer } from "./ItemDrawerContext";
import ItemViewEmptyState from "./ItemViewEmptyState";
import "../../activity-log/board-activity-log.scss";

const ignoreOpenItem = () => {};

/**
 * The item's own Activity Log: every change made to this item only (never the
 * whole board), newest first, with who made it and the value before and after.
 * It is the board Activity log scoped to the open item, so it keeps the same
 * Filter log, Person, Automation activity, Refresh, CSV export and Undo.
 */
const ItemActivityLogView: React.FC<{ view: ResolvedItemView }> = () => {
  const { drawer } = useItemDrawer();
  const item_id = drawer.open_row_id ? Number(drawer.open_row_id) : null;

  // A board kept in the browser only (no API) has the short history its caller supplies.
  if (drawer.board_id === undefined || item_id === null || Number.isNaN(item_id)) {
    if (drawer.activity_log.length === 0) {
      return <ItemViewEmptyState icon={<ActivityLogTabIcon size={24} />} title="No activity yet" text="Changes made to this item will show up here." />;
    }
    return (
      <div className="shell-scrollbar board-drawer__scroll">
        <ul className="item-activity-local">
          {drawer.activity_log.map((entry) => (
            <li key={entry.id} className="item-activity-local__row">
              <PersonAvatar person={entry.actor} size={28} />
              <span className="item-activity-local__text">
                <strong>{entry.actor.name}</strong> {entry.verb}
              </span>
              <time className="item-activity-local__time">{entry.occurred_at}</time>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const current_user_id = Number(drawer.current_user.id);
  return (
    <div className="activity-log item-activity-log">
      <ActivityLogActivityTab
        board_id={drawer.board_id}
        board_name={drawer.open_row_title}
        export_name={drawer.open_row_title}
        current_user_id={Number.isNaN(current_user_id) ? null : current_user_id}
        onOpenItem={ignoreOpenItem}
        item_id={item_id}
      />
    </div>
  );
};

export default ItemActivityLogView;
