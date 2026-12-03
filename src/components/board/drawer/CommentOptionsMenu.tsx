"use client";
import React, { useState } from "react";
import ActionMenu, { type ActionMenuItem, type ActionMenuSection } from "@/components/ui/dropdown/ActionMenu";
import ConfirmActionModal from "@/components/ui/modal/ConfirmActionModal";
import { EditPencilIcon } from "@/icons/board-icons";
import { DeleteIcon, MoreDotsIcon } from "@/icons/workspace-icons";

export type CommentOptionsMenuProps = {
  /** Author-only. Omit (with `onDelete`) for someone else's comment, and the menu keeps only the other rows. */
  onEdit?: () => void;
  onDelete?: () => void;
  /** Rows that sit with "Edit" in the first group, such as "Notify me only when mentioned" and "Mark as seen". */
  leading_items?: ActionMenuItem[];
  /** Groups between the first group and "Delete", each split off by a divider, such as pin and bookmark, then copy link and quote. */
  sections?: ActionMenuSection[];
  /** Names the rows ("Edit update", "Delete reply"), the trigger's aria-label and the delete confirm dialog's copy. */
  kind?: "comment" | "reply";
  /** Ask before deleting. Turned off where the drawer offers an "Undo" toast afterwards, which is the friendlier safety net. Defaults to true. */
  confirm_delete?: boolean;
  class_name?: string;
  style?: React.CSSProperties;
  icon_size?: number;
};

const TRIGGER_CLASS_NAME = "update-card__tool flex-none";
const MENU_WIDTH = 248;

/**
 * "…" options menu for an update or reply, in monday's grouped layout:
 * Edit and the viewer's own settings first, then the groups the caller
 * passes, then Delete on its own at the bottom. Built on {@link ActionMenu},
 * so it shares the board's menu look, keyboard support and divider style.
 */
const CommentOptionsMenu: React.FC<CommentOptionsMenuProps> = ({
  onEdit,
  onDelete,
  leading_items = [],
  sections = [],
  kind = "comment",
  confirm_delete = true,
  class_name,
  style,
  icon_size = 15,
}) => {
  const [anchor_el, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [is_confirm_open, setIsConfirmOpen] = useState(false);
  const noun = kind === "reply" ? "reply" : "update";

  const first_items: ActionMenuItem[] = [
    ...(onEdit ? [{ key: "edit", label: `Edit ${noun}`, icon: <EditPencilIcon size={15} />, onClick: onEdit }] : []),
    ...leading_items,
  ];
  const delete_items: ActionMenuItem[] = onDelete
    ? [{ key: "delete", label: `Delete ${noun}`, icon: <DeleteIcon size={15} />, onClick: () => (confirm_delete ? setIsConfirmOpen(true) : onDelete()), danger: true }]
    : [];

  const menu_sections = [
    { key: "first", items: first_items },
    ...sections,
    { key: "delete", items: delete_items },
  ].filter((section) => section.items.length > 0);

  if (menu_sections.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          const trigger = event.currentTarget;
          setAnchorEl((current) => (current ? null : trigger));
        }}
        aria-label={`${kind === "reply" ? "Reply" : "Update"} options`}
        aria-haspopup="menu"
        aria-expanded={anchor_el !== null}
        style={style}
        className={class_name ?? TRIGGER_CLASS_NAME}
      >
        <MoreDotsIcon size={icon_size} />
      </button>

      <ActionMenu
        anchor_el={anchor_el}
        is_open={anchor_el !== null}
        onClose={() => setAnchorEl(null)}
        sections={menu_sections}
        aria_label={`${kind === "reply" ? "Reply" : "Update"} options`}
        width={MENU_WIDTH}
        align="end"
      />

      <ConfirmActionModal
        is_open={is_confirm_open}
        title={`Delete ${noun}`}
        description={`Are you sure you want to delete this ${noun}? This can't be undone.`}
        confirm_label="Delete"
        variant="danger"
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={() => onDelete?.()}
      />
    </>
  );
};

export default CommentOptionsMenu;
