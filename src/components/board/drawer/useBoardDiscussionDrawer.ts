"use client";
import { useEffect, useMemo, useState } from "react";
import { bumpReaction } from "./reactionToggle";
import { getApiErrorMessage } from "@/lib/api-error";
import { boardDiscussionService } from "@/services/board-discussion.service";
import { boardMuteService } from "@/services/board-mute.service";
import { peopleService } from "@/services/people.service";
import type { BoardPersonOption } from "../toolbar/types";
import { mapAttachmentDto, mapReactionDto, mapRevisionDto, mapSeenByDto } from "./commentMapping";
import { mapDiscussionCommentDtoToDrawerComment, mapDiscussionCommentDtoToDrawerReply } from "./discussionCommentMapping";
import { attachmentRejectionReason, createDraftAttachment, releaseDraftAttachment } from "./drawerAttachments";
import { flipLike, updateLikeTarget, withServerLikes } from "./likeToggle";
import { buildMentionMatches, mentionOptionUserIds, type MentionOption, type MentionTeam } from "./mentionOptions";
import { useCommentCollaboration } from "./useCommentCollaboration";
import { useCommentEditAttachments } from "./useCommentEditAttachments";
import { useComposerDrafts } from "./useComposerDrafts";
import type { ComposerDraftContextValue } from "./ComposerDraftContext";
import type {
  CommentCollaborationApi,
  DrawerAttachment,
  DrawerComment,
  DrawerCommentRevision,
  DrawerComposerTarget,
  DrawerFilesApi,
  DrawerReaction,
  RemoteCommentEvent,
} from "./types";
import { scheduleFeedUnreadRefresh } from "@/hooks/feedUnreadStore";

const createId = () => Math.random().toString(36).slice(2, 10);

/** A rich text composer's Markdown body counts as empty when it's got no visible text and no inline image (`![alt](url)`). */
const isRichTextEmpty = (markdown: string): boolean => markdown.trim().length === 0 && !markdown.includes("![");

type ComposerAttachmentDraft = { attachment: DrawerAttachment; file: File };

/** Board-specific configuration a caller supplies to {@link useBoardDiscussionDrawer}. */
export type BoardDiscussionDrawerConfig = {
  board_id: number;
  current_user: BoardPersonOption;
  mentionable_people: BoardPersonOption[];
  /** Small breadcrumb line shown under the drawer's "Board Discussion" title, e.g. "Personal · Marketing Plan". */
  breadcrumb_label: string;
  /** Server-known comment count (board.comments_count) shown on the "Board updates" badge before the drawer has ever been opened. */
  initial_comment_count?: number;
  /** Server-known unseen state (board.has_unseen_comments) — whether the badge should start out red before the drawer has ever been opened this load. */
  initial_has_unseen_comments?: boolean;
  /** Whether the viewer may edit the board, which pinning an update needs. Defaults to true. */
  can_edit?: boolean;
};

/** Tabs of the board discussion drawer, the same Updates and Files tabs the item drawer opens with. */
export type BoardDiscussionTabId = "updates" | "files";

/** Full live state + actions returned by {@link useBoardDiscussionDrawer}. */
export type BoardDiscussionDrawerApi = BoardDiscussionDrawerConfig & DrawerFilesApi & {
  /** Bookmarks, copy link, quote and scheduling, see {@link CommentCollaborationApi}. */
  collaboration: CommentCollaborationApi;
  is_open: boolean;
  open: () => void;
  close: () => void;
  /** Starts on Updates every time the drawer opens. */
  active_tab: BoardDiscussionTabId;
  setActiveTab: (tab: BoardDiscussionTabId) => void;

  comments: DrawerComment[];
  /** True while the board's discussion comments are being fetched. */
  comments_loading: boolean;
  /** Set when a comment/reply/like/reaction/seen/attachment request fails. */
  comments_error: string | null;
  /** Total updates (top-level + replies), for the header's "Board updates" badge — `initial_comment_count` until the drawer has loaded once, then derived live from `comments`. */
  comment_count: number;
  /** Whether the "Board updates" badge should read as unseen (red) rather than caught-up (gray) — true until the drawer is opened once, since opening it marks the board as viewed server-side. */
  has_unseen_comments: boolean;

  /** How many updates other people posted since the thread was loaded, shown as the "N new updates" pill. */
  pending_update_count: number;
  /** Refetches the thread and folds in everything counted by {@link pending_update_count}. */
  loadPendingUpdates: () => void;
  /** Feeds a `board_comment_posted` broadcast (see `useCommentPresence`) into the drawer. */
  onRemoteCommentPosted: (event: RemoteCommentEvent) => void;
  /** Ids of comments and replies that arrived through the pill, so the thread can badge them as new for the rest of this session. */
  fresh_comment_ids: string[];
  /** Loads the earlier versions of an edited update (or reply when `reply_id` is given), newest edit first. */
  loadCommentRevisions: (comment_id: string, reply_id?: string) => Promise<DrawerCommentRevision[]>;

  /** Whether the current user has muted this board's notifications — fetched once the drawer opens. */
  is_muted: boolean;
  toggleMute: () => void;

  composer_text: string;
  composer_attachments: DrawerAttachment[];
  onComposerTextChange: (value: string) => void;
  /** Where the update and reply boxes save their drafts, see `useComposerDrafts`. */
  draft_context: ComposerDraftContextValue | null;
  postComment: () => void;
  /** 0 to 1 while an update with files is uploading, null otherwise. */
  composer_upload_progress: number | null;
  addComposerAttachments: (files: File[]) => void;
  removeComposerAttachment: (attachment_id: string) => void;

  reply_text_by_comment: Record<string, string>;
  onReplyTextChange: (comment_id: string, value: string) => void;
  postReply: (comment_id: string) => void;

  mention_target: DrawerComposerTarget | null;
  mention_matches: MentionOption[];
  /** Account teams the `@mention` picker offers as groups, also used by the edit form's own picker. */
  mention_teams: MentionTeam[];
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

  /** `comment.id` while editing a top-level comment, `"commentId:replyId"` while editing a reply — null when nothing is being edited. */
  editing_key: string | null;
  edit_draft: string;
  onEditDraftChange: (value: string) => void;
  /** Files of the update being edited: the ones it keeps, then the ones just added. Always empty while editing a reply. */
  edit_attachments: DrawerAttachment[];
  addEditAttachments: (files: File[]) => void;
  removeEditAttachment: (attachment_id: string) => void;
  startEditingComment: (comment_id: string, reply_id?: string) => void;
  cancelEditingComment: () => void;
  /** Saves the open edit. `mentioned_user_ids` are the people `@mentioned` while editing, the API notifies the ones the update did not mention yet. */
  saveEditedComment: (mentioned_user_ids?: string[]) => void;
};

/**
 * Owns all Board Discussion Drawer state — open/closed, the board's flat
 * comment thread, composer drafts, `@mentions`, emoji palettes,
 * likes/reactions/seen — for the "Board updates" button in `BoardHeader`.
 * Mirrors {@link import("./useBoardItemDrawer").useBoardItemDrawer}'s
 * config-in/API-out shape, but without that hook's per-row concept (there's
 * exactly one thread: the whole board's), always persisted through
 * {@link boardDiscussionService} since this drawer only ever opens for a
 * real, saved board.
 */
export function useBoardDiscussionDrawer(config: BoardDiscussionDrawerConfig): BoardDiscussionDrawerApi {
  const { board_id } = config;

  const [is_open, setIsOpen] = useState(false);
  const [active_tab, setActiveTab] = useState<BoardDiscussionTabId>("updates");
  const [is_uploading_files, setIsUploadingFiles] = useState(false);
  const [files_upload_error, setFilesUploadError] = useState<string | null>(null);
  const [comments, setComments] = useState<DrawerComment[]>([]);
  const [comments_loading, setCommentsLoading] = useState(false);
  const [comments_error, setCommentsError] = useState<string | null>(null);
  /** Flips true once `listComments` has resolved at least once, so `comment_count`/`has_unseen_comments` can switch from the server-known initial values to ones derived from `comments` — that same fetch is also what marks the board as viewed server-side. */
  const [has_loaded_comments, setHasLoadedComments] = useState(false);
  const [editing_target, setEditingTarget] = useState<{ comment_id: string; reply_id?: string } | null>(null);
  const [edit_draft, setEditDraft] = useState("");
  const edit_attachments = useCommentEditAttachments();

  /** Closes the inline comment editor, dropping its unsaved text and files. */
  const stopEditing = () => {
    setEditingTarget(null);
    setEditDraft("");
    edit_attachments.reset();
  };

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
  const [is_muted, setIsMuted] = useState(false);
  // Account teams the `@mention` picker can offer as groups.
  const [mention_teams, setMentionTeams] = useState<MentionTeam[]>([]);
  // Ids other people posted while the drawer was open, which drive the "N new updates" pill until the
  // viewer loads them, and (afterwards) the "New" badge kept for the rest of the session.
  const [pending_comment_ids, setPendingCommentIds] = useState<string[]>([]);
  const [fresh_comment_ids, setFreshCommentIds] = useState<string[]>([]);

  // Unsent update and reply text is kept as a draft of the board discussion, see `useComposerDrafts`.
  const drafts = useComposerDrafts({
    board_id,
    item_id: null,
    is_active: is_open,
    setComposerText,
    setReplyTextByComment,
    mention_ids_by_target,
    setMentionIdsByTarget,
    notified_ids_by_target,
    setNotifiedIdsByTarget,
  });

  useEffect(() => {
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
  }, [board_id]);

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

  const open = () => {
    setIsOpen(true);
    setActiveTab("updates");
    setFilesUploadError(null);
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
    stopEditing();
    // Whatever was left unsent in the board discussion comes back into its boxes.
    drafts.restoreDrafts(board_id, null);

    boardMuteService
      .listMutedBoards()
      .then((muted_boards) => setIsMuted(muted_boards.some((board) => board.board_id === board_id)))
      .catch(() => {});

    setCommentsLoading(true);
    boardDiscussionService
      .listComments(board_id)
      .then((dtos) => {
        setComments(dtos.map(mapDiscussionCommentDtoToDrawerComment));
        setHasLoadedComments(true);
      })
      .catch(() => setCommentsError("Couldn't load updates. Please try again."))
      .finally(() => setCommentsLoading(false));
  };

  const close = () => {
    setIsOpen(false);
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

  const postComment = () => {
    const body = composer_text.trim();
    if (isRichTextEmpty(body) && composer_attachment_drafts.length === 0) return;
    // One upload at a time, a second click while a recording uploads must not post it twice.
    if (composer_upload_progress !== null) return;

    const mentioned_user_ids = (mention_ids_by_target.composer ?? []).map(Number);
    const notified_user_ids = (notified_ids_by_target.composer ?? []).map(Number);
    const files = composer_attachment_drafts.map((draft) => draft.file);
    setCommentsError(null);
    if (files.length > 0) setComposerUploadProgress(0);
    boardDiscussionService
      .postComment(
        board_id,
        { body, mentioned_user_ids, notified_user_ids, attachments: files, scheduled_at: collaboration.composer_schedule_at ?? undefined },
        ({ loaded, total }) => setComposerUploadProgress(total > 0 ? Math.min(loaded / total, 1) : 0)
      )
      .then((dto) => {
        // A scheduled update waits in its own list until it goes out, it is not part of the thread yet.
        if (dto.scheduled_at) addScheduledComment(dto);
        else setComments((current) => [mapDiscussionCommentDtoToDrawerComment(dto), ...current]);
        setComposerText("");
        clearComposerAttachments();
        setMentionIdsByTarget((current) => ({ ...current, composer: [] }));
        setNotifiedIdsByTarget((current) => ({ ...current, composer: [] }));
        resetComposerExtras();
        drafts.clearDraft("composer");
      })
      .catch((error) => setCommentsError(getApiErrorMessage(error, "Couldn't post your update. Please try again.")))
      .finally(() => setComposerUploadProgress(null));
  };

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

  /**
   * Shares files from the Files tab's dropzone right away, as a file only
   * update, since a board has no attachment store of its own. Kept apart from
   * the composer so whatever the viewer is typing there stays untouched, and
   * tracked through its own {@link files_upload_error} because the Files tab
   * never shows the composer's banner.
   */
  const postAttachments = (files: File[]) => {
    if (files.length === 0) return;
    setFilesUploadError(null);
    setIsUploadingFiles(true);
    boardDiscussionService
      .postComment(board_id, { body: "", attachments: files })
      .then((dto) => setComments((current) => [mapDiscussionCommentDtoToDrawerComment(dto), ...current]))
      .catch((error) => setFilesUploadError(getApiErrorMessage(error, "Couldn't upload one or more files. Please try again.")))
      .finally(() => setIsUploadingFiles(false));
  };

  // Discussion files belong to their update, which is how they are removed, so
  // no attachment is ever offered for a delete on its own (`can_delete` is never set).
  const deleteAttachment = () => {};
  const dismissFilesUploadError = () => setFilesUploadError(null);

  const postReply = (comment_id: string) => {
    const body = (reply_text_by_comment[comment_id] ?? "").trim();
    if (isRichTextEmpty(body)) return;

    const mentioned_user_ids = (mention_ids_by_target[comment_id] ?? []).map(Number);
    const notified_user_ids = (notified_ids_by_target[comment_id] ?? []).map(Number);
    setCommentsError(null);
    boardDiscussionService
      .postComment(board_id, { body, parent_id: Number(comment_id), mentioned_user_ids, notified_user_ids })
      .then((dto) => {
        const new_reply = mapDiscussionCommentDtoToDrawerReply(dto);
        setComments((current) =>
          current.map((comment) =>
            comment.id === comment_id ? { ...comment, replies: [...comment.replies, new_reply] } : comment
          )
        );
        setReplyTextByComment((current) => ({ ...current, [comment_id]: "" }));
        setMentionIdsByTarget((current) => ({ ...current, [comment_id]: [] }));
        setNotifiedIdsByTarget((current) => ({ ...current, [comment_id]: [] }));
        drafts.clearDraft(comment_id);
      })
      .catch(() => setCommentsError("Couldn't post your reply. Please try again."));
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
  const applyReactionToggle = (comment_id: string, reply_id: string | null, emoji: string) =>
    setComments((current) =>
      current.map((comment) => {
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
  const applyServerReactions = (comment_id: string, reply_id: string | null, reactions: DrawerReaction[]) =>
    setComments((current) =>
      current.map((comment) => {
        if (comment.id !== comment_id) return comment;
        if (reply_id === null) return { ...comment, reactions };
        return {
          ...comment,
          replies: comment.replies.map((reply) => (reply.id === reply_id ? { ...reply, reactions } : reply)),
        };
      })
    );

  const toggleReaction = (comment_id: string, reply_id: string | null, emoji: string) => {
    applyReactionToggle(comment_id, reply_id, emoji);
    setReactionPaletteId(null);

    boardDiscussionService
      .toggleReaction(board_id, Number(reply_id ?? comment_id), emoji)
      .then((dto) => applyServerReactions(comment_id, reply_id, dto.reactions.map(mapReactionDto)))
      .catch(() => {
        applyReactionToggle(comment_id, reply_id, emoji);
        setCommentsError("Couldn't update that reaction. Please try again.");
      });
  };

  /** Applies (or reverts, by calling it again) the local like toggle for a comment or reply. */
  const applyLikeToggle = (comment_id: string, reply_id?: string) =>
    setComments((current) => updateLikeTarget(current, comment_id, reply_id, (entry) => flipLike(entry, config.current_user)));

  const toggleLike = (comment_id: string, reply_id?: string) => {
    applyLikeToggle(comment_id, reply_id);

    boardDiscussionService
      .toggleLike(board_id, Number(reply_id ?? comment_id))
      .then((dto) => {
        const server = mapDiscussionCommentDtoToDrawerReply(dto);
        setComments((current) => updateLikeTarget(current, comment_id, reply_id, withServerLikes(server)));
      })
      .catch(() => {
        applyLikeToggle(comment_id, reply_id);
        setCommentsError("Couldn't update that like. Please try again.");
      });
  };

  /** Removes a comment (or, when `reply_id` is given, just that reply) from local state. */
  const removeCommentLocally = (comment_id: string, reply_id?: string) =>
    setComments((current) =>
      reply_id
        ? current.map((comment) =>
            comment.id === comment_id
              ? { ...comment, replies: comment.replies.filter((reply) => reply.id !== reply_id) }
              : comment
          )
        : current.filter((comment) => comment.id !== comment_id)
    );

  const deleteComment = (comment_id: string, reply_id?: string) => {
    const previous_comments = comments;
    removeCommentLocally(comment_id, reply_id);

    const deleted_id = Number(reply_id ?? comment_id);
    boardDiscussionService
      .deleteComment(board_id, deleted_id)
      .then(() =>
        offerUndoDelete({
          title: reply_id ? "Reply deleted" : "Update deleted",
          restore: () => boardDiscussionService.restoreComment(board_id, deleted_id),
        })
      )
      .catch(() => {
        setComments(previous_comments);
        setCommentsError("Couldn't delete that update. Please try again.");
      });
  };

  /**
   * Applies (or reverts, by calling it again with the prior values) an edit
   * of a comment or reply. `attachments` is only given for a top-level
   * comment, replies carry no files.
   */
  const applyCommentEdit = (
    comment_id: string,
    reply_id: string | undefined,
    body: string,
    attachments?: DrawerAttachment[],
    mentioned_user_ids?: string[]
  ) =>
    setComments((current) =>
      current.map((comment) => {
        if (comment.id !== comment_id) return comment;
        const mentions = mentioned_user_ids ? { mentioned_user_ids } : {};
        if (!reply_id) return { ...comment, body, is_edited: true, ...mentions, ...(attachments ? { attachments } : {}) };
        return {
          ...comment,
          replies: comment.replies.map((reply) => (reply.id === reply_id ? { ...reply, body, is_edited: true, ...mentions } : reply)),
        };
      })
    );

  /** Takes one file off a posted board update, see `BoardCommentController::destroyAttachment`. */
  const deleteCommentAttachment = async (comment_id: string, attachment_id: string): Promise<void> => {
    setCommentsError(null);
    try {
      const dto = await boardDiscussionService.deleteAttachment(board_id, Number(comment_id), Number(attachment_id));
      applyCommentEdit(comment_id, undefined, dto.body, dto.attachments.map(mapAttachmentDto));
    } catch (error) {
      setCommentsError(getApiErrorMessage(error, "Couldn't remove that file. Please try again."));
      throw error;
    }
  };

  /** Swaps one file of a posted board update for a new one, see `BoardCommentController::replaceAttachment`. */
  const replaceCommentAttachment = async (comment_id: string, attachment_id: string, file: File, onProgress?: (progress: number) => void): Promise<void> => {
    const rejection = attachmentRejectionReason(file);
    if (rejection) {
      setCommentsError(rejection);
      throw new Error(rejection);
    }
    setCommentsError(null);
    try {
      const dto = await boardDiscussionService.replaceAttachment(board_id, Number(comment_id), Number(attachment_id), file, ({ loaded, total }) =>
        onProgress?.(total > 0 ? Math.min(loaded / total, 1) : 0)
      );
      applyCommentEdit(comment_id, undefined, dto.body, dto.attachments.map(mapAttachmentDto));
    } catch (error) {
      setCommentsError(getApiErrorMessage(error, "Couldn't replace that file. Please try again."));
      throw error;
    }
  };

  const startEditingComment = (comment_id: string, reply_id?: string) => {
    const comment = comments.find((c) => c.id === comment_id);
    const target = reply_id ? comment?.replies.find((reply) => reply.id === reply_id) : comment;
    if (!comment || !target) return;
    setEditingTarget({ comment_id, reply_id });
    setEditDraft(target.body);
    edit_attachments.start(reply_id ? [] : comment.attachments);
  };

  const onEditDraftChange = (value: string) => setEditDraft(value);

  const cancelEditingComment = () => stopEditing();

  const saveEditedComment = (mentioned_user_ids: string[] = []) => {
    if (!editing_target) return;
    const { comment_id, reply_id } = editing_target;
    const body = edit_draft.trim();
    const { attachments, new_files, removed_attachment_ids, has_changes } = edit_attachments;
    // Like a new update, an edited one may be only files, but never nothing at all.
    if (isRichTextEmpty(body) && attachments.length === 0) return;

    // Saving the text and files unchanged is not an edit: nothing is sent and no "(edited)" marker appears.
    const current_comment = comments.find((comment) => comment.id === comment_id);
    const current_body = reply_id ? current_comment?.replies.find((reply) => reply.id === reply_id)?.body : current_comment?.body;
    // Bodies posted before line breaks were normalized may still carry CRLF.
    if (current_body?.replace(/\r\n/g, "\n").trim() === body && !has_changes) {
      stopEditing();
      return;
    }

    const previous_comments = comments;
    applyCommentEdit(comment_id, reply_id, body, reply_id ? undefined : attachments);
    stopEditing();

    boardDiscussionService
      .updateComment(board_id, Number(reply_id ?? comment_id), {
        body,
        attachments: new_files,
        removed_attachment_ids,
        mentioned_user_ids: mentioned_user_ids.map(Number),
      })
      .then((dto) => {
        // The server's copy carries the real ids and download links of the files just added, and everyone the body mentions now.
        const attachments = reply_id ? undefined : dto.attachments.map(mapAttachmentDto);
        applyCommentEdit(comment_id, reply_id, dto.body, attachments, dto.mentioned_user_ids.map(String));
      })
      .catch((error) => {
        setComments(previous_comments);
        setCommentsError(getApiErrorMessage(error, "Couldn't update that update. Please try again."));
      });
  };

  const toggleSeen = (comment_id: string) => {
    setComments((current) =>
      current.map((comment) => (comment.id === comment_id ? { ...comment, seen: !comment.seen } : comment))
    );

    boardDiscussionService
      .toggleSeen(board_id, Number(comment_id))
      .then((dto) => {
        // Seen in the drawer is read in the inbox too, the top bar bubble follows.
        scheduleFeedUnreadRefresh();
        // The server's list of who has seen it, so the "seen by" popover includes the viewer right away.
        setComments((current) =>
          current.map((comment) =>
            comment.id === comment_id ? { ...comment, seen_by: dto.seen_by.map(mapSeenByDto), view_count: dto.view_count } : comment
          )
        );
      })
      .catch(() => {
        setComments((current) =>
          current.map((comment) => (comment.id === comment_id ? { ...comment, seen: !comment.seen } : comment))
        );
        setCommentsError("Couldn't update seen state. Please try again.");
      });
  };

  const toggleMute = () => {
    const next_muted = !is_muted;
    setIsMuted(next_muted);
    const request = next_muted ? boardMuteService.muteBoard(board_id) : boardMuteService.unmuteBoard(board_id);
    request.catch(() => {
      setIsMuted(!next_muted);
      setCommentsError("Couldn't update mute state. Please try again.");
    });
  };

  const applyPinToggle = (comment_id: string) =>
    setComments((current) =>
      current.map((comment) => (comment.id === comment_id ? { ...comment, pinned: !comment.pinned } : comment))
    );

  const togglePin = (comment_id: string) => {
    if (!(config.can_edit ?? true)) return;
    applyPinToggle(comment_id);

    boardDiscussionService.togglePin(board_id, Number(comment_id)).catch((error) => {
      applyPinToggle(comment_id);
      setCommentsError(getApiErrorMessage(error, "Couldn't update pinned state. Please try again."));
    });
  };

  const mention_matches = useMemo(
    () =>
      mention_target
        ? buildMentionMatches(config.mentionable_people, mention_query, config.current_user.id, undefined, mention_teams)
        : [],
    [mention_target, mention_query, config.mentionable_people, config.current_user.id, mention_teams]
  );

  /**
   * Records an update or reply another person just posted in this discussion
   * (announced by the `board_comment_posted` presence broadcast). Nothing is
   * inserted into the thread on its own, so the list never jumps under the
   * viewer: the id only feeds the "N new updates" pill, which
   * {@link loadPendingUpdates} resolves on click. Ignores the viewer's own
   * posts (already added locally) and anything the thread already shows.
   */
  const onRemoteCommentPosted = (event: RemoteCommentEvent) => {
    if (!is_open) return;
    if (event.author_id !== null && String(event.author_id) === config.current_user.id) return;

    const comment_id = String(event.comment_id);
    const known_ids = comments.flatMap((comment) => [comment.id, ...comment.replies.map((reply) => reply.id)]);
    if (known_ids.includes(comment_id)) return;

    setPendingCommentIds((current) => (current.includes(comment_id) ? current : [...current, comment_id]));
  };

  const loadPendingUpdates = () => {
    if (pending_comment_ids.length === 0) return;
    const arrived_ids = pending_comment_ids;

    boardDiscussionService
      .listComments(board_id)
      .then((dtos) => {
        setComments(dtos.map(mapDiscussionCommentDtoToDrawerComment));
        setFreshCommentIds((current) => Array.from(new Set([...current, ...arrived_ids])));
        setPendingCommentIds((current) => current.filter((id) => !arrived_ids.includes(id)));
      })
      .catch(() => setCommentsError("Couldn't load the new updates. Please try again."));
  };

  /** The earlier versions of an edited update, or reply when `reply_id` is given. */
  const loadCommentRevisions = async (comment_id: string, reply_id?: string): Promise<DrawerCommentRevision[]> => {
    const dtos = await boardDiscussionService.listRevisions(board_id, Number(reply_id ?? comment_id));
    return dtos.map(mapRevisionDto);
  };

  const { collaboration, addScheduledComment, resetComposerExtras, offerUndoDelete } = useCommentCollaboration({
    is_api_backed: true,
    scope_key: is_open ? String(board_id) : null,
    can_edit: config.can_edit ?? true,
    comments,
    updateComments: setComments,
    reloadThread: async () => {
      const dtos = await boardDiscussionService.listComments(board_id);
      setComments(dtos.map(mapDiscussionCommentDtoToDrawerComment));
    },
    buildCommentPath: (comment_id) => `/boards/${board_id}?update=${comment_id}`,
    deep_link_param: "update",
    api: {
      listScheduled: () => boardDiscussionService.listScheduled(board_id),
      updateSchedule: (comment_id, scheduled_at) => boardDiscussionService.updateSchedule(board_id, comment_id, scheduled_at),
      cancelScheduled: (comment_id) => boardDiscussionService.deleteComment(board_id, comment_id),
      toggleBookmark: (comment_id) => boardDiscussionService.toggleBookmark(board_id, comment_id),
      toggleMentionsOnly: (comment_id) => boardDiscussionService.toggleMentionsOnly(board_id, comment_id),
      toggleResolve: (comment_id) => boardDiscussionService.toggleResolve(board_id, comment_id),
    },
    onError: setCommentsError,
  });

  const composer_attachments = useMemo(
    () => composer_attachment_drafts.map((draft) => draft.attachment),
    [composer_attachment_drafts]
  );

  const editing_key = editing_target
    ? editing_target.reply_id
      ? `${editing_target.comment_id}:${editing_target.reply_id}`
      : editing_target.comment_id
    : null;

  // Every file shared in the discussion, for the Files tab.
  const all_attachments = useMemo(() => comments.flatMap((comment) => comment.attachments), [comments]);

  const comment_count = has_loaded_comments
    ? comments.reduce((total, comment) => total + 1 + comment.replies.length, 0)
    : config.initial_comment_count ?? 0;
  const has_unseen_comments = has_loaded_comments ? false : config.initial_has_unseen_comments ?? false;

  return {
    ...config,
    collaboration,
    is_open,
    open,
    close,
    active_tab,
    setActiveTab,

    comments,
    comments_loading,
    comments_error,
    comment_count,
    has_unseen_comments,
    pending_update_count: pending_comment_ids.length,
    loadPendingUpdates,
    onRemoteCommentPosted,
    fresh_comment_ids,
    loadCommentRevisions,
    is_muted,
    toggleMute,

    composer_text,
    composer_attachments,
    composer_upload_progress,
    onComposerTextChange,
    draft_context: drafts.draft_context,
    postComment,
    addComposerAttachments,
    removeComposerAttachment,

    all_attachments,
    postAttachments,
    is_uploading_files,
    files_upload_error,
    dismissFilesUploadError,
    deleteAttachment,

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

export default useBoardDiscussionDrawer;
