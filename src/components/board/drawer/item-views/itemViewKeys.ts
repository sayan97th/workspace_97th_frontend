import type { BoardItemViewDto, BoardItemViewKind } from "@/types/board-item-views";
import type { DrawerTabId } from "../types";

/** Every kind of view the item drawer can show: the three built in tabs plus the kinds "Add view" offers. */
export type ItemViewKind = "updates" | "activity_log" | "files" | BoardItemViewKind;

/** One view as the navigation and the renderer see it. */
export type ResolvedItemView = {
  key: DrawerTabId;
  kind: ItemViewKind;
  label: string;
  /** Shown as "/ N" after the label. */
  count?: number;
  /** Set for a view added with "Add view", which can be renamed and removed. */
  record?: BoardItemViewDto;
};

export const itemViewKey = (view_id: number): DrawerTabId => `item_view:${view_id}`;

/** The added view id behind a key, or null for a built in view. */
export const itemViewIdOf = (key: DrawerTabId): number | null => {
  const match = /^item_view:(\d+)$/.exec(key);
  return match ? Number(match[1]) : null;
};
