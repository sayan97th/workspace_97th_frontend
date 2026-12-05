"use client";
import React, { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import AnchoredMenu, { type AnchoredMenuItem } from "@/components/ui/dropdown/AnchoredMenu";
import ConfirmActionModal from "@/components/ui/modal/ConfirmActionModal";
import ConfirmDeleteDialog from "@/components/ui/modal/ConfirmDeleteDialog";
import {
  ActivityLogIcon,
  ConvertProjectIcon,
  FeedbackIcon,
  FullscreenIcon,
  ImportIcon,
  PowerUpsIcon,
  ReportIcon,
  SettingsGearIcon,
} from "@/icons/board-options-icons";
import {
  ArchiveIcon,
  BellIcon,
  DeleteIcon,
  DuplicateIcon,
  MoreDotsIcon,
  PermissionsIcon,
  RenameIcon,
  ShareIcon,
  WorkspaceTypeIcon,
  BoardGridIcon,
} from "@/icons/workspace-icons";
import { CommentIcon, DownloadIcon } from "@/icons/board-icons";
import { RestoreIcon } from "@/icons/trash-icons";
import { boardOptionsService } from "@/services/board-options.service";
import type { BoardAccessEntry } from "@/types/board-invitation";
import type { BoardViewKind } from "./boardViewTypes";
import type { BoardEditPermission, BoardType } from "@/types/workspace";
import BoardActivityLogDrawer from "./BoardActivityLogDrawer";
import BoardPermissionsModal from "./BoardPermissionsModal";
import BoardTrashModal from "./BoardTrashModal";
import ShareViewModal, { isShareableViewKind } from "./ShareViewModal";
import GiveFeedbackModal from "./GiveFeedbackModal";
import ImportItemsModal from "./import/ImportItemsModal";
import ExportBoardModal from "./export/ExportBoardModal";
import RenameBoardModal from "./RenameBoardModal";

export type BoardOptionsMenuProps = {
  anchor_el: HTMLElement | null;
  is_open: boolean;
  onClose: () => void;

  board_id: number;
  board_label: string;
  board_type: BoardType;
  /** Whether this board is currently archived — swaps "Archive board" for "Restore from archive". */
  is_archived: boolean;
  /** Whether the current user may archive/delete this board or change its settings — the board's creator, its workspace owner, or an admin. */
  can_manage: boolean;
  /** Scopes "Export board to Excel" to the tab currently open; omitted exports the primary tab. */
  view_id?: number | null;
  /** The open tab's name and kind, for "Share view". */
  view_label?: string | null;
  view_type?: BoardViewKind | null;
  /** Board permissions, see `BoardPermissionsModal`. */
  edit_permission: BoardEditPermission;
  /** Board owners manage board permissions and share links. */
  is_owner: boolean;
  onEditPermissionChange: (edit_permission: BoardEditPermission) => Promise<void>;

  access: BoardAccessEntry[];
  onAccessChange: (access: BoardAccessEntry[]) => void;

  /** Opens the board-wide discussion drawer — the "Discussion" row mirrors the header's own comment-icon button. */
  onBoardUpdatesClick?: () => void;
  /** Opens the existing board-type picker, shared by "Settings" and "Permissions". */
  onChangeBoardTypeClick: () => void;
  onRename: (label: string) => Promise<void>;
  /** Duplicates the whole board (every tab, its columns/groups/items) and navigates to the copy. */
  onDuplicate: () => Promise<void>;
  /** "More actions" > "Import items" — fired once the background import job has actually written rows, so the caller can refresh its columns/groups/items. */
  onImportItems: (result: { group_id: number }) => void;
  /** Fired once the trash panel restored an archived group, so the caller can refetch the board's tables. */
  onGroupsRestored?: () => void;
  /** Archives the board in place — the board stays open, its menu just flips to "Restore from archive". */
  onArchive: () => Promise<void>;
  /** Un-archives the board in place, from either "Restore from archive" or the trash panel's Archive tab. */
  onUnarchive: () => Promise<void>;
  /** Soft-deletes the board and navigates away — there's no "are you sure" past this dialog's own confirm step. */
  onDelete: () => Promise<void>;
};

type ConfirmKind = "archive" | "delete" | null;

/**
 * The board header's "..." options menu — every row from the approved
 * design except the AI-powered ones (out of scope here). Built on the generic
 * {@link AnchoredMenu} primitive, the same way {@link WorkspaceOptionsMenu}
 * is, and owns every one of its own sub-panels (rename/permissions/activity
 * log/trash/feedback/confirm dialogs) the same self-contained way
 * {@link BoardHeader} already owns its "Board info" popover — the caller
 * only ever supplies raw board data and a handful of mutation callbacks.
 */
/** Query flag that opens the import wizard as soon as the board loads. */
const IMPORT_ON_OPEN_PARAM = "import";

const BoardOptionsMenu: React.FC<BoardOptionsMenuProps> = ({
  anchor_el,
  is_open,
  onClose,
  board_id,
  board_label,
  board_type,
  is_archived,
  can_manage,
  view_id,
  view_label,
  view_type,
  edit_permission,
  is_owner,
  onEditPermissionChange,
  access,
  onAccessChange,
  onBoardUpdatesClick,
  onChangeBoardTypeClick,
  onRename,
  onDuplicate,
  onArchive,
  onUnarchive,
  onDelete,
  onImportItems,
  onGroupsRestored,
}) => {
  const [is_rename_open, setIsRenameOpen] = useState(false);
  const [is_permissions_open, setIsPermissionsOpen] = useState(false);
  const [is_share_view_open, setIsShareViewOpen] = useState(false);
  const [is_activity_log_open, setIsActivityLogOpen] = useState(false);
  const [is_trash_open, setIsTrashOpen] = useState(false);
  const [is_feedback_open, setIsFeedbackOpen] = useState(false);
  const [is_import_open, setIsImportOpen] = useState(false);
  const [is_export_open, setIsExportOpen] = useState(false);
  const [confirm_kind, setConfirmKind] = useState<ConfirmKind>(null);
  const [is_duplicating, setIsDuplicating] = useState(false);
  const [is_fullscreen, setIsFullscreen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const search_params = useSearchParams();

  // "Add to workspace" > "More" > "Import data" creates a board and lands here with `?import=1`.
  useEffect(() => {
    if (search_params.get(IMPORT_ON_OPEN_PARAM) !== "1") return;
    setIsImportOpen(true);
    const next_params = new URLSearchParams(search_params.toString());
    next_params.delete(IMPORT_ON_OPEN_PARAM);
    const query = next_params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [search_params, pathname, router]);

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const handleToggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void document.documentElement.requestFullscreen();
    }
  };

  const handleDuplicate = async () => {
    setIsDuplicating(true);
    try {
      await onDuplicate();
    } finally {
      setIsDuplicating(false);
    }
  };

  const items: AnchoredMenuItem[] = [
    { key: "convert-project", label: "Convert board to project", icon: <ConvertProjectIcon />, onClick: () => { }, disabled: true },
    { key: "activity-log", label: "Activity log", icon: <ActivityLogIcon />, onClick: () => setIsActivityLogOpen(true) },
    ...(onBoardUpdatesClick
      ? ([{ key: "discussion", label: "Discussion", icon: <CommentIcon />, onClick: onBoardUpdatesClick }] satisfies AnchoredMenuItem[])
      : []),
    {
      key: "notifications",
      label: "Notifications",
      icon: <BellIcon />,
      onClick: () => router.push("/profile?section=notifications"),
    },
    { key: "permissions", label: "Permissions", icon: <PermissionsIcon />, onClick: () => setIsPermissionsOpen(true) },
    {
      key: "share-view",
      label: "Share view",
      icon: <ShareIcon />,
      onClick: () => setIsShareViewOpen(true),
      disabled: view_id == null || !isShareableViewKind(view_type),
    },
    {
      key: "settings",
      label: "Settings",
      icon: <SettingsGearIcon />,
      onClick: () => { },
      submenu: [
        { key: "rename-board", label: "Rename board", icon: <RenameIcon />, onClick: () => setIsRenameOpen(true) },
        { key: "change-board-type", label: "Change board type", icon: <WorkspaceTypeIcon />, onClick: onChangeBoardTypeClick },
      ],
    },
    {
      key: "more-actions",
      label: "More actions",
      icon: <MoreDotsIcon />,
      onClick: () => { },
      submenu: [
        { key: "save-template", label: "Save as a template", icon: <ReportIcon />, onClick: () => { }, disabled: true },
        { key: "build-report", label: "Build a report from board", icon: <ReportIcon />, onClick: () => { }, disabled: true },
        { key: "export-excel", label: "Export board to Excel", icon: <DownloadIcon />, onClick: () => setIsExportOpen(true) },
        { key: "import-items", label: "Import items", icon: <ImportIcon />, onClick: () => setIsImportOpen(true) },
        {
          key: "duplicate-board",
          label: is_duplicating ? "Duplicating…" : "Duplicate board",
          icon: <DuplicateIcon />,
          onClick: () => void handleDuplicate(),
          disabled: is_duplicating,
        },
        { key: "full-screen", label: is_fullscreen ? "Exit full screen" : "Full screen", icon: <FullscreenIcon />, onClick: handleToggleFullscreen },
      ],
    },
    {
      key: "archive-board",
      label: is_archived ? "Restore from archive" : "Archive board",
      icon: <ArchiveIcon />,
      onClick: () => (is_archived ? void onUnarchive() : setConfirmKind("archive")),
      disabled: !can_manage,
    },
    {
      key: "delete-board",
      label: "Delete board",
      icon: <DeleteIcon />,
      onClick: () => setConfirmKind("delete"),
      disabled: !can_manage,
      danger: true,
    },
    { key: "view-trash", label: "View archive / trash", icon: <RestoreIcon />, onClick: () => setIsTrashOpen(true) },
    { key: "give-feedback", label: "Give feedback", icon: <FeedbackIcon />, onClick: () => setIsFeedbackOpen(true) },
  ];

  return (
    <>
      <AnchoredMenu anchor_el={anchor_el} is_open={is_open} onClose={onClose} items={items} width={240} align="end" />

      <RenameBoardModal is_open={is_rename_open} initial_label={board_label} onSubmit={onRename} onClose={() => setIsRenameOpen(false)} />

      <BoardPermissionsModal
        is_open={is_permissions_open}
        onClose={() => setIsPermissionsOpen(false)}
        board_id={board_id}
        board_type={board_type}
        can_manage={can_manage}
        access={access}
        onAccessChange={onAccessChange}
        onChangeBoardTypeClick={() => {
          setIsPermissionsOpen(false);
          onChangeBoardTypeClick();
        }}
        edit_permission={edit_permission}
        is_owner={is_owner}
        onEditPermissionChange={onEditPermissionChange}
      />

      {view_id != null && (
        <ShareViewModal
          is_open={is_share_view_open}
          onClose={() => setIsShareViewOpen(false)}
          board_id={board_id}
          view_id={view_id}
          view_label={view_label ?? "this view"}
          is_owner={is_owner}
        />
      )}

      <BoardActivityLogDrawer board_id={board_id} board_name={board_label} is_open={is_activity_log_open} onClose={() => setIsActivityLogOpen(false)} />

      <BoardTrashModal board_id={board_id} is_open={is_trash_open} onClose={() => setIsTrashOpen(false)} onGroupsChanged={onGroupsRestored} />

      <GiveFeedbackModal
        is_open={is_feedback_open}
        onClose={() => setIsFeedbackOpen(false)}
        onSubmit={(message) => boardOptionsService.submitFeedback(message, board_id)}
      />

      <ImportItemsModal
        is_open={is_import_open}
        onClose={() => setIsImportOpen(false)}
        board_id={board_id}
        view_id={view_id ?? null}
        onImported={onImportItems}
      />

      <ExportBoardModal
        is_open={is_export_open}
        onClose={() => setIsExportOpen(false)}
        board_id={board_id}
        board_label={board_label}
        view_id={view_id ?? null}
      />

      <ConfirmActionModal
        is_open={confirm_kind === "archive"}
        title="Archive this board?"
        description={`"${board_label}" will be hidden from the sidebar. You can bring it back anytime from "View archive / trash".`}
        confirm_label="Archive board"
        onConfirm={onArchive}
        onClose={() => setConfirmKind(null)}
      />

      <ConfirmDeleteDialog
        is_open={confirm_kind === "delete"}
        title="Delete this board?"
        description="Everything on it goes to Trash with it."
        targets={[{ id: board_label, label: board_label, icon: <BoardGridIcon size={16} />, meta: "Board" }]}
        recovery_note="You can restore it from Trash within 30 days."
        confirm_label="Delete board"
        onConfirm={onDelete}
        onClose={() => setConfirmKind(null)}
      />
    </>
  );
};

export default BoardOptionsMenu;
