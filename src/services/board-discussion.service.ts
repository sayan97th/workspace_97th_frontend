import { apiClient, type UploadProgress } from "@/lib/api-client";
import type { CommentRevisionDto, UpdateCommentPayload } from "@/types/board-comments";
import type { BoardDiscussionCommentDto, CreateBoardDiscussionCommentPayload } from "@/types/board-discussion";

/**
 * Talks to the board discussion drawer's comment endpoints
 * (`App\Http\Controllers\Board\BoardCommentController`), nested under
 * `boards/{board_id}` — the board-wide sibling of
 * {@link import("./board-comments.service").boardCommentsService}, which is
 * scoped to a single item instead of the whole board.
 */
export const boardDiscussionService = {
  /** GET /api/boards/{board_id}/comments */
  async listComments(board_id: number): Promise<BoardDiscussionCommentDto[]> {
    const response = await apiClient.get<{ data: BoardDiscussionCommentDto[] }>(
      `/api/boards/${board_id}/comments`
    );
    return response.data;
  },

  /** POST /api/boards/{board_id}/comments — multipart, body + mentions + files in one request. */
  async postComment(
    board_id: number,
    payload: CreateBoardDiscussionCommentPayload,
    onUploadProgress?: (progress: UploadProgress) => void
  ): Promise<BoardDiscussionCommentDto> {
    const form_data = new FormData();
    form_data.append("body", payload.body);
    if (payload.parent_id !== undefined) form_data.append("parent_id", String(payload.parent_id));
    (payload.mentioned_user_ids ?? []).forEach((user_id) => form_data.append("mentioned_user_ids[]", String(user_id)));
    (payload.notified_user_ids ?? []).forEach((user_id) => form_data.append("notified_user_ids[]", String(user_id)));
    (payload.attachments ?? []).forEach((file) => form_data.append("attachments[]", file));
    if (payload.scheduled_at) form_data.append("scheduled_at", payload.scheduled_at);

    // Files (a screen recording can weigh hundreds of MB) go through the XHR uploader so the composer can show progress.
    const endpoint = `/api/boards/${board_id}/comments`;
    const response =
      onUploadProgress && (payload.attachments?.length ?? 0) > 0
        ? await apiClient.postFormDataWithProgress<{ comment: BoardDiscussionCommentDto }>(endpoint, form_data, onUploadProgress)
        : await apiClient.postFormData<{ comment: BoardDiscussionCommentDto }>(endpoint, form_data);
    return response.comment;
  },

  /** DELETE /api/boards/{board_id}/comments/{comment_id}/attachments/{attachment_id}, takes one file off a posted board update. */
  async deleteAttachment(board_id: number, comment_id: number, attachment_id: number): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.delete<{ comment: BoardDiscussionCommentDto }>(`/api/boards/${board_id}/comments/${comment_id}/attachments/${attachment_id}`);
    return response.comment;
  },

  /** POST /api/boards/{board_id}/comments/{comment_id}/attachments/{attachment_id}/replace, swaps one file of a posted board update. */
  async replaceAttachment(
    board_id: number,
    comment_id: number,
    attachment_id: number,
    file: File,
    onUploadProgress?: (progress: UploadProgress) => void
  ): Promise<BoardDiscussionCommentDto> {
    const form_data = new FormData();
    form_data.append("file", file);
    const response = await apiClient.postFormDataWithProgress<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}/attachments/${attachment_id}/replace`,
      form_data,
      onUploadProgress
    );
    return response.comment;
  },

  /** GET /api/boards/{board_id}/comments/{comment_id}/revisions, earlier bodies of an edited update, newest edit first. */
  async listRevisions(board_id: number, comment_id: number): Promise<CommentRevisionDto[]> {
    const response = await apiClient.get<{ data: CommentRevisionDto[] }>(
      `/api/boards/${board_id}/comments/${comment_id}/revisions`
    );
    return response.data;
  },

  /** PATCH /api/boards/{board_id}/comments/{comment_id}, the body plus any files added or taken off. */
  async updateComment(board_id: number, comment_id: number, payload: UpdateCommentPayload): Promise<BoardDiscussionCommentDto> {
    // Multipart has to go as POST with `_method=PATCH`, PHP only parses uploaded files on POST.
    const form_data = new FormData();
    form_data.append("_method", "PATCH");
    form_data.append("body", payload.body);
    (payload.attachments ?? []).forEach((file) => form_data.append("attachments[]", file));
    (payload.removed_attachment_ids ?? []).forEach((attachment_id) => form_data.append("removed_attachment_ids[]", String(attachment_id)));
    (payload.mentioned_user_ids ?? []).forEach((user_id) => form_data.append("mentioned_user_ids[]", String(user_id)));

    const response = await apiClient.postFormData<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}`,
      form_data
    );
    return response.comment;
  },

  /** DELETE /api/boards/{board_id}/comments/{comment_id} */
  async deleteComment(board_id: number, comment_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/comments/${comment_id}`);
  },

  /** POST /api/boards/{board_id}/comments/{comment_id}/like */
  async toggleLike(board_id: number, comment_id: number): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.post<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}/like`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/comments/{comment_id}/reactions */
  async toggleReaction(board_id: number, comment_id: number, emoji: string): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.post<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}/reactions`,
      { emoji }
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/comments/{comment_id}/seen */
  async toggleSeen(board_id: number, comment_id: number): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.post<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}/seen`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/comments/{comment_id}/pin */
  async togglePin(board_id: number, comment_id: number): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.post<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}/pin`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/comments/{comment_id}/resolve, marks an update as resolved or reopens it. */
  async toggleResolve(board_id: number, comment_id: number): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.post<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}/resolve`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/comments/{comment_id}/restore, the "Undo" of a delete. */
  async restoreComment(board_id: number, comment_id: number): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.post<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}/restore`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/comments/{comment_id}/bookmark */
  async toggleBookmark(board_id: number, comment_id: number): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.post<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}/bookmark`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/comments/{comment_id}/mentions-only, toggles "Notify me only when mentioned" on an update. */
  async toggleMentionsOnly(board_id: number, comment_id: number): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.post<{ comment: BoardDiscussionCommentDto }>(`/api/boards/${board_id}/comments/${comment_id}/mentions-only`);
    return response.comment;
  },

  /** GET /api/boards/{board_id}/comments/scheduled, the viewer's own updates and replies still waiting to be sent, soonest first. */
  async listScheduled(board_id: number): Promise<BoardDiscussionCommentDto[]> {
    const response = await apiClient.get<{ data: BoardDiscussionCommentDto[] }>(`/api/boards/${board_id}/comments/scheduled`);
    return response.data;
  },

  /** PATCH /api/boards/{board_id}/comments/{comment_id}/schedule, moves a scheduled update to a new time, or sends it now when `scheduled_at` is null. */
  async updateSchedule(board_id: number, comment_id: number, scheduled_at: string | null): Promise<BoardDiscussionCommentDto> {
    const response = await apiClient.patch<{ comment: BoardDiscussionCommentDto }>(
      `/api/boards/${board_id}/comments/${comment_id}/schedule`,
      { scheduled_at }
    );
    return response.comment;
  },
};
