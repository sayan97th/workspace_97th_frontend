"use client";
import React from "react";
import { FileText, GitBranch, Images, SquarePen, Zap } from "lucide-react";
import { ActivityLogTabIcon, FilesTabIcon, InfoBoxesTabIcon, UpdatesTabIcon } from "@/icons/drawer-icons";
import type { BoardItemViewKind } from "@/types/board-item-views";
import type { BoardItemDrawerApi } from "../types";
import type { ItemViewKind, ResolvedItemView } from "./itemViewKeys";
import ItemActivityLogView from "./ItemActivityLogView";
import ItemFilesView from "./ItemFilesView";
import { ItemAutomationsView, ItemCardHostView, ItemDependenciesView, ItemDescriptionView, ItemInfoBoxesView, ItemUpdatesView } from "./ItemSimpleViews";

export type ItemViewDefinition = {
  kind: ItemViewKind;
  label: string;
  icon: (size: number) => React.ReactNode;
  /**
   * `tab`: always a tab (Updates, Activity Log, Files).
   * `menu`: listed in "All" until a board adds it as a tab of its own.
   * `addable`: only shows once added with "Add view".
   */
  placement: "tab" | "menu" | "addable";
  /** Offered by "Add view". */
  can_add: boolean;
  /** False when the board does not supply what the view needs (an item description, dependencies, ...). */
  isAvailable: (drawer: BoardItemDrawerApi<unknown>) => boolean;
  Component: React.ComponentType<{ view: ResolvedItemView }>;
};

const always = () => true;

/**
 * Every view the item drawer can show, in the order the menus list them.
 *
 * The drawer itself only knows this list: a new kind of view is one entry here
 * (plus its kind in `BoardItemView::KINDS` on the API to let boards add it), the
 * navigation, the "All" menu, "Add view" and the renderer pick it up as is.
 */
export const ITEM_VIEW_DEFINITIONS: ItemViewDefinition[] = [
  { kind: "updates", label: "Updates", icon: (size) => <UpdatesTabIcon size={size} />, placement: "tab", can_add: false, isAvailable: always, Component: ItemUpdatesView },
  { kind: "activity_log", label: "Activity Log", icon: (size) => <ActivityLogTabIcon size={size} />, placement: "tab", can_add: false, isAvailable: always, Component: ItemActivityLogView },
  { kind: "files", label: "Files", icon: (size) => <FilesTabIcon size={size} />, placement: "tab", can_add: false, isAvailable: always, Component: ItemFilesView },
  { kind: "info_boxes", label: "Info Boxes", icon: (size) => <InfoBoxesTabIcon size={size} />, placement: "menu", can_add: true, isAvailable: always, Component: ItemInfoBoxesView },
  {
    kind: "item_card",
    label: "Item Card",
    icon: (size) => <SquarePen size={size} strokeWidth={1.6} />,
    placement: "addable",
    can_add: true,
    isAvailable: (drawer) => drawer.renderItemCard !== undefined,
    Component: ItemCardHostView,
  },
  {
    kind: "item_description",
    label: "Item description",
    icon: (size) => <FileText size={size} strokeWidth={1.6} />,
    placement: "addable",
    can_add: true,
    isAvailable: (drawer) => drawer.has_description,
    Component: ItemDescriptionView,
  },
  { kind: "file_gallery", label: "File gallery", icon: (size) => <Images size={size} strokeWidth={1.6} />, placement: "addable", can_add: true, isAvailable: always, Component: ItemFilesView },
  {
    kind: "dependencies",
    label: "Dependencies",
    icon: (size) => <GitBranch size={size} strokeWidth={1.6} />,
    placement: "menu",
    can_add: true,
    isAvailable: (drawer) => drawer.renderDependenciesTab !== undefined,
    Component: ItemDependenciesView,
  },
  {
    kind: "automations",
    label: "Automations",
    icon: (size) => <Zap size={size} strokeWidth={1.6} />,
    placement: "menu",
    can_add: true,
    isAvailable: (drawer) => drawer.renderAutomationsTab !== undefined,
    Component: ItemAutomationsView,
  },
];

const DEFINITION_BY_KIND = new Map(ITEM_VIEW_DEFINITIONS.map((definition) => [definition.kind, definition]));

export const itemViewDefinition = (kind: ItemViewKind): ItemViewDefinition | undefined => DEFINITION_BY_KIND.get(kind);

/** The kinds "Add view" offers on this board. */
export const addableItemViewKinds = (drawer: BoardItemDrawerApi<unknown>): Array<ItemViewDefinition & { kind: BoardItemViewKind }> =>
  ITEM_VIEW_DEFINITIONS.filter(
    (definition): definition is ItemViewDefinition & { kind: BoardItemViewKind } => definition.can_add && definition.isAvailable(drawer)
  );
