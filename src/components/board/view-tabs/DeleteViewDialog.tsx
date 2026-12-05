"use client";
import React from "react";
import ConfirmDeleteDialog from "@/components/ui/modal/ConfirmDeleteDialog";
import type { BoardViewTabItem } from "../BoardViewTabs";
import { getBoardViewTypeOption } from "../boardViewTypes";
import { ViewTabIcon } from "./ViewTabFace";

export type DeleteViewDialogProps = {
  /** The tab about to be deleted, null while closed. */
  tab: BoardViewTabItem | null;
  /** Throwing (for example the API's "Delete that view first") keeps the dialog open with the error inline. */
  onConfirm: (tab: BoardViewTabItem) => void | Promise<void>;
  onClose: () => void;
};

/**
 * "Delete view" confirmation for a board tab. A filter view only shows items
 * of another tab, so nothing else goes with it. Any other tab owns its
 * groups, columns and items, and those are deleted with it. Views have no
 * Trash, so the dialog always says it can't be undone.
 */
const DeleteViewDialog: React.FC<DeleteViewDialogProps> = ({ tab, onConfirm, onClose }) => {
  const is_filter_view = Boolean(tab?.source_label);
  const type_label = getBoardViewTypeOption(tab?.view_type).label;

  return (
    <ConfirmDeleteDialog
      is_open={tab !== null}
      title="Delete view?"
      description={
        is_filter_view ? (
          <>
            Items stay in <strong>{tab?.source_label}</strong>.
          </>
        ) : (
          "It is removed for everyone on this board."
        )
      }
      targets={
        tab
          ? [
              {
                id: tab.id,
                label: tab.label,
                icon: <ViewTabIcon tab={tab} size={16} />,
                meta: is_filter_view ? `${type_label} view · Shows ${tab.source_label}` : `${type_label} view`,
              },
            ]
          : []
      }
      consequences={is_filter_view ? [] : ["Its groups, columns and items are deleted with it."]}
      is_permanent
      confirm_label="Delete view"
      onConfirm={() => (tab ? onConfirm(tab) : undefined)}
      onClose={onClose}
    />
  );
};

export default DeleteViewDialog;
