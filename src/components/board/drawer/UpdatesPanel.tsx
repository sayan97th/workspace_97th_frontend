"use client";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { UpdatesTabIcon } from "@/icons/drawer-icons";
import { PinIcon } from "@/icons/board-icons";
import PersonAvatar from "../PersonAvatar";
import { CommentCollaborationProvider } from "./CommentCollaborationContext";
import CommentComposer from "./CommentComposer";
import { ComposerDraftProvider } from "./ComposerDraftContext";
import CommentFilterBar from "./CommentFilterBar";
import { commentAuthors, countActiveCommentFilters, countResolvedComments, default_comment_filters, filterComments, sortComments, type CommentFilters, type CommentSortOrder } from "./commentFilters";
import CommentPresenceIndicator from "./CommentPresenceIndicator";
import CommentThread from "./CommentThread";
import ScheduledCommentsPanel from "./ScheduledCommentsPanel";
import { CommentAttachmentActionsProvider, type CommentAttachmentActions } from "./media/CommentAttachmentActionsContext";
import type { CommentFeedApi, DrawerActivityEntry, DrawerComment } from "./types";
import { useCommentSortOrder } from "./useCommentSortOrder";
import { useProgressiveCount } from "./useProgressiveCount";
import type { CommentPresenceUser } from "./useCommentPresence";
import "./board-drawer.css";

export type UpdatesPanelProps = {
  /** The item drawer or the board discussion drawer, anything that owns a comment thread. */
  drawer: CommentFeedApi;
  presence?: { presence_users: CommentPresenceUser[]; typing_names: string[]; whisperTyping: () => void };
  /** False when the host already shows who is viewing (the item drawer header), so only the typing line remains here. */
  show_viewers?: boolean;
  /**
   * True to render the composer as the first block of the scrolling feed, so it
   * scrolls up out of the way while reading older updates (monday's item
   * drawer). False keeps it pinned above the feed.
   */
  composer_scrolls_with_feed?: boolean;
  /** Where the viewer's sort choice is remembered, one key per kind of thread. */
  sort_storage_key?: string;
  /** Order shown until the viewer picks one. Newest first, like monday, so a new update lands at the top under any pinned ones. */
  default_sort_order?: CommentSortOrder;
  /** Empty state copy, shown while the thread has no updates at all. */
  empty_title?: string;
  empty_text?: string;
  /** Identifies the thread shown (the open item id): a new one starts from the first page of updates. */
  feed_key?: string | null;
  /** False when the host shows the item history in its own Activity Log view, so the feed only holds updates, like monday. */
  show_activity?: boolean;
};

/** Skips whispering "typing" on every single keystroke — one whisper per this interval is plenty for the indicator's purpose. */
const TYPING_WHISPER_THROTTLE_MS = 2000;

/** Updates and history entries rendered at first, then added as the viewer scrolls. */
const FEED_PAGE_SIZE = 20;

const EMPTY_ACTIVITY: DrawerActivityEntry[] = [];

type FeedEntry =
  | { kind: "comment"; sort_key: number; comment: DrawerComment }
  | { kind: "activity"; sort_key: number; entry: DrawerActivityEntry };

/** Parses `posted_at_iso`/`occurred_at_iso` into a sort key, most-recent last — mock/demo data with no raw timestamp sorts as "now" (the end of the feed), matching its "Just now" display text. */
function sortKeyOf(iso: string | undefined): number {
  if (!iso) return Date.now();
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

/** The drawer's default "Updates" tab: the new-update composer, plus every comment thread interleaved chronologically with the item's activity log (column/status changes, moves, archives, ...), which folds what used to be a separate "Activity Log" tab into this single feed. Pinned comments render in their own section above the chronological feed. A quiet Search | Filter line above the composer narrows the threads (and hides the activity log, which has nothing to match) while any filter is on. */
function UpdatesPanel({
  drawer,
  presence,
  show_viewers = true,
  composer_scrolls_with_feed = false,
  sort_storage_key = "item-drawer",
  default_sort_order = "newest",
  empty_title = "No updates yet for this item",
  empty_text = "Be the first one to update about progress, mention someone or upload files to share with your team members.",
  feed_key = null,
  show_activity = true,
}: UpdatesPanelProps) {
  const last_whisper_at_ref = useRef(0);
  const scroll_area_ref = useRef<HTMLDivElement>(null);
  const [filters, setFilters] = useState<CommentFilters>(default_comment_filters);
  const updateFilters = useCallback((patch: Partial<CommentFilters>) => setFilters((previous) => ({ ...previous, ...patch })), []);
  const clearFilters = useCallback(() => setFilters(default_comment_filters), []);
  const is_filtering = countActiveCommentFilters(filters) > 0;
  const visible_comments = useMemo(
    () => filterComments(drawer.comments, filters, drawer.current_user.id),
    [drawer.comments, filters, drawer.current_user.id]
  );
  const authors = useMemo(() => commentAuthors(drawer.comments), [drawer.comments]);
  // Lets the author of an update replace or delete its posted images and videos, see `CommentMediaAttachments`.
  const { deleteCommentAttachment, replaceCommentAttachment, deleteComment } = drawer;
  const attachment_actions = useMemo<CommentAttachmentActions | null>(
    () =>
      deleteCommentAttachment && replaceCommentAttachment
        ? {
            current_user_id: drawer.current_user.id,
            deleteAttachment: deleteCommentAttachment,
            replaceAttachment: replaceCommentAttachment,
            deleteComment: (comment_id) => deleteComment(comment_id),
          }
        : null,
    [deleteCommentAttachment, replaceCommentAttachment, deleteComment, drawer.current_user.id]
  );
  const resolved_count = useMemo(() => countResolvedComments(drawer.comments), [drawer.comments]);
  // The viewer's sort choice is remembered in this browser, per kind of thread.
  const { sort_order, setSortOrder } = useCommentSortOrder(sort_storage_key, default_sort_order);

  // Freshly loaded updates land at the end the thread grows from, the bottom
  // when it reads oldest first and the top when newest first: after loading
  // them, bring that end into view.
  const showPendingUpdates = () => {
    drawer.loadPendingUpdates();
    requestAnimationFrame(() =>
      scroll_area_ref.current?.scrollTo({ top: sort_order === "newest" ? 0 : scroll_area_ref.current.scrollHeight, behavior: "smooth" })
    );
  };
  // A new update lands at the top while reading newest first, so bring the top
  // into view in case the viewer had scrolled down through older updates.
  const postUpdate = () => {
    drawer.postComment();
    if (sort_order === "newest") scroll_area_ref.current?.scrollTo({ top: 0, behavior: "smooth" });
  };
  const handleComposerChange = (value: string) => {
    drawer.onComposerTextChange(value);
    const now = Date.now();
    if (presence && now - last_whisper_at_ref.current > TYPING_WHISPER_THROTTLE_MS) {
      last_whisper_at_ref.current = now;
      presence.whisperTyping();
    }
  };

  // Scheduling and the per-comment extras only exist for a real, saved item.
  const collaboration = drawer.collaboration;
  const is_api_backed = drawer.board_id !== undefined;

  const pinned_comments = useMemo(
    () => sortComments(visible_comments.filter((comment) => comment.pinned), sort_order),
    [visible_comments, sort_order]
  );

  const activity_log = (show_activity ? drawer.activity_log : undefined) ?? EMPTY_ACTIVITY;
  const is_empty = !drawer.comments_loading && !drawer.comments_error && drawer.comments.length === 0 && activity_log.length === 0;

  // Merged and sorted once per change of the thread, not on every keystroke in the composer.
  const feed = useMemo<FeedEntry[]>(
    () =>
      [
        ...visible_comments
          .filter((comment) => !comment.pinned)
          .map((comment): FeedEntry => ({ kind: "comment", sort_key: sortKeyOf(comment.posted_at_iso), comment })),
        ...(is_filtering ? [] : activity_log).map((entry): FeedEntry => ({ kind: "activity", sort_key: sortKeyOf(entry.occurred_at_iso), entry })),
      ].sort((a, b) => (sort_order === "newest" ? b.sort_key - a.sort_key : a.sort_key - b.sort_key)),
    [visible_comments, activity_log, is_filtering, sort_order]
  );

  // Long threads render a page at a time as the viewer scrolls (newest first, the default).
  // Oldest first renders everything: new updates land at its far end. A deep linked update
  // further down is always rendered, so it can be scrolled to and highlighted.
  const highlighted_comment_id = drawer.collaboration?.highlighted_comment_id ?? null;
  const highlighted_index = useMemo(
    () =>
      highlighted_comment_id
        ? feed.findIndex(
            (entry) =>
              entry.kind === "comment" &&
              (entry.comment.id === highlighted_comment_id || entry.comment.replies.some((reply) => reply.id === highlighted_comment_id))
          )
        : -1,
    [feed, highlighted_comment_id]
  );
  const { visible_count, has_more, attachSentinel } = useProgressiveCount({
    total: feed.length,
    page_size: FEED_PAGE_SIZE,
    root_selector: ".board-drawer__scroll",
    reset_key: `${feed_key ?? ""}:${sort_order}:${is_filtering}`,
    min_count: highlighted_index + 1,
    is_enabled: sort_order === "newest",
  });
  const shown_feed = has_more ? feed.slice(0, visible_count) : feed;

  const renderThread = (comment: DrawerComment) => (
    <CommentThread
      key={comment.id}
      comment={comment}
      current_user={drawer.current_user}
      onToggleLike={drawer.toggleLike}
      onToggleSeen={drawer.toggleSeen}
      onTogglePin={drawer.togglePin}
      onDeleteComment={drawer.deleteComment}
      editing_key={drawer.editing_key}
      edit_draft={drawer.edit_draft}
      onEditDraftChange={drawer.onEditDraftChange}
      onStartEditing={drawer.startEditingComment}
      onCancelEditing={drawer.cancelEditingComment}
      onSaveEditing={drawer.saveEditedComment}
      edit_attachments={drawer.edit_attachments}
      onAddEditAttachments={drawer.addEditAttachments}
      onRemoveEditAttachment={drawer.removeEditAttachment}
      reaction_palette_id={drawer.reaction_palette_id}
      onToggleReactionPalette={drawer.toggleReactionPalette}
      onCloseReactionPalette={drawer.closeReactionPalette}
      onToggleReaction={drawer.toggleReaction}
      reply_value={drawer.reply_text_by_comment[comment.id] ?? ""}
      onReplyChange={(value) => drawer.onReplyTextChange(comment.id, value)}
      onPostReply={() => drawer.postReply(comment.id)}
      mention_target={drawer.mention_target}
      mention_matches={drawer.mention_matches}
      onPickMention={drawer.pickMention}
      onUnpickMention={drawer.unpickMention}
      onMentionQueryChange={drawer.changeMentionQuery}
      mentionable_people={drawer.mentionable_people}
      mention_teams={drawer.mention_teams}
      fresh_comment_ids={drawer.fresh_comment_ids}
      notify_target={drawer.notify_target}
      onToggleNotifyPicker={drawer.toggleNotifyPicker}
      onCloseNotifyPicker={drawer.closeNotifyPicker}
      onPickNotifyPerson={drawer.pickNotifyPerson}
      notified_people={drawer.notified_people_by_target[comment.id] ?? []}
      onRemoveNotifyPerson={drawer.removeNotifyPerson}
      emoji_palette_target={drawer.emoji_palette_target}
      onToggleEmojiPalette={drawer.toggleEmojiPalette}
      onCloseEmojiPalette={drawer.closeEmojiPalette}
      onInsertEmoji={drawer.insertEmoji}
      onLoadRevisions={drawer.loadCommentRevisions}
      reference_items={drawer.reference_items_with_links}
    />
  );

  // Live "N new updates" pill: sticks to the edge the newest updates land on once
  // loaded, the top when the thread reads newest first and the bottom otherwise.
  const is_newest_first = sort_order === "newest";
  const pending_updates_pill = (
    <div
      role="status"
      aria-live="polite"
      className={`sticky z-[3] flex justify-center ${is_newest_first ? "top-2 mb-1" : "bottom-2 mt-3"}`}
    >
      {drawer.pending_update_count > 0 && (
        <button type="button" onClick={showPendingUpdates} className={`board-drawer__pill ${is_newest_first ? "mt-2" : ""}`}>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path
              d={is_newest_first ? "M6 10V2m0 0L2.5 5.5M6 2l3.5 3.5" : "M6 2v8m0 0L2.5 6.5M6 10l3.5-3.5"}
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {drawer.pending_update_count} new {drawer.pending_update_count === 1 ? "update" : "updates"}
        </button>
      )}
    </div>
  );

  const composer_area = (
    <div className="board-drawer__composer-area">
      {drawer.comments.length > 0 && (
        <CommentFilterBar
          filters={filters}
          onChange={updateFilters}
          onClear={clearFilters}
          authors={authors}
          visible_count={visible_comments.length}
          total_count={drawer.comments.length}
          resolved_count={resolved_count}
          sort_order={sort_order}
          onSortChange={setSortOrder}
        />
      )}
      <CommentComposer
        target="composer"
        value={drawer.composer_text}
        onChange={handleComposerChange}
        onSubmit={postUpdate}
        placeholder="Write an update and mention others with @"
        submit_label="Update"
        variant="update"
        mention_target={drawer.mention_target}
        mention_matches={drawer.mention_matches}
        onPickMention={drawer.pickMention}
        onUnpickMention={drawer.unpickMention}
        onMentionQueryChange={drawer.changeMentionQuery}
        mentionable_people={drawer.mentionable_people}
        notify_target={drawer.notify_target}
        onToggleNotifyPicker={drawer.toggleNotifyPicker}
        onCloseNotifyPicker={drawer.closeNotifyPicker}
        onPickNotifyPerson={drawer.pickNotifyPerson}
        notified_people={drawer.notified_people_by_target.composer ?? []}
        onRemoveNotifyPerson={(person_id) => drawer.removeNotifyPerson("composer", person_id)}
        emoji_palette_target={drawer.emoji_palette_target}
        onToggleEmojiPalette={drawer.toggleEmojiPalette}
        onCloseEmojiPalette={drawer.closeEmojiPalette}
        onInsertEmoji={drawer.insertEmoji}
        attachments={drawer.composer_attachments}
        onAddFiles={drawer.addComposerAttachments}
        onRemoveAttachment={drawer.removeComposerAttachment}
        upload_progress={drawer.composer_upload_progress ?? null}
        reference_items={drawer.reference_items_with_links}
        schedule_at={collaboration.composer_schedule_at}
        onScheduleChange={is_api_backed ? collaboration.setComposerScheduleAt : undefined}
      />
      {is_api_backed && (
        <ScheduledCommentsPanel
          scheduled_comments={collaboration.scheduled_comments}
          onReschedule={collaboration.rescheduleComment}
          onSendNow={collaboration.sendScheduledNow}
          onCancel={collaboration.cancelScheduledComment}
        />
      )}
      {presence && (
        <CommentPresenceIndicator
          presence_users={show_viewers ? presence.presence_users : []}
          typing_names={presence.typing_names}
        />
      )}
    </div>
  );

  return (
    <ComposerDraftProvider value={drawer.draft_context}>
    <CommentAttachmentActionsProvider value={attachment_actions}>
    <div className="board-drawer__panel">
      {!composer_scrolls_with_feed && composer_area}

      <CommentCollaborationProvider value={collaboration} enabled={is_api_backed}>
      <div
        ref={scroll_area_ref}
        className="shell-scrollbar board-drawer__scroll"
        data-with-composer={composer_scrolls_with_feed ? "" : undefined}
      >
        {composer_scrolls_with_feed && composer_area}

        {sort_order === "newest" && pending_updates_pill}

        {drawer.comments_error && (
          <div role="alert" className="board-drawer__error">
            {drawer.comments_error}
          </div>
        )}

        {drawer.comments_loading && drawer.comments.length === 0 && <div className="board-drawer__status-text">Loading updates...</div>}

        {is_empty && (
          <div className="board-drawer__empty">
            <span className="board-drawer__empty-icon">
              <UpdatesTabIcon size={26} />
            </span>
            <h3 className="board-drawer__empty-title">{empty_title}</h3>
            <p className="board-drawer__empty-text">{empty_text}</p>
          </div>
        )}

        {is_filtering && visible_comments.length === 0 && drawer.comments.length > 0 && (
          <div className="board-drawer__status-text">No updates match these filters.</div>
        )}

        {pinned_comments.length > 0 && (
          <div className="mb-2">
            <div className="board-drawer__section-label">
              <PinIcon size={12} />
              Pinned
            </div>
            {pinned_comments.map(renderThread)}
          </div>
        )}

        {shown_feed.map((entry) =>
          entry.kind === "activity" ? (
            <div key={`activity-${entry.entry.id}`} className="board-drawer__activity">
              <PersonAvatar
                person={entry.entry.actor}
                size={22}
                style={{ boxShadow: `0 0 0 2px ${entry.entry.accent_color}` }}
              />
              <div className="board-drawer__activity-text">
                <span className="board-drawer__activity-actor">{entry.entry.actor.name}</span> {entry.entry.verb}
              </div>
              <div className="board-drawer__activity-time">{entry.entry.occurred_at}</div>
            </div>
          ) : (
            renderThread(entry.comment)
          )
        )}

        {has_more && <div ref={attachSentinel} className="board-drawer__feed-sentinel" aria-hidden="true" />}

        {sort_order === "oldest" && pending_updates_pill}
      </div>
      </CommentCollaborationProvider>
    </div>
    </CommentAttachmentActionsProvider>
    </ComposerDraftProvider>
  );
}

export default UpdatesPanel;
