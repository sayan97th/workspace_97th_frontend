/**
 * API types for the board discussion drawer's real, backend-persisted
 * comment thread. Mirrors `App\Http\Resources\BoardCommentResource` under
 * `App\Http\Controllers\Board\BoardCommentController` — see
 * `@/types/board-comments.ts` for the sibling per-item comment types this
 * complements (the board discussion is scoped to the whole board, not a
 * single row).
 */

import type { CommentLikerDto, CommentReactorDto } from "@/types/board-comments";

export type BoardDiscussionCommentAuthorDto = {
  id: number;
  full_name: string;
  profile_photo_url: string | null;
} | null;

export type BoardDiscussionCommentReactionDto = {
  emoji: string;
  count: number;
  reacted_by_me: boolean;
  reactor_names: string[];
  /** Who reacted and when, oldest first. */
  reactors: CommentReactorDto[];
};

export type BoardDiscussionCommentAttachmentDto = {
  id: number;
  file_name: string;
  extension: string;
  mime_type: string;
  size_bytes: number;
  download_url: string;
};

export type BoardDiscussionCommentSeenByDto = {
  id: number;
  full_name: string;
  profile_photo_url: string | null;
  /** When this person saw the update. */
  seen_at?: string | null;
};

/** A top-level comment ("update"), or a reply when `parent_id` is set. Replies never nest further. */
export type BoardDiscussionCommentDto = {
  id: number;
  board_id: number;
  parent_id: number | null;
  author: BoardDiscussionCommentAuthorDto;
  body: string;
  created_at: string;
  is_edited: boolean;
  edited_at: string | null;
  like_count: number;
  liked_by_me: boolean;
  /** Everyone who liked it and when, oldest first. */
  likers?: CommentLikerDto[];
  view_count: number;
  seen_by_me: boolean;
  seen_by: BoardDiscussionCommentSeenByDto[];
  bookmarked_by_me: boolean;
  /** "Notify me only when mentioned" on a top-level update, always false on a reply. */
  mentions_only_by_me?: boolean;
  /** Set while the update is scheduled and not visible to anyone else yet, null once it is live. */
  scheduled_at: string | null;
  pinned: boolean;
  /** True once someone marked this update as done. Only top-level updates can be resolved. */
  is_resolved: boolean;
  resolved_at: string | null;
  resolved_by: { id: number; full_name: string } | null;
  notified_user_ids: number[];
  reactions: BoardDiscussionCommentReactionDto[];
  mentioned_user_ids: number[];
  attachments: BoardDiscussionCommentAttachmentDto[];
  replies: BoardDiscussionCommentDto[];
};

export type CreateBoardDiscussionCommentPayload = {
  body: string;
  /** Set to reply under an existing top-level comment. */
  parent_id?: number;
  mentioned_user_ids?: number[];
  /** Explicitly flagged via the composer's "Notify" action — distinct from `mentioned_user_ids`, never shown inline in the body. */
  notified_user_ids?: number[];
  attachments?: File[];
  /** ISO time to publish the update at instead of posting it now. */
  scheduled_at?: string;
};
