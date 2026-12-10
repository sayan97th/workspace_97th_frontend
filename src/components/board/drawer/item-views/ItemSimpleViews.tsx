"use client";
import React from "react";
import { FileText, GitBranch, SquarePen, Zap } from "lucide-react";
import InfoBoxesPanel from "../InfoBoxesPanel";
import UpdatesPanel from "../UpdatesPanel";
import type { ResolvedItemView } from "./itemViewKeys";
import { useItemDrawer } from "./ItemDrawerContext";
import ItemViewEmptyState from "./ItemViewEmptyState";

type ViewProps = { view: ResolvedItemView };

/** Updates: the conversation about the item. Its history lives in the Activity Log view, like monday. */
export const ItemUpdatesView: React.FC<ViewProps> = () => {
  const { drawer, presence } = useItemDrawer();
  return <UpdatesPanel drawer={drawer} presence={presence} show_viewers={false} composer_scrolls_with_feed feed_key={drawer.open_row_id} show_activity={false} />;
};

export const ItemInfoBoxesView: React.FC<ViewProps> = () => {
  const { drawer } = useItemDrawer();
  return <InfoBoxesPanel info_boxes={drawer.info_boxes} />;
};

/** The item's description, saved as it is typed. Shared with the Kanban card and every other item of the board. */
export const ItemDescriptionView: React.FC<ViewProps> = ({ view }) => {
  const { drawer } = useItemDrawer();
  if (!drawer.has_description) {
    return <ItemViewEmptyState icon={<FileText size={24} strokeWidth={1.6} />} title="No description here" text="This board does not keep item descriptions." />;
  }
  const can_edit = drawer.can_edit !== false && drawer.onDescriptionChange !== undefined;
  return (
    <div className="shell-scrollbar board-drawer__scroll item-description">
      <label className="item-description__label" htmlFor="item-drawer-description">
        {view.label}
      </label>
      <textarea
        id="item-drawer-description"
        value={drawer.description}
        onChange={(event) => drawer.onDescriptionChange(event.target.value)}
        readOnly={!can_edit}
        placeholder="Add a description"
        className="item-description__field"
      />
    </div>
  );
};

/** The item's column values as editable fields, drawn by the board (it owns the columns and how a value is saved). */
export const ItemCardHostView: React.FC<ViewProps> = () => {
  const { drawer } = useItemDrawer();
  const content = drawer.open_row_id ? drawer.renderItemCard?.(drawer.open_row_id) : null;
  return content ?? <ItemViewEmptyState icon={<SquarePen size={24} strokeWidth={1.6} />} title="No fields yet" text="Add columns to the board to see them here." />;
};

export const ItemDependenciesView: React.FC<ViewProps> = () => {
  const { drawer } = useItemDrawer();
  const content = drawer.open_row_id ? drawer.renderDependenciesTab?.(drawer.open_row_id) : null;
  return content ?? <ItemViewEmptyState icon={<GitBranch size={24} strokeWidth={1.6} />} title="No dependencies" text="Add a Dependency column to link this item to others." />;
};

export const ItemAutomationsView: React.FC<ViewProps> = () => {
  const { drawer } = useItemDrawer();
  const content = drawer.open_row_id ? drawer.renderAutomationsTab?.(drawer.open_row_id) : null;
  return content ?? <ItemViewEmptyState icon={<Zap size={24} strokeWidth={1.6} />} title="No automations" text="Automations that run on this item will show up here." />;
};
