import type { ComposerDraftContextValue } from "./ComposerDraftContext";
import type { ReactNode } from "react";
import type { BoardPersonOption } from "../toolbar/types";
import type { MentionOption, MentionTeam } from "./mentionOptions";

/** One person who reacted with an emoji, for the "who reacted" popover. */
export type DrawerReactor = BoardPersonOption & {
  /** ISO time they reacted, absent on client-side-only mock data. */
  reacted_at?: string;
};

/** One person who liked a comment or reply, for the "who liked" popover on the Like button. */
export type DrawerLiker = BoardPersonOption & {
  /** ISO time they liked it, absent on client-side-only mock data and on a fresh optimistic like. */
  liked_at?: string;
};

/** A single emoji reaction pill on a comment or reply, with its live tally. */
export type DrawerReaction = {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
  /** Display names of everyone who reacted with this emoji (the current user shows as "You") — powers the pill's hover tooltip. */
  reactor_names: string[];
  /** Everyone who reacted with this emoji, oldest first, for the popover. Absent on client-side-only mock data and until the server confirms a fresh reaction. */
  reactors?: DrawerReactor[];
};

export type DrawerAttachmentTag = "PDF" | "DOC" | "XLS" | "IMG" | "VID" | "PPT" | "FILE";

/** How an attachment renders inside an update: an image tile (opens the gallery), an inline video player, or a plain file chip. */
export type DrawerAttachmentMediaKind = "image" | "video" | "file";

export type DrawerAttachment = {
  id: string;
  file_name: string;
  tag: DrawerAttachmentTag;
  tag_color: string;
  /** Absent on older mock data, treat as "file". */
  media_kind?: DrawerAttachmentMediaKind;
  mime_type?: string;
  size_bytes?: number;
  /** Local `blob:` URL of a composer draft image or video, shown before it is uploaded. */
  preview_url?: string;
  /** Present once the attachment is actually uploaded (real boards); absent for a composer's not-yet-posted draft. */
  download_url?: string;
  /** True for attachments uploaded directly onto the item — the only kind with a backend delete route today. Comment attachments are removed by deleting the comment itself. */
  can_delete?: boolean;
};

/** A reply nested under a top-level comment. */
export type DrawerReply = {
  id: string;
  author: BoardPersonOption;
  posted_at: string;
  /** Raw ISO timestamp `posted_at` was formatted from, only used to sort the merged Updates feed against `DrawerActivityEntry.occurred_at_iso` — absent on client-side-only mock data, which sorts as "now". */
  posted_at_iso?: string;
  body: string;
  /** True once the author has edited the body at least once. Absent on client-side-only mock data — treat as false. */
  is_edited?: boolean;
  /** When the body was last edited (ISO), absent on client-side-only mock data and on a comment that was never edited. */
  edited_at?: string;
  /** Ids of the people `@mentioned` in the body, for the "Mentions me" filter. Absent on client-side-only mock data. */
  mentioned_user_ids?: string[];
  view_count: number;
  liked_by_me: boolean;
  like_count: number;
  /** Everyone who liked it, oldest first. Absent on client-side-only mock data. */
  likers?: DrawerLiker[];
  reactions: DrawerReaction[];
  /** True once the viewer bookmarked it, which also lists it in the Update Feed's Bookmarked tab. Absent on client-side-only mock data. */
  bookmarked_by_me?: boolean;
};

/** A person who has seen a comment, with when they did. */
export type DrawerSeenBy = BoardPersonOption & {
  /** ISO time the person saw it, absent on client-side-only mock data. */
  seen_at?: string;
};

/** A comment or reply the viewer scheduled and that has not been sent yet. */
export type DrawerScheduledComment = {
  id: string;
  /** The thread it will be posted under, null for a top-level update. */
  parent_id: string | null;
  /** Markdown body. */
  body: string;
  /** ISO time it goes out. */
  scheduled_at: string;
};

/** Asks a reply composer to append a quoted comment. `key` changes on every request so quoting the same comment twice still fires. */
export type CommentQuoteRequest = {
  key: number;
  markdown: string;
};

/** Asks a reply composer to `@mention` someone at the end of the draft (Reply under a reply). `key` changes on every request so asking twice still fires. */
export type CommentMentionRequest = {
  key: number;
  person: BoardPersonOption;
};

/** One earlier version of an edited comment or reply, for the "(edited)" history popover. */
export type DrawerCommentRevision = {
  id: string;
  /** Markdown, as it was before the edit that replaced it. */
  body: string;
  /** ISO time this version was written, when known. */
  written_at?: string;
  /** ISO time an edit replaced it. */
  replaced_at: string;
  /** Who made that edit. */
  editor?: BoardPersonOption;
};

/** An item another comment can link to with `#`, shown in the composer's reference picker. */
export type DrawerReferenceItem = {
  id: string;
  name: string;
  /** In-app route the reference links to, `/boards/{board_id}/pulses/{item_id}`. */
  href: string;
};

/** A top-level comment ("update"), which additionally tracks seen state, attachments and replies. */
export type DrawerComment = DrawerReply & {
  seen: boolean;
  /** "Notify me only when mentioned": replies and reactions on this update stop notifying the viewer. Absent on client-side-only mock data. */
  mentions_only_by_me?: boolean;
  /** Everyone who has viewed this update, for the live "seen by" avatar stack — empty on client-side-only mock data. */
  seen_by: DrawerSeenBy[];
  /** True once pinned via the composer's pin action — pinned updates sort ahead of the rest of the thread. Absent (falsy) on client-side-only mock data. */
  pinned?: boolean;
  /** True once someone marked the update as done, the thread then collapses. Absent (falsy) on client-side-only mock data. */
  is_resolved?: boolean;
  /** Who resolved it. */
  resolved_by?: { id: string; name: string };
  /** ISO time it was resolved. */
  resolved_at?: string;
  /** Ids of people explicitly flagged via "Notify", distinct from `@mentions` in the body. Absent on client-side-only mock data. */
  notified_user_ids?: string[];
  attachments: DrawerAttachment[];
  replies: DrawerReply[];
};

export type DrawerActivityEntry = {
  id: string;
  actor: BoardPersonOption;
  verb: string;
  occurred_at: string;
  /** Raw ISO timestamp `occurred_at` was formatted from, see `DrawerReply.posted_at_iso`. */
  occurred_at_iso?: string;
  accent_color: string;
};

export type DrawerInfoBoxRow = {
  label: string;
  value: string;
};

export type DrawerInfoBox = {
  id: string;
  label: string;
  accent_color: string;
  rows: DrawerInfoBoxRow[];
};

/**
 * A view of the item drawer. The built in ones by name, a view added with "Add view"
 * (see `item-views/`) as `item_view:{id}`. The Kanban card only uses the first few.
 */
export type DrawerTabId = "updates" | "activity_log" | "files" | "info_boxes" | "dependencies" | "automations" | `item_view:${number}`;

/** One file of a Files column on the open item, listed by the drawer's Files view next to the update files. */
export type DrawerColumnFile = {
  id: string;
  file_name: string;
  url: string;
  mime_type: string;
  size_bytes: number;
  /** Small WebP copy of an uploaded image, for thumbnails. */
  thumb_url?: string | null;
  column_id: string;
  column_label: string;
  /** An external link or a Doc rather than an uploaded file: opened, never downloaded. */
  is_link: boolean;
};

/** Payload of the `item_comment_posted` broadcast, ids only (see `App\Events\ItemCommentPosted`). */
export type RemoteCommentEvent = {
  comment_id: number;
  parent_id: number | null;
  author_id: number | null;
};

/** Which composer a `@mention` picker or emoji palette is currently open for: the top-level composer, or a reply box keyed by its parent comment id. */
export type DrawerComposerTarget = "composer" | string;

export type DrawerActionFeedback = {
  tone: "success" | "error";
  message: string;
};

/** One table (group) an item can be moved into from the drawer's "Move to" menu. */
export type DrawerMoveGroupOption = {
  id: string;
  label: string;
};

/** Board-specific configuration a caller supplies to {@link useBoardItemDrawer}. Generic over the row type so any board view can reuse it. */
export type BoardItemDrawerConfig<TRow> = {
  getRowId: (row: TRow) => string;
  getRowTitle: (row: TRow) => string;
  /** Accent stripe + active-tab underline colour. Defaults to "#60943f". */
  accent_color?: string;
  current_user: BoardPersonOption;
  mentionable_people: BoardPersonOption[];
  /** Seeds a row's comment thread the first time its drawer is opened. Ignored when {@link board_id} is set. */
  getInitialComments: (row: TRow) => DrawerComment[];
  /**
   * When set, comments/replies/likes/reactions/seen-state/attachments are
   * persisted through `boardCommentsService` against this real board id
   * instead of using `getInitialComments`'s local mock data. Omit to keep a
   * board fully client-side (e.g. Client Hub).
   */
  board_id?: number;
  getInfoBoxes?: (row: TRow) => DrawerInfoBox[];
  getActivityLog?: (row: TRow) => DrawerActivityEntry[];
  /** Seeds the description textarea's initial value — omit to hide the field entirely. */
  getDescription?: (row: TRow) => string;
  /** Persists a debounced description edit — required alongside {@link getDescription} for the field to be editable rather than read-only. */
  onDescriptionChange?: (row_id: string, description: string) => void;
  /**
   * Returns the freshest copy of `row` the caller currently holds. The drawer
   * keeps the row it was opened with, so without this its title, description
   * and info boxes would go stale once an action (e.g. "Move to group")
   * changes that row in the caller's own state.
   */
  resolveRow?: (row: TRow) => TRow;
  /** The id of the table (group) `row` currently sits in, lets "Move to group" leave the current table out of its list. */
  getRowGroupId?: (row: TRow) => string;
  /** Whether `row` is a top-level item rather than a subitem. Moving and archiving are only offered for top-level items, since a subitem's group follows its parent's. Defaults to true. */
  isTopLevelRow?: (row: TRow) => boolean;
  /** Whether the viewer may edit the board. Pinning an update needs it. Defaults to true. */
  can_edit?: boolean;
  /** Items of the board a comment can link to by typing `#`. Omit to hide the reference picker. */
  reference_items?: { id: string; name: string }[];
  /**
   * Same list, built only while the drawer is open. Prefer it on large boards: the list
   * walks every item, so a closed drawer should not rebuild it each time items change.
   */
  getReferenceItems?: () => { id: string; name: string }[];
  /** Tables the "Move to group" action can move the open item into. Omit to hide that action. */
  move_group_options?: DrawerMoveGroupOption[];
  /** Moves the item into another table of the same board. Rejecting surfaces an inline error in the move dialog. */
  onMoveItemToGroup?: (row_id: string, group_id: string) => Promise<void>;
  /** Moves the item (with its subitems) into a table of another board. Omit to hide "Move to board". */
  onMoveItemToBoard?: (row_id: string, target_board_id: number, target_group_id: number) => Promise<void>;
  /** Archives the item. Omit to hide "Archive". */
  onArchiveItem?: (row_id: string) => Promise<void>;
  /** Deletes the item. Omit to hide "Delete". */
  onDeleteItem?: (row_id: string) => Promise<void>;
  /** The Dependencies tab: what the item depends on and what depends on it. Omit to hide the tab. */
  renderDependenciesTab?: (row_id: string) => ReactNode;
  /** The Automations tab: what runs on the item. Omit to hide the tab. */
  renderAutomationsTab?: (row_id: string) => ReactNode;
  /** The "Item Card" view: the item's column values as editable fields. Omit to leave that view out of "Add view". */
  renderItemCard?: (row_id: string) => ReactNode;
  /** Files stored in the item's Files columns, listed by the Files view next to the update files. */
  getColumnFiles?: (row: TRow) => DrawerColumnFile[];
};

/**
 * What the comment drawers add on top of plain threads: bookmarks, copy link
 * and quote for a comment, deep link highlighting, and the composer's
 * "Schedule send" action. Shared by the item drawer and the board
 * discussion drawer through `useCommentCollaboration`.
 */
export type CommentCollaborationApi = {
  /** Whether the viewer may pin updates. Read-only members cannot. */
  can_edit: boolean;
  /** Bookmarks a comment (or reply when `reply_id` is given) for the viewer. */
  toggleBookmark: (comment_id: string, reply_id?: string) => void;
  /** Turns "Notify me only when mentioned" on or off for an update. */
  toggleMentionsOnly: (comment_id: string) => void;
  /** Copies a direct link that opens the drawer scrolled to that comment. */
  copyCommentLink: (comment_id: string, reply_id?: string) => Promise<void>;
  /** Id of the comment whose link was just copied, for a short "Link copied" hint. */
  copied_link_id: string | null;
  /** Fills the thread's reply box with a quote of the comment, or of one of its replies. */
  quoteComment: (comment_id: string, reply_id?: string) => void;
  /** Pending quote for each reply box, keyed by the thread's comment id. */
  quote_requests: Record<string, CommentQuoteRequest>;
  /** The comment a deep link points at, kept for a few seconds so the thread can scroll to it and highlight it. */
  highlighted_comment_id: string | null;
  /** Marks an update as resolved, or reopens it. Only offered to people who can edit the board. */
  toggleResolved: (comment_id: string) => void;

  /** The viewer's own comments and replies waiting to be sent, soonest first. */
  scheduled_comments: DrawerScheduledComment[];
  /** ISO time the update in the composer will be sent at, null to post it right away. */
  composer_schedule_at: string | null;
  setComposerScheduleAt: (scheduled_at: string | null) => void;
  /** Moves a scheduled comment to a new time. */
  rescheduleComment: (comment_id: string, scheduled_at: string) => Promise<void>;
  /** Sends a scheduled comment now. */
  sendScheduledNow: (comment_id: string) => Promise<void>;
  /** Cancels a scheduled comment for good. */
  cancelScheduledComment: (comment_id: string) => Promise<void>;
};

/** Full live state + actions returned by {@link useBoardItemDrawer}. */
export type BoardItemDrawerApi<TRow> = BoardItemDrawerConfig<TRow> & {
  /** Bookmarks, copy link, quote and scheduling, see {@link CommentCollaborationApi}. */
  collaboration: CommentCollaborationApi;
  is_open: boolean;
  open_row_id: string | null;
  open_row_title: string;
  active_tab: DrawerTabId;

  openRow: (row: TRow) => void;
  close: () => void;
  setActiveTab: (tab: DrawerTabId) => void;

  comments: DrawerComment[];
  /** True while a real board's comments are being fetched (only ever set when {@link BoardItemDrawerConfig.board_id} is present). */
  comments_loading: boolean;
  /** Set when a comment/reply/like/reaction/seen/attachment request against a real board fails. */
  comments_error: string | null;
  /** How many updates other people posted since the thread was loaded, shown as the "N new updates" pill. Always 0 for mock boards. */
  pending_update_count: number;
  /** Refetches the thread and folds in everything counted by {@link pending_update_count}. */
  loadPendingUpdates: () => void;
  /** Items the composer's `#` picker offers, with their links resolved. Empty for a board that supplies none. */
  reference_items_with_links: DrawerReferenceItem[];
  /** Loads the earlier versions of an edited comment (or reply when `reply_id` is given), newest edit first. Resolves to none for a mock board. */
  loadCommentRevisions: (comment_id: string, reply_id?: string) => Promise<DrawerCommentRevision[]>;
  /** Feeds a `item_comment_posted` broadcast (see `useCommentPresence`) into the drawer. */
  onRemoteCommentPosted: (event: RemoteCommentEvent) => void;
  /** Ids of comments and replies that arrived through the pill, so the thread can badge them as new for the rest of this session. */
  fresh_comment_ids: string[];
  /** Every attachment across `comments` (top-level only), flattened for the Files tab. */
  all_attachments: DrawerAttachment[];
  /** Files in the open item's Files columns, see {@link BoardItemDrawerConfig.getColumnFiles}. */
  column_files: DrawerColumnFile[];
  info_boxes: DrawerInfoBox[];
  activity_log: DrawerActivityEntry[];

  /** Live draft (reflects unsaved keystrokes immediately; persisted on a debounce). Empty when neither {@link BoardItemDrawerConfig.getDescription} nor an open row is set. */
  description: string;
  /** True when {@link BoardItemDrawerConfig.getDescription} is configured — gates whether the drawer renders the field at all. */
  has_description: boolean;
  onDescriptionChange: (value: string) => void;

  composer_text: string;
  composer_attachments: DrawerAttachment[];
  onComposerTextChange: (value: string) => void;
  /** Where the update and reply boxes save their drafts, null on a mock board (no drafts). */
  draft_context: ComposerDraftContextValue | null;
  postComment: () => void;
  /** 0 to 1 while an update with files is uploading (screen recordings can be large), null otherwise. Posting is blocked meanwhile. */
  composer_upload_progress?: number | null;
  addComposerAttachments: (files: File[]) => void;
  removeComposerAttachment: (attachment_id: string) => void;
  /** Posts one or more files straight away as a bodiless comment — the "attach a file to this card" affordance, independent of whatever text is (or isn't) sitting in the composer. */
  postAttachments: (files: File[]) => void;
  /** True while a `postAttachments` call is in flight — lets the Files tab's dropzone disable itself and show upload feedback. */
  is_uploading_files: boolean;
  /** Set when a `postAttachments` or `deleteAttachment` request fails; shown as a dismissible banner on the Files tab. */
  files_upload_error: string | null;
  dismissFilesUploadError: () => void;
  /** Permanently deletes an item-level attachment (`attachment.can_delete` must be true) — also removes its file from storage server-side. */
  deleteAttachment: (attachment_id: string) => void;

  /** Id of the table (group) the open item currently sits in, or null when unknown. */
  current_group_id: string | null;
  /** False when the open row is a subitem, which hides the move and archive actions. */
  is_top_level_row: boolean;
  /** Outcome of a header "…" menu action that has no dialog of its own to report it in (export and copy link); shown as a dismissible banner under the drawer header. */
  item_action_feedback: DrawerActionFeedback | null;
  dismissItemActionFeedback: () => void;
  /** Downloads the open item's updates (and replies) as an .xlsx workbook. Only available on a real board, see {@link BoardItemDrawerConfig.board_id}. */
  exportUpdates: () => Promise<void>;
  /** Copies the open item's shareable `/boards/{id}/pulses/{item_id}` link to the clipboard. Only available on a real board. */
  copyItemLink: () => Promise<void>;
  /** Each resolves to whether the action succeeded, so the calling dialog can close (or stay open with an error) and the drawer can close. */
  archiveItem: () => Promise<boolean>;
  deleteItem: () => Promise<boolean>;
  moveItemToGroup: (group_id: string) => Promise<boolean>;
  moveItemToBoard: (target_board_id: number, target_group_id: number) => Promise<boolean>;

  reply_text_by_comment: Record<string, string>;
  onReplyTextChange: (comment_id: string, value: string) => void;
  postReply: (comment_id: string) => void;

  mention_target: DrawerComposerTarget | null;
  mention_matches: MentionOption[];
  /** Account teams the `@mention` picker offers as groups, also used by the edit form's own picker. */
  mention_teams: MentionTeam[];
  /** Records a picked `@mention` for the composer the picker is open in, or for `target` when given (a mention added by Reply under a reply). */
  pickMention: (option: MentionOption, target?: DrawerComposerTarget) => void;
  /** Drops ids from `target`'s draft mentions, when a tag added from pasted text is removed. */
  unpickMention: (user_ids: string[], target: DrawerComposerTarget) => void;
  /** The `@query` at the caret of `target`'s box, or null when the caret is not in one. */
  changeMentionQuery: (target: DrawerComposerTarget, query: string | null) => void;

  /** Which composer's "Notify" people-picker is currently open — separate from `mention_target`, since Notify never touches the body text. */
  notify_target: DrawerComposerTarget | null;
  toggleNotifyPicker: (target: DrawerComposerTarget) => void;
  closeNotifyPicker: () => void;
  /** People picked via "Notify" for the in-progress composer/reply draft, keyed the same way as `DrawerComposerTarget`. */
  notified_people_by_target: Record<string, BoardPersonOption[]>;
  pickNotifyPerson: (person: BoardPersonOption) => void;
  removeNotifyPerson: (target: DrawerComposerTarget, person_id: string) => void;

  emoji_palette_target: DrawerComposerTarget | null;
  toggleEmojiPalette: (target: DrawerComposerTarget) => void;
  closeEmojiPalette: () => void;
  insertEmoji: (emoji: string) => void;

  reaction_palette_id: string | null;
  toggleReactionPalette: (id: string) => void;
  closeReactionPalette: () => void;
  toggleReaction: (comment_id: string, reply_id: string | null, emoji: string) => void;

  toggleLike: (comment_id: string, reply_id?: string) => void;
  toggleSeen: (comment_id: string) => void;
  /** Toggles whether a top-level comment is pinned — pinned updates sort ahead of the rest of the thread. */
  togglePin: (comment_id: string) => void;
  /** Deletes a top-level comment, or (when `reply_id` is given) just that reply. Author-only — also enforced server-side. */
  deleteComment: (comment_id: string, reply_id?: string) => void;
  /** Takes one posted file (a video, an image) off an update. Resolves once saved, rejects (with `comments_error` set) when it fails. */
  deleteCommentAttachment?: (comment_id: string, attachment_id: string) => Promise<void>;
  /** Swaps one posted file of an update for a new one, e.g. a video recorded again. `onProgress` hears the upload, 0 to 1. */
  replaceCommentAttachment?: (comment_id: string, attachment_id: string, file: File, onProgress?: (progress: number) => void) => Promise<void>;

  /** `comment.id` while editing a top-level comment, `"commentId:replyId"` while editing a reply (mirrors `reaction_palette_key`) — null when nothing is being edited. */
  editing_key: string | null;
  /** Live draft for whichever comment/reply {@link editing_key} points at. */
  edit_draft: string;
  onEditDraftChange: (value: string) => void;
  /** Files of the update being edited: the ones it keeps, then the ones just added. Always empty while editing a reply, replies carry no files. */
  edit_attachments: DrawerAttachment[];
  /** Adds files to the update being edited, uploaded only when the edit is saved. */
  addEditAttachments: (files: File[]) => void;
  /** Takes a file off the update being edited, removed for good only when the edit is saved. */
  removeEditAttachment: (attachment_id: string) => void;
  /** Opens the inline editor for a top-level comment, or (when `reply_id` is given) a reply — seeds {@link edit_draft} from its current body. Author-only — also enforced server-side. */
  startEditingComment: (comment_id: string, reply_id?: string) => void;
  cancelEditingComment: () => void;
  /** Saves the open edit. `mentioned_user_ids` are the people `@mentioned` while editing, the API notifies the ones the update did not mention yet. */
  saveEditedComment: (mentioned_user_ids?: string[]) => void;
};

/**
 * The comment thread side both comment drawers share (the item drawer and the
 * board discussion drawer), everything `UpdatesPanel` needs to render the
 * composer and the feed. The activity log and the `#` references only exist
 * for items, so they are optional here.
 */
export type CommentFeedApi = Pick<
  BoardItemDrawerApi<unknown>,
  | "collaboration"
  | "current_user"
  | "mentionable_people"
  | "comments"
  | "comments_loading"
  | "comments_error"
  | "pending_update_count"
  | "loadPendingUpdates"
  | "fresh_comment_ids"
  | "loadCommentRevisions"
  | "composer_text"
  | "composer_attachments"
  | "onComposerTextChange"
  | "postComment"
  | "addComposerAttachments"
  | "removeComposerAttachment"
  | "reply_text_by_comment"
  | "onReplyTextChange"
  | "postReply"
  | "mention_target"
  | "mention_matches"
  | "mention_teams"
  | "pickMention"
  | "unpickMention"
  | "changeMentionQuery"
  | "notify_target"
  | "toggleNotifyPicker"
  | "closeNotifyPicker"
  | "notified_people_by_target"
  | "pickNotifyPerson"
  | "removeNotifyPerson"
  | "emoji_palette_target"
  | "toggleEmojiPalette"
  | "closeEmojiPalette"
  | "insertEmoji"
  | "reaction_palette_id"
  | "toggleReactionPalette"
  | "closeReactionPalette"
  | "toggleReaction"
  | "toggleLike"
  | "toggleSeen"
  | "togglePin"
  | "deleteComment"
  | "editing_key"
  | "edit_draft"
  | "onEditDraftChange"
  | "edit_attachments"
  | "addEditAttachments"
  | "removeEditAttachment"
  | "startEditingComment"
  | "cancelEditingComment"
  | "saveEditedComment"
> &
  Partial<Pick<BoardItemDrawerApi<unknown>, "board_id" | "activity_log" | "reference_items_with_links" | "draft_context" | "composer_upload_progress" | "deleteCommentAttachment" | "replaceCommentAttachment">>;

/** What the "Files" tab needs: every attachment of the thread plus the dropzone's upload state, shared by both comment drawers. */
export type DrawerFilesApi = Pick<
  BoardItemDrawerApi<unknown>,
  "all_attachments" | "postAttachments" | "is_uploading_files" | "files_upload_error" | "dismissFilesUploadError" | "deleteAttachment"
>;
