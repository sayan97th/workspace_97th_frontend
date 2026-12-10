"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { bumpReaction } from "./reactionToggle";
import { downloadBlob } from "@/lib/download-blob";
import { getApiErrorMessage } from "@/lib/api-error";
import { boardCommentsService } from "@/services/board-comments.service";
import { boardItemAttachmentsService } from "@/services/board-item-attachments.service";
import { peopleService } from "@/services/people.service";
import type { BoardPersonOption } from "../toolbar/types";
import { mapAttachmentDto, mapCommentDtoToDrawerComment, mapCommentDtoToDrawerReply, mapItemAttachmentDto, mapReactionDto, mapRevisionDto, mapSeenByDto } from "./commentMapping";
import { attachmentRejectionReason, classifyAttachment, createDraftAttachment, releaseDraftAttachment } from "./drawerAttachments";
import { flipLike, updateLikeTarget, withServerLikes } from "./likeToggle";
import { buildMentionMatches, mentionOptionUserIds, type MentionOption, type MentionTeam } from "./mentionOptions";
import { useCommentCollaboration } from "./useCommentCollaboration";
import { useCommentEditAttachments } from "./useCommentEditAttachments";
import { useComposerDrafts } from "./useComposerDrafts";
import type {
  BoardItemDrawerApi,
  BoardItemDrawerConfig,
  DrawerActionFeedback,
  DrawerAttachment,
  DrawerColumnFile,
  DrawerComment,
  DrawerCommentRevision,
  DrawerComposerTarget,
  DrawerReaction,
  DrawerReferenceItem,
  DrawerReply,
  DrawerTabId,
  RemoteCommentEvent,
} from "./types";
import { scheduleFeedUnreadRefresh } from "@/hooks/feedUnreadStore";

const DEFAULT_ACCENT_COLOR = "#60943f";
const DESCRIPTION_AUTOSAVE_DELAY_MS = 800;
const ACTION_FEEDBACK_DISMISS_DELAY_MS = 3000;

const createId = () => Math.random().toString(36).slice(2, 10);

/** A rich text composer's Markdown body counts as empty when it's got no visible text and no inline image (`![alt](url)`). */
const isRichTextEmpty = (markdown: string): boolean => markdown.trim().length === 0 && !markdown.includes("![");

type ComposerAttachmentDraft = { attachment: DrawerAttachment; file: File };

/**
 * Owns all Board Item Drawer state — open/closed row, active tab, comment threads,
 * composer drafts, `@mentions`, emoji palettes, likes/reactions/seen — so any board
 * view can open a rich, commentable drawer for one of its rows with a single hook.
 * Mirrors the `useBoardToolbar` config-in/API-out pattern used across `@/components/board`.
 *
 * When `config.board_id` is set, comments are persisted through
 * {@link boardCommentsService} against the real Laravel backend; otherwise (e.g.
 * Client Hub) everything stays local, synchronous mock state exactly as before.
 */
const EMPTY_REFERENCE_ITEMS: DrawerReferenceItem[] = [];
const EMPTY_COMMENTS: DrawerComment[] = [];
const EMPTY_ATTACHMENTS: DrawerAttachment[] = [];
const EMPTY_INFO_BOXES: ReturnType<NonNullable<BoardItemDrawerConfig<unknown>["getInfoBoxes"]>> = [];
const EMPTY_ACTIVITY_LOG: ReturnType<NonNullable<BoardItemDrawerConfig<unknown>["getActivityLog"]>> = [];
const EMPTY_COLUMN_FILES: DrawerColumnFile[] = [];

export function useBoardItemDrawer<TRow>(config: BoardItemDrawerConfig<TRow>): BoardItemDrawerApi<TRow> {
  const { getRowId, getInitialComments, getInfoBoxes, getActivityLog, getDescription, board_id } = config;
  const accent_color = config.accent_color ?? DEFAULT_ACCENT_COLOR;
  const is_api_backed = board_id !== undefined;
  const can_edit = config.can_edit ?? true;

  const [open_row, setOpenRow] = useState<TRow | null>(null);
  // Board wide extras (mention teams) are only fetched once an item was opened: a dashboard
  // stacks up to 50 boards, each with its own drawer, and most of them never open one.
  const [has_opened, setHasOpened] = useState(false);
  const [active_tab, setActiveTab] = useState<DrawerTabId>("updates");
  const [comments_by_row, setCommentsByRow] = useState<Record<string, DrawerComment[]>>({});
  const [comments_loading, setCommentsLoading] = useState(false);
  // Files attached directly to the item (the "Attachments" affordance) —
  // kept separate from `comments_by_row` so uploading one never shows up as
  // a blank entry in the Comments feed. See `postAttachments` below.
  const [item_attachments_by_row, setItemAttachmentsByRow] = useState<Record<string, DrawerAttachment[]>>({});
  const [comments_error, setCommentsError] = useState<string | null>(null);
  // Ids of comments/replies other people posted while this drawer was open,
  // which drive the "N new updates" pill until the viewer loads them, and
  // (afterwards) the "New" badge kept for the rest of the session.
  const [pending_comment_ids, setPendingCommentIds] = useState<string[]>([]);
  const [fresh_comment_ids, setFreshCommentIds] = useState<string[]>([]);
  const [is_uploading_files, setIsUploadingFiles] = useState(false);
  const [files_upload_error, setFilesUploadError] = useState<string | null>(null);
  const [editing_target, setEditingTarget] = useState<{ comment_id: string; reply_id?: string } | null>(null);
  const [edit_draft, setEditDraft] = useState("");
  const edit_attachments = useCommentEditAttachments();
  const [item_action_feedback, setItemActionFeedback] = useState<DrawerActionFeedback | null>(null);
  // Account teams the `@mention` picker can offer as groups, loaded once per real board.
  const [mention_teams, setMentionTeams] = useState<MentionTeam[]>([]);

  // Local draft that wins over `getDescription(open_row)` once the viewer has
  // typed — `null` means "no unsaved edit yet, defer to the row's own value".
  // Reset to `null` on every `openRow` and flushed (skipping the debounce) on
  // `close`, mirroring `BoardDocView`'s autosave so a fast close right after
  // typing can't silently drop the last edit.
  const [description_draft, setDescriptionDraft] = useState<string | null>(null);
  const description_save_timeout_ref = useRef<ReturnType<typeof setTimeout> | null>(null);
  const description_flush_ref = useRef<() => void>(() => {});

  const [composer_text, setComposerText] = useState("");
  const [composer_attachment_drafts, setComposerAttachmentDrafts] = useState<ComposerAttachmentDraft[]>([]);
  const [composer_upload_progress, setComposerUploadProgress] = useState<number | null>(null);
  /** Empties the composer's file tray, freeing the local previews of its images and videos. */
  const clearComposerAttachments = () =>
    setComposerAttachmentDrafts((current) => {
      current.forEach((draft) => releaseDraftAttachment(draft.attachment));
      return [];
    });
  const [reply_text_by_comment, setReplyTextByComment] = useState<Record<string, string>>({});
  /** Ids of people picked via `@mention` for the in-progress composer/reply draft, keyed the same way as `DrawerComposerTarget`. */
  const [mention_ids_by_target, setMentionIdsByTarget] = useState<Record<string, string[]>>({});

  const [mention_target, setMentionTarget] = useState<DrawerComposerTarget | null>(null);
  const [mention_query, setMentionQuery] = useState("");
  const [notify_target, setNotifyTarget] = useState<DrawerComposerTarget | null>(null);
  /** Ids of people picked via "Notify" for the in-progress composer/reply draft, keyed the same way as `DrawerComposerTarget`. */
  const [notified_ids_by_target, setNotifiedIdsByTarget] = useState<Record<string, string[]>>({});
  const [emoji_palette_target, setEmojiPaletteTarget] = useState<DrawerComposerTarget | null>(null);
  const [reaction_palette_id, setReactionPaletteId] = useState<string | null>(null);

  useEffect(() => {
    if (!is_api_backed || !has_opened) return;
    let is_current = true;
    peopleService
      .listBoardTeams(board_id)
      .then((teams) => {
        if (is_current) setMentionTeams(teams.map((team) => ({ id: String(team.id), name: team.name, member_ids: team.member_ids.map(String) })));
      })
      .catch(() => {
        // Without teams the picker still offers Everyone and every person.
      });
    return () => {
      is_current = false;
    };
  }, [is_api_backed, board_id, has_opened]);

  const id_seq_ref = useRef(0);
  const nextCommentId = () => {
    id_seq_ref.current += 1;
    return `c${id_seq_ref.current}-${createId()}`;
  };

  // `open_row` is the snapshot taken when the drawer opened; everything shown
  // for the row is read from its live copy so it never goes stale mid-session.
  // Memoized: `resolveRow` walks the whole item tree (30,000+ rows on large boards), and the
  // hook renders on every keystroke in the composer.
  const resolveRow = config.resolveRow;
  const live_open_row = useMemo(() => (open_row && resolveRow ? resolveRow(open_row) : open_row), [open_row, resolveRow]);
  const open_row_id = open_row ? getRowId(open_row) : null;
  const open_row_title = live_open_row ? config.getRowTitle(live_open_row) : "";
  const current_group_id = live_open_row && config.getRowGroupId ? config.getRowGroupId(live_open_row) : null;
  const is_top_level_row = live_open_row && config.isTopLevelRow ? config.isTopLevelRow(live_open_row) : true;

  // Unsent update and reply text is kept as a draft per item, see `useComposerDrafts`.
  const drafts = useComposerDrafts({
    board_id: is_api_backed ? board_id : undefined,
    item_id: open_row_id !== null ? Number(open_row_id) : null,
    is_active: open_row !== null,
    setComposerText,
    setReplyTextByComment,
    mention_ids_by_target,
    setMentionIdsByTarget,
    notified_ids_by_target,
    setNotifiedIdsByTarget,
  });

  /**
   * The `@query` the editor found right before the caret of `target`'s box,
   * or null when the caret is not in one. Read at the caret rather than from
   * the end of the Markdown body, so the picker still opens after pasted
   * text that left bold, link or code formatting around the caret (text
   * copied from Slack) and when tagging in the middle of the draft.
   */
  const changeMentionQuery = (target: DrawerComposerTarget, query: string | null) => {
    if (query !== null) {
      setMentionTarget(target);
      setMentionQuery(query.toLowerCase());
      return;
    }
    setMentionTarget((current) => (current === target ? null : current));
  };

  const openRow = (row: TRow) => {
    description_flush_ref.current();
    const row_id = getRowId(row);
    setOpenRow(row);
    setHasOpened(true);
    setActiveTab("updates");
    setComposerText("");
    clearComposerAttachments();
    setMentionTarget(null);
    setNotifyTarget(null);
    setEmojiPaletteTarget(null);
    setReactionPaletteId(null);
    setMentionIdsByTarget({});
    setNotifiedIdsByTarget({});
    setCommentsError(null);
    setPendingCommentIds([]);
    setFreshCommentIds([]);
    setFilesUploadError(null);
    setDescriptionDraft(null);
    stopEditing();
    setItemActionFeedback(null);

    if (is_api_backed) {
      const item_id = Number(row_id);
      // Whatever was left unsent on this item comes back into its boxes.
      drafts.restoreDrafts(board_id, item_id);
      setCommentsLoading(true);
      boardCommentsService
        .listComments(board_id, item_id)
        .then((dtos) => {
          setCommentsByRow((current) => ({ ...current, [row_id]: dtos.map(mapCommentDtoToDrawerComment) }));
        })
        .catch(() => setCommentsError("Couldn't load comments. Please try again."))
        .finally(() => setCommentsLoading(false));

      boardItemAttachmentsService
        .listAttachments(board_id, item_id)
        .then((dtos) => {
          setItemAttachmentsByRow((current) => ({ ...current, [row_id]: dtos.map(mapItemAttachmentDto) }));
        })
        .catch(() => setFilesUploadError("Couldn't load attachments. Please try again."));
    } else {
      setCommentsByRow((current) =>
        current[row_id] ? current : { ...current, [row_id]: getInitialComments(row) }
      );
    }
  };

  const close = () => {
    description_flush_ref.current();
    setOpenRow(null);
    setMentionTarget(null);
    setNotifyTarget(null);
    setEmojiPaletteTarget(null);
    setReactionPaletteId(null);
    stopEditing();
  };

  const onComposerTextChange = (value: string) => {
    setComposerText(value);
    drafts.saveDraftText("composer", value);
  };

  const onReplyTextChange = (comment_id: string, value: string) => {
    setReplyTextByComment((current) => ({ ...current, [comment_id]: value }));
    drafts.saveDraftText(comment_id, value);
  };

  // Text insertion itself happens in `RichTextComposer` (via its imperative
  // ref, called by `CommentComposer`), since only the live editor instance
  // knows where the cursor actually is — this only tracks which ids the
  // in-progress draft has mentioned, for the eventual `postComment()` payload.
  const pickMention = (option: MentionOption, target?: DrawerComposerTarget) => {
    const resolved_target = target ?? mention_target;
    if (!resolved_target) return;
    const picked_ids = mentionOptionUserIds(option);
    setMentionIdsByTarget((current) => ({
      ...current,
      [resolved_target]: Array.from(new Set([...(current[resolved_target] ?? []), ...picked_ids])),
    }));
    setMentionTarget(null);
  };

  /** Drops ids from `target`'s draft mentions, when a tag added from pasted text is removed again. */
  const unpickMention = (user_ids: string[], target: DrawerComposerTarget) => {
    setMentionIdsByTarget((current) => {
      const existing = current[target] ?? [];
      const remaining = existing.filter((id) => !user_ids.includes(id));
      return remaining.length === existing.length ? current : { ...current, [target]: remaining };
    });
  };

  const toggleNotifyPicker = (target: DrawerComposerTarget) =>
    setNotifyTarget((current) => (current === target ? null : target));
  const closeNotifyPicker = () => setNotifyTarget(null);

  /** Adds `person` to the notify list for whichever composer/reply the picker is currently open for — a no-op if they're already on it. */
  const pickNotifyPerson = (person: BoardPersonOption) => {
    if (!notify_target) return;
    setNotifiedIdsByTarget((current) => {
      const existing = current[notify_target] ?? [];
      if (existing.includes(person.id)) return current;
      return { ...current, [notify_target]: [...existing, person.id] };
    });
    setNotifyTarget(null);
  };

  const removeNotifyPerson = (target: DrawerComposerTarget, person_id: string) =>
    setNotifiedIdsByTarget((current) => ({
      ...current,
      [target]: (current[target] ?? []).filter((id) => id !== person_id),
    }));

  const notified_people_by_target = useMemo(() => {
    const result: Record<string, BoardPersonOption[]> = {};
    for (const [target, ids] of Object.entries(notified_ids_by_target)) {
      result[target] = ids
        .map((id) => config.mentionable_people.find((person) => person.id === id))
        .filter((person): person is BoardPersonOption => person !== undefined);
    }
    return result;
  }, [notified_ids_by_target, config.mentionable_people]);

  const updateComments = (row_id: string, updater: (comments: DrawerComment[]) => DrawerComment[]) =>
    setCommentsByRow((current) => ({ ...current, [row_id]: updater(current[row_id] ?? []) }));

  /** Closes the inline comment editor, dropping its unsaved text and files. */
  const stopEditing = () => {
    setEditingTarget(null);
    setEditDraft("");
    edit_attachments.reset();
  };

  const postComment = () => {
    if (!open_row_id) return;
    const body = composer_text.trim();
    if (isRichTextEmpty(body) && composer_attachment_drafts.length === 0) return;
    // One upload at a time, a second click while a recording uploads must not post it twice.
    if (composer_upload_progress !== null) return;

    if (is_api_backed) {
      const item_id = Number(open_row_id);
      const mentioned_user_ids = (mention_ids_by_target.composer ?? []).map(Number);
      const notified_user_ids = (notified_ids_by_target.composer ?? []).map(Number);
      const files = composer_attachment_drafts.map((draft) => draft.file);
      const { composer_schedule_at } = collaboration;
      setCommentsError(null);
      if (files.length > 0) setComposerUploadProgress(0);
      boardCommentsService
        .postComment(
          board_id,
          item_id,
          {
            body,
            mentioned_user_ids,
            notified_user_ids,
            attachments: files,
            scheduled_at: composer_schedule_at ?? undefined,
          },
          ({ loaded, total }) => setComposerUploadProgress(total > 0 ? Math.min(loaded / total, 1) : 0)
        )
        .then((dto) => {
          // A scheduled update waits in its own list until it goes out, it is not part of the thread yet.
          if (dto.scheduled_at) addScheduledComment(dto);
          else updateComments(open_row_id, (comments) => [mapCommentDtoToDrawerComment(dto), ...comments]);
          setComposerText("");
          clearComposerAttachments();
          setMentionIdsByTarget((current) => ({ ...current, composer: [] }));
          setNotifiedIdsByTarget((current) => ({ ...current, composer: [] }));
          resetComposerExtras();
          drafts.clearDraft("composer");
        })
        .catch((error) => setCommentsError(getApiErrorMessage(error, "Couldn't post your update. Please try again.")))
        .finally(() => setComposerUploadProgress(null));
      return;
    }

    const new_comment: DrawerComment = {
      id: nextCommentId(),
      author: config.current_user,
      posted_at: "Just now",
      body,
      view_count: 1,
      liked_by_me: false,
      like_count: 0,
      seen: false,
      seen_by: [],
      attachments: composer_attachment_drafts.map((draft) => draft.attachment),
      replies: [],
      reactions: [],
    };
    updateComments(open_row_id, (comments) => [new_comment, ...comments]);
    setComposerText("");
    setComposerAttachmentDrafts([]);
    setMentionTarget(null);
  };

  const updateItemAttachments = (row_id: string, updater: (attachments: DrawerAttachment[]) => DrawerAttachment[]) =>
    setItemAttachmentsByRow((current) => ({ ...current, [row_id]: updater(current[row_id] ?? []) }));

  /**
   * Uploads `files` straight onto the item — used by the dedicated
   * Attachments affordance (Kanban's paperclip button, the Files tab's
   * dropzone), which shouldn't depend on (or interfere with) whatever the
   * viewer may currently be typing into the main composer. Persisted through
   * `boardItemAttachmentsService` (a real item-level attachment), never as a
   * comment, so it never shows up as a blank entry in the Comments feed.
   * Tracked through its own {@link is_uploading_files}/{@link files_upload_error}
   * rather than the composer's `comments_error`, since a Files-tab upload
   * can fail while the viewer is looking at a tab that never renders the
   * composer's banner.
   */
  const postAttachments = (files: File[]) => {
    if (!open_row_id || files.length === 0) return;

    if (is_api_backed) {
      const item_id = Number(open_row_id);
      setFilesUploadError(null);
      setIsUploadingFiles(true);
      boardItemAttachmentsService
        .uploadAttachments(board_id, item_id, files)
        .then((dtos) => {
          updateItemAttachments(open_row_id, (attachments) => [...dtos.map(mapItemAttachmentDto), ...attachments]);
        })
        .catch(() => setFilesUploadError("Couldn't upload one or more files. Please try again."))
        .finally(() => setIsUploadingFiles(false));
      return;
    }

    const new_attachments: DrawerAttachment[] = files.map((file) => ({
      id: createId(),
      file_name: file.name,
      ...classifyAttachment(file.name),
    }));
    updateItemAttachments(open_row_id, (attachments) => [...new_attachments, ...attachments]);
  };

  /**
   * Permanently deletes an item-level attachment (id shaped `item-{id}` by
   * {@link mapItemAttachmentDto}) — comment attachments have no per-file
   * delete route yet, so callers must gate this behind `attachment.can_delete`.
   * Optimistic, mirroring {@link deleteComment}: removes locally first, then
   * rolls back and surfaces {@link files_upload_error} if the request fails.
   */
  const deleteAttachment = (attachment_id: string) => {
    if (!open_row_id) return;
    const row_id = open_row_id;
    const previous_attachments = item_attachments_by_row[row_id] ?? [];
    updateItemAttachments(row_id, (attachments) => attachments.filter((attachment) => attachment.id !== attachment_id));

    if (!is_api_backed) return;
    const item_id = Number(row_id);
    const numeric_attachment_id = Number(attachment_id.replace(/^item-/, ""));
    setFilesUploadError(null);
    boardItemAttachmentsService
      .deleteAttachment(board_id, item_id, numeric_attachment_id)
      .catch(() => {
        setItemAttachmentsByRow((current) => ({ ...current, [row_id]: previous_attachments }));
        setFilesUploadError("Couldn't delete that file. Please try again.");
      });
  };

  const dismissFilesUploadError = () => setFilesUploadError(null);

  const addComposerAttachments = (files: File[]) => {
    if (files.length === 0) return;
    // Unsupported or oversized files are reported right away instead of failing the whole upload later.
    const rejection = files.map(attachmentRejectionReason).find((reason) => reason !== null);
    if (rejection) setCommentsError(rejection);
    const accepted = files.filter((file) => attachmentRejectionReason(file) === null);
    if (accepted.length === 0) return;
    const additions: ComposerAttachmentDraft[] = accepted.map((file) => ({ attachment: createDraftAttachment(createId(), file), file }));
    setComposerAttachmentDrafts((current) => [...current, ...additions]);
  };

  const removeComposerAttachment = (attachment_id: string) =>
    setComposerAttachmentDrafts((current) => {
      current.filter((draft) => draft.attachment.id === attachment_id).forEach((draft) => releaseDraftAttachment(draft.attachment));
      return current.filter((draft) => draft.attachment.id !== attachment_id);
    });

  const postReply = (comment_id: string) => {
    if (!open_row_id) return;
    const body = (reply_text_by_comment[comment_id] ?? "").trim();
    if (isRichTextEmpty(body)) return;

    if (is_api_backed) {
      const item_id = Number(open_row_id);
      const mentioned_user_ids = (mention_ids_by_target[comment_id] ?? []).map(Number);
      const notified_user_ids = (notified_ids_by_target[comment_id] ?? []).map(Number);
      setCommentsError(null);
      boardCommentsService
        .postComment(board_id, item_id, { body, parent_id: Number(comment_id), mentioned_user_ids, notified_user_ids })
        .then((dto) => {
          const new_reply = mapCommentDtoToDrawerReply(dto);
          updateComments(open_row_id, (comments) =>
            comments.map((comment) =>
              comment.id === comment_id ? { ...comment, replies: [...comment.replies, new_reply] } : comment
            )
          );
          setReplyTextByComment((current) => ({ ...current, [comment_id]: "" }));
          setMentionIdsByTarget((current) => ({ ...current, [comment_id]: [] }));
          setNotifiedIdsByTarget((current) => ({ ...current, [comment_id]: [] }));
          drafts.clearDraft(comment_id);
        })
        .catch(() => setCommentsError("Couldn't post your reply. Please try again."));
      return;
    }

    const new_reply: DrawerReply = {
      id: nextCommentId(),
      author: config.current_user,
      posted_at: "Just now",
      body,
      view_count: 1,
      liked_by_me: false,
      like_count: 0,
      reactions: [],
    };
    updateComments(open_row_id, (comments) =>
      comments.map((comment) =>
        comment.id === comment_id ? { ...comment, replies: [...comment.replies, new_reply] } : comment
      )
    );
    setReplyTextByComment((current) => ({ ...current, [comment_id]: "" }));
    setMentionTarget(null);
  };

  const toggleEmojiPalette = (target: DrawerComposerTarget) =>
    setEmojiPaletteTarget((current) => (current === target ? null : target));
  const closeEmojiPalette = () => setEmojiPaletteTarget(null);

  // The actual emoji insertion happens in `RichTextComposer` (via its
  // imperative ref, called by `CommentComposer`) — this only closes the
  // palette, same as `EmojiPalette`'s own `onClose` already does.
  const insertEmoji = () => setEmojiPaletteTarget(null);

  const toggleReactionPalette = (id: string) => setReactionPaletteId((current) => (current === id ? null : id));
  const closeReactionPalette = () => setReactionPaletteId(null);

  /** Applies (or reverts, by calling it again) the local reaction toggle for a comment or reply. */
  const applyReactionToggle = (row_id: string, comment_id: string, reply_id: string | null, emoji: string) =>
    updateComments(row_id, (comments) =>
      comments.map((comment) => {
        if (comment.id !== comment_id) return comment;
        if (reply_id === null) return { ...comment, reactions: bumpReaction(comment.reactions, emoji) };
        return {
          ...comment,
          replies: comment.replies.map((reply) =>
            reply.id === reply_id ? { ...reply, reactions: bumpReaction(reply.reactions, emoji) } : reply
          ),
        };
      })
    );

  /** Replaces a comment or reply's reactions with the server's authoritative list — called once a toggle request resolves, so any drift from the optimistic guess (an overlapping request, a stale retry) self-heals immediately instead of lingering until the next full reload. */
  const applyServerReactions = (row_id: string, comment_id: string, reply_id: string | null, reactions: DrawerReaction[]) =>
    updateComments(row_id, (comments) =>
      comments.map((comment) => {
        if (comment.id !== comment_id) return comment;
        if (reply_id === null) return { ...comment, reactions };
        return {
          ...comment,
          replies: comment.replies.map((reply) => (reply.id === reply_id ? { ...reply, reactions } : reply)),
        };
      })
    );

  const toggleReaction = (comment_id: string, reply_id: string | null, emoji: string) => {
    if (!open_row_id) return;
    applyReactionToggle(open_row_id, comment_id, reply_id, emoji);
    setReactionPaletteId(null);

    if (!is_api_backed) return;
    const item_id = Number(open_row_id);
    boardCommentsService
      .toggleReaction(board_id, item_id, Number(reply_id ?? comment_id), emoji)
      .then((dto) => applyServerReactions(open_row_id, comment_id, reply_id, dto.reactions.map(mapReactionDto)))
      .catch(() => {
        applyReactionToggle(open_row_id, comment_id, reply_id, emoji);
        setCommentsError("Couldn't update that reaction. Please try again.");
      });
  };

  /** Applies (or reverts, by calling it again) the local like toggle for a comment or reply. */
  const applyLikeToggle = (row_id: string, comment_id: string, reply_id?: string) =>
    updateComments(row_id, (comments) => updateLikeTarget(comments, comment_id, reply_id, (entry) => flipLike(entry, config.current_user)));

  const toggleLike = (comment_id: string, reply_id?: string) => {
    if (!open_row_id) return;
    applyLikeToggle(open_row_id, comment_id, reply_id);

    if (!is_api_backed) return;
    const item_id = Number(open_row_id);
    boardCommentsService
      .toggleLike(board_id, item_id, Number(reply_id ?? comment_id))
      .then((dto) => {
        const server = mapCommentDtoToDrawerReply(dto);
        updateComments(open_row_id, (comments) => updateLikeTarget(comments, comment_id, reply_id, withServerLikes(server)));
      })
      .catch(() => {
        applyLikeToggle(open_row_id, comment_id, reply_id);
        setCommentsError("Couldn't update that like. Please try again.");
      });
  };

  /** Removes a comment (or, when `reply_id` is given, just that reply) from local state. */
  const removeCommentLocally = (row_id: string, comment_id: string, reply_id?: string) =>
    updateComments(row_id, (comments) =>
      reply_id
        ? comments.map((comment) =>
            comment.id === comment_id
              ? { ...comment, replies: comment.replies.filter((reply) => reply.id !== reply_id) }
              : comment
          )
        : comments.filter((comment) => comment.id !== comment_id)
    );

  const deleteComment = (comment_id: string, reply_id?: string) => {
    if (!open_row_id) return;
    const row_id = open_row_id;
    const previous_comments = comments_by_row[row_id] ?? [];
    removeCommentLocally(row_id, comment_id, reply_id);

    if (!is_api_backed) return;
    const item_id = Number(row_id);
    const deleted_id = Number(reply_id ?? comment_id);
    boardCommentsService
      .deleteComment(board_id, item_id, deleted_id)
      .then(() =>
        offerUndoDelete({
          title: reply_id ? "Reply deleted" : "Update deleted",
          restore: () => boardCommentsService.restoreComment(board_id, item_id, deleted_id),
        })
      )
      .catch(() => {
        setCommentsByRow((current) => ({ ...current, [row_id]: previous_comments }));
        setCommentsError("Couldn't delete that comment. Please try again.");
      });
  };

  /**
   * Applies (or reverts, by calling it again with the prior values) an edit
   * of a comment or reply. `attachments` is only given for a top-level
   * comment, replies carry no files.
   */
  const applyCommentEdit = (
    row_id: string,
    comment_id: string,
    reply_id: string | undefined,
    body: string,
    attachments?: DrawerAttachment[],
    mentioned_user_ids?: string[]
  ) =>
    updateComments(row_id, (comments) =>
      comments.map((comment) => {
        if (comment.id !== comment_id) return comment;
        const mentions = mentioned_user_ids ? { mentioned_user_ids } : {};
        if (!reply_id) return { ...comment, body, is_edited: true, ...mentions, ...(attachments ? { attachments } : {}) };
        return {
          ...comment,
          replies: comment.replies.map((reply) => (reply.id === reply_id ? { ...reply, body, is_edited: true, ...mentions } : reply)),
        };
      })
    );

  const toProgress = (onProgress?: (progress: number) => void) => ({ loaded, total }: { loaded: number; total: number }) =>
    onProgress?.(total > 0 ? Math.min(loaded / total, 1) : 0);

  /** Takes one file off a posted update, see `BoardItemCommentController::destroyAttachment`. */
  const deleteCommentAttachment = async (comment_id: string, attachment_id: string): Promise<void> => {
    if (!open_row_id) return;
    const row_id = open_row_id;
    const comment = (comments_by_row[row_id] ?? []).find((entry) => entry.id === comment_id);
    if (!comment) return;

    if (!is_api_backed) {
      applyCommentEdit(row_id, comment_id, undefined, comment.body, comment.attachments.filter((attachment) => attachment.id !== attachment_id));
      return;
    }
    setCommentsError(null);
    try {
      const dto = await boardCommentsService.deleteAttachment(board_id, Number(row_id), Number(comment_id), Number(attachment_id));
      applyCommentEdit(row_id, comment_id, undefined, dto.body, dto.attachments.map(mapAttachmentDto));
    } catch (error) {
      setCommentsError(getApiErrorMessage(error, "Couldn't remove that file. Please try again."));
      throw error;
    }
  };

  /** Swaps one file of a posted update for a new one, see `BoardItemCommentController::replaceAttachment`. */
  const replaceCommentAttachment = async (comment_id: string, attachment_id: string, file: File, onProgress?: (progress: number) => void): Promise<void> => {
    if (!open_row_id) return;
    const rejection = attachmentRejectionReason(file);
    if (rejection) {
      setCommentsError(rejection);
      throw new Error(rejection);
    }
    const row_id = open_row_id;
    const comment = (comments_by_row[row_id] ?? []).find((entry) => entry.id === comment_id);
    if (!comment) return;

    if (!is_api_backed) {
      const replacement = createDraftAttachment(attachment_id, file);
      applyCommentEdit(row_id, comment_id, undefined, comment.body, comment.attachments.map((attachment) => (attachment.id === attachment_id ? replacement : attachment)));
      return;
    }
    setCommentsError(null);
    try {
      const dto = await boardCommentsService.replaceAttachment(board_id, Number(row_id), Number(comment_id), Number(attachment_id), file, toProgress(onProgress));
      applyCommentEdit(row_id, comment_id, undefined, dto.body, dto.attachments.map(mapAttachmentDto));
    } catch (error) {
      setCommentsError(getApiErrorMessage(error, "Couldn't replace that file. Please try again."));
      throw error;
    }
  };

  const startEditingComment = (comment_id: string, reply_id?: string) => {
    if (!open_row_id) return;
    const comment = (comments_by_row[open_row_id] ?? []).find((c) => c.id === comment_id);
    const target = reply_id ? comment?.replies.find((reply) => reply.id === reply_id) : comment;
    if (!comment || !target) return;
    setEditingTarget({ comment_id, reply_id });
    setEditDraft(target.body);
    edit_attachments.start(reply_id ? [] : comment.attachments);
  };

  const onEditDraftChange = (value: string) => setEditDraft(value);

  const cancelEditingComment = () => stopEditing();

  const saveEditedComment = (mentioned_user_ids: string[] = []) => {
    if (!open_row_id || !editing_target) return;
    const row_id = open_row_id;
    const { comment_id, reply_id } = editing_target;
    const body = edit_draft.trim();
    const { attachments, new_files, removed_attachment_ids, has_changes } = edit_attachments;
    // Like a new update, an edited one may be only files, but never nothing at all.
    if (isRichTextEmpty(body) && attachments.length === 0) return;

    // Saving the text and files unchanged is not an edit: nothing is sent and no "(edited)" marker appears.
    const current_comment = (comments_by_row[row_id] ?? []).find((comment) => comment.id === comment_id);
    const current_body = reply_id ? current_comment?.replies.find((reply) => reply.id === reply_id)?.body : current_comment?.body;
    // Bodies posted before line breaks were normalized may still carry CRLF.
    if (current_body?.replace(/\r\n/g, "\n").trim() === body && !has_changes) {
      stopEditing();
      return;
    }

    const previous_comments = comments_by_row[row_id] ?? [];
    applyCommentEdit(row_id, comment_id, reply_id, body, reply_id ? undefined : attachments);
    stopEditing();

    if (!is_api_backed) return;
    const item_id = Number(row_id);
    boardCommentsService
      .updateComment(board_id, item_id, Number(reply_id ?? comment_id), {
        body,
        attachments: new_files,
        removed_attachment_ids,
        mentioned_user_ids: mentioned_user_ids.map(Number),
      })
      .then((dto) => {
        // The server's copy carries the real ids and download links of the files just added, and everyone the body mentions now.
        const attachments = reply_id ? undefined : dto.attachments.map(mapAttachmentDto);
        applyCommentEdit(row_id, comment_id, reply_id, dto.body, attachments, dto.mentioned_user_ids.map(String));
      })
      .catch((error) => {
        setCommentsByRow((current) => ({ ...current, [row_id]: previous_comments }));
        setCommentsError(getApiErrorMessage(error, "Couldn't update that comment. Please try again."));
      });
  };

  const applySeenToggle = (row_id: string, comment_id: string) =>
    updateComments(row_id, (comments) =>
      comments.map((comment) => (comment.id === comment_id ? { ...comment, seen: !comment.seen } : comment))
    );

  const toggleSeen = (comment_id: string) => {
    if (!open_row_id) return;
    applySeenToggle(open_row_id, comment_id);

    if (!is_api_backed) return;
    const item_id = Number(open_row_id);
    boardCommentsService
      .toggleSeen(board_id, item_id, Number(comment_id))
      .then((dto) => {
        // Seen in the drawer is read in the inbox too, the top bar bubble follows.
        scheduleFeedUnreadRefresh();
        // The server's list of who has seen it, so the "seen by" popover includes the viewer right away.
        updateComments(open_row_id, (comments) =>
          comments.map((comment) =>
            comment.id === comment_id ? { ...comment, seen_by: dto.seen_by.map(mapSeenByDto), view_count: dto.view_count } : comment
          )
        );
      })
      .catch(() => {
        applySeenToggle(open_row_id, comment_id);
        setCommentsError("Couldn't update seen state. Please try again.");
      });
  };

  const applyPinToggle = (row_id: string, comment_id: string) =>
    updateComments(row_id, (comments) =>
      comments.map((comment) => (comment.id === comment_id ? { ...comment, pinned: !comment.pinned } : comment))
    );

  const togglePin = (comment_id: string) => {
    if (!open_row_id || !can_edit) return;
    applyPinToggle(open_row_id, comment_id);

    if (!is_api_backed) return;
    const item_id = Number(open_row_id);
    boardCommentsService
      .togglePin(board_id, item_id, Number(comment_id))
      .catch((error) => {
        applyPinToggle(open_row_id, comment_id);
        setCommentsError(getApiErrorMessage(error, "Couldn't update pinned state. Please try again."));
      });
  };

  /**
   * Records a comment or reply another person just posted on the open item
   * (announced by the `item_comment_posted` presence broadcast). Nothing is
   * inserted into the thread on its own, so the list never jumps under the
   * viewer: the id only feeds the "N new updates" pill, which
   * {@link loadPendingUpdates} resolves on click. Ignores the viewer's own
   * posts (already added locally) and anything the thread already shows.
   */
  const onRemoteCommentPosted = (event: RemoteCommentEvent) => {
    if (!is_api_backed || !open_row_id) return;
    if (event.author_id !== null && String(event.author_id) === config.current_user.id) return;

    const comment_id = String(event.comment_id);
    const known_ids = (comments_by_row[open_row_id] ?? []).flatMap((comment) => [
      comment.id,
      ...comment.replies.map((reply) => reply.id),
    ]);
    if (known_ids.includes(comment_id)) return;

    setPendingCommentIds((current) => (current.includes(comment_id) ? current : [...current, comment_id]));
  };

  const loadPendingUpdates = () => {
    if (!is_api_backed || !open_row_id || pending_comment_ids.length === 0) return;
    const row_id = open_row_id;
    const arrived_ids = pending_comment_ids;

    boardCommentsService
      .listComments(board_id, Number(row_id))
      .then((dtos) => {
        setCommentsByRow((current) => ({ ...current, [row_id]: dtos.map(mapCommentDtoToDrawerComment) }));
        setFreshCommentIds((current) => Array.from(new Set([...current, ...arrived_ids])));
        setPendingCommentIds((current) => current.filter((id) => !arrived_ids.includes(id)));
      })
      .catch(() => setCommentsError("Couldn't load the new updates. Please try again."));
  };

  /** The earlier versions of an edited comment, or reply when `reply_id` is given. A mock board keeps no history. */
  const loadCommentRevisions = async (comment_id: string, reply_id?: string): Promise<DrawerCommentRevision[]> => {
    if (!is_api_backed || !open_row_id) return [];
    const dtos = await boardCommentsService.listRevisions(board_id, Number(open_row_id), Number(reply_id ?? comment_id));
    return dtos.map(mapRevisionDto);
  };

  // Built only while the drawer is open: the list holds every item of the board, so a closed
  // drawer (every board on a dashboard) never pays for it when items load or change.
  const is_drawer_open = open_row !== null;
  const { reference_items, getReferenceItems } = config;
  const reference_items_with_links: DrawerReferenceItem[] = useMemo(() => {
    if (!is_api_backed || !is_drawer_open) return EMPTY_REFERENCE_ITEMS;
    const source = getReferenceItems ? getReferenceItems() : (reference_items ?? []);
    return source.map((item) => ({ ...item, href: `/boards/${board_id}/pulses/${item.id}` }));
  }, [is_api_backed, is_drawer_open, board_id, reference_items, getReferenceItems]);

  const showActionFeedback = (tone: DrawerActionFeedback["tone"], message: string) =>
    setItemActionFeedback({ tone, message });
  const dismissItemActionFeedback = () => setItemActionFeedback(null);

  // A success banner is only a confirmation, so it clears itself; an error
  // stays until dismissed (or the next action) so it can't be missed.
  useEffect(() => {
    if (item_action_feedback?.tone !== "success") return;
    const timeout_id = setTimeout(() => setItemActionFeedback(null), ACTION_FEEDBACK_DISMISS_DELAY_MS);
    return () => clearTimeout(timeout_id);
  }, [item_action_feedback]);

  const exportUpdates = async () => {
    if (!open_row_id || !is_api_backed) return;
    setItemActionFeedback(null);
    try {
      const blob = await boardCommentsService.exportUpdates(board_id, Number(open_row_id));
      const file_slug = open_row_title.replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase() || "item";
      downloadBlob(blob, `${file_slug}_updates.xlsx`);
    } catch {
      showActionFeedback("error", "Couldn't export the updates. Please try again.");
    }
  };

  const copyItemLink = async () => {
    if (!open_row_id || !is_api_backed) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/boards/${board_id}/pulses/${open_row_id}`);
      showActionFeedback("success", "Item link copied to your clipboard.");
    } catch {
      showActionFeedback("error", "Couldn't copy the item link. Please try again.");
    }
  };

  /**
   * Runs one of the caller's item-level actions (archive, delete, move) and
   * reports whether it succeeded. Deliberately silent on failure: each of
   * these is triggered from a dialog that shows its own inline error, so the
   * banner ({@link item_action_feedback}) is reserved for the dialog-less
   * export and copy-link actions.
   */
  const runItemAction = async (action: ((row_id: string) => Promise<void>) | undefined): Promise<boolean> => {
    if (!open_row_id || !action) return false;
    try {
      await action(open_row_id);
      return true;
    } catch {
      return false;
    }
  };

  const archiveItem = () => runItemAction(config.onArchiveItem);
  const deleteItem = () => runItemAction(config.onDeleteItem);
  const moveItemToGroup = (group_id: string) =>
    runItemAction(config.onMoveItemToGroup && ((row_id) => config.onMoveItemToGroup!(row_id, group_id)));
  const moveItemToBoard = (target_board_id: number, target_group_id: number) =>
    runItemAction(
      config.onMoveItemToBoard && ((row_id) => config.onMoveItemToBoard!(row_id, target_board_id, target_group_id))
    );

  const mention_matches = useMemo(
    () =>
      mention_target
        ? buildMentionMatches(config.mentionable_people, mention_query, config.current_user.id, undefined, mention_teams)
        : [],
    [mention_target, mention_query, config.mentionable_people, config.current_user.id, mention_teams]
  );

  // Same array between keystrokes, so the Updates feed and the attachment list are not rebuilt.
  const comments = (open_row_id ? comments_by_row[open_row_id] : undefined) ?? EMPTY_COMMENTS;

  /** Refetches the open item's thread, used once a scheduled update is sent so it shows up in place. */
  const reloadThread = async () => {
    if (!is_api_backed || !open_row_id) return;
    const row_id = open_row_id;
    const dtos = await boardCommentsService.listComments(board_id, Number(row_id));
    setCommentsByRow((current) => ({ ...current, [row_id]: dtos.map(mapCommentDtoToDrawerComment) }));
  };

  const { collaboration, addScheduledComment, resetComposerExtras, offerUndoDelete } = useCommentCollaboration({
    is_api_backed,
    scope_key: open_row_id,
    can_edit,
    comments,
    updateComments: (updater) => {
      if (open_row_id) updateComments(open_row_id, updater);
    },
    reloadThread,
    buildCommentPath: (comment_id) => `/boards/${board_id}/pulses/${open_row_id}?comment=${comment_id}`,
    deep_link_param: "comment",
    api: {
      listScheduled: () => boardCommentsService.listScheduled(board_id!, Number(open_row_id)),
      updateSchedule: (comment_id, scheduled_at) => boardCommentsService.updateSchedule(board_id!, Number(open_row_id), comment_id, scheduled_at),
      cancelScheduled: (comment_id) => boardCommentsService.deleteComment(board_id!, Number(open_row_id), comment_id),
      toggleBookmark: (comment_id) => boardCommentsService.toggleBookmark(board_id!, Number(open_row_id), comment_id),
      toggleMentionsOnly: (comment_id) => boardCommentsService.toggleMentionsOnly(board_id!, Number(open_row_id), comment_id),
      toggleResolve: (comment_id) => boardCommentsService.toggleResolve(board_id!, Number(open_row_id), comment_id),
    },
    onError: setCommentsError,
  });

  const item_attachments = (open_row_id ? item_attachments_by_row[open_row_id] : undefined) ?? EMPTY_ATTACHMENTS;
  const composer_attachments = useMemo(
    () => composer_attachment_drafts.map((draft) => draft.attachment),
    [composer_attachment_drafts]
  );
  // Every attachment on the item: files uploaded directly (the dedicated
  // Attachments affordance) plus files sent along with a real comment — the
  // Attachments/Files tab shows both, while `comments` itself only ever
  // holds genuinely authored updates.
  const all_attachments = useMemo(
    () => [...item_attachments, ...comments.flatMap((comment) => comment.attachments)],
    [item_attachments, comments]
  );
  // Stable between keystrokes, so the Updates feed does not merge and sort its entries again.
  const info_boxes = useMemo(
    () => (live_open_row && getInfoBoxes ? getInfoBoxes(live_open_row) : EMPTY_INFO_BOXES),
    [live_open_row, getInfoBoxes]
  );
  const activity_log = useMemo(
    () => (live_open_row && getActivityLog ? getActivityLog(live_open_row) : EMPTY_ACTIVITY_LOG),
    [live_open_row, getActivityLog]
  );
  const { getColumnFiles } = config;
  const column_files = useMemo(
    () => (live_open_row && getColumnFiles ? getColumnFiles(live_open_row) : EMPTY_COLUMN_FILES),
    [live_open_row, getColumnFiles]
  );

  const editing_key = editing_target
    ? editing_target.reply_id
      ? `${editing_target.comment_id}:${editing_target.reply_id}`
      : editing_target.comment_id
    : null;

  const has_description = getDescription !== undefined;
  const description = description_draft ?? (live_open_row && getDescription ? getDescription(live_open_row) : "");

  // Kept in a ref (rather than a plain closure passed to `setTimeout`) so
  // `openRow`/`close` can always flush whatever the *latest* pending edit
  // is, even though those functions are defined above this point in the
  // hook and can't see values computed here directly.
  description_flush_ref.current = () => {
    if (description_save_timeout_ref.current) clearTimeout(description_save_timeout_ref.current);
    if (description_draft === null || !open_row_id) return;
    config.onDescriptionChange?.(open_row_id, description_draft);
  };

  const onDescriptionChange = (value: string) => {
    setDescriptionDraft(value);
    if (description_save_timeout_ref.current) clearTimeout(description_save_timeout_ref.current);
    description_save_timeout_ref.current = setTimeout(() => {
      if (open_row_id) config.onDescriptionChange?.(open_row_id, value);
    }, DESCRIPTION_AUTOSAVE_DELAY_MS);
  };

  return {
    ...config,
    collaboration,
    accent_color,
    is_open: open_row !== null,
    open_row_id,
    open_row_title,
    active_tab,

    openRow,
    close,
    setActiveTab,

    comments,
    comments_loading,
    comments_error,
    pending_update_count: pending_comment_ids.length,
    loadPendingUpdates,
    reference_items_with_links,
    loadCommentRevisions,
    onRemoteCommentPosted,
    fresh_comment_ids,
    all_attachments,
    column_files,
    info_boxes,
    activity_log,

    description,
    has_description,
    onDescriptionChange,

    composer_text,
    composer_attachments,
    composer_upload_progress,
    onComposerTextChange,
    draft_context: drafts.draft_context,
    postComment,
    addComposerAttachments,
    removeComposerAttachment,
    postAttachments,
    is_uploading_files,
    files_upload_error,
    dismissFilesUploadError,
    deleteAttachment,

    current_group_id,
    is_top_level_row,
    item_action_feedback,
    dismissItemActionFeedback,
    exportUpdates,
    copyItemLink,
    archiveItem,
    deleteItem,
    moveItemToGroup,
    moveItemToBoard,

    reply_text_by_comment,
    onReplyTextChange,
    postReply,

    mention_target,
    mention_matches,
    mention_teams,
    pickMention,
    unpickMention,
    changeMentionQuery,

    notify_target,
    toggleNotifyPicker,
    closeNotifyPicker,
    notified_people_by_target,
    pickNotifyPerson,
    removeNotifyPerson,

    emoji_palette_target,
    toggleEmojiPalette,
    closeEmojiPalette,
    insertEmoji,

    reaction_palette_id,
    toggleReactionPalette,
    closeReactionPalette,
    toggleReaction,

    toggleLike,
    toggleSeen,
    togglePin,
    deleteComment,
    deleteCommentAttachment,
    replaceCommentAttachment,

    editing_key,
    edit_draft,
    onEditDraftChange,
    edit_attachments: edit_attachments.attachments,
    addEditAttachments: edit_attachments.add,
    removeEditAttachment: edit_attachments.remove,
    startEditingComment,
    cancelEditingComment,
    saveEditedComment,
  };
}

export default useBoardItemDrawer;
