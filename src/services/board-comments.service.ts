import { apiClient, type UploadProgress } from "@/lib/api-client";
import { publishItemCommentSummary } from "@/lib/item-comment-counts";
import type { BoardCommentCountsSnapshot } from "@/types/board-comment-counts";
import type { BoardItemCommentDto, CommentRevisionDto, CreateBoardItemCommentPayload, UpdateCommentPayload } from "@/types/board-comments";

/**
 * Talks to the board item drawer's comment endpoints
 * (`App\Http\Controllers\Board\BoardItemCommentController`), nested under
 * the same `boards/{board_id}/items/{item_id}` prefix as
 * {@link import("./board-content.service").boardContentService}.
 */
export const boardCommentsService = {
  /** GET /api/boards/{board_id}/items/{item_id}/comments */
  async listComments(board_id: number, item_id: number): Promise<BoardItemCommentDto[]> {
    const response = await apiClient.get<{ data: BoardItemCommentDto[] }>(
      `/api/boards/${board_id}/items/${item_id}/comments`
    );
    return response.data;
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments — multipart, body + mentions + files in one request. */
  async postComment(
    board_id: number,
    item_id: number,
    payload: CreateBoardItemCommentPayload,
    onUploadProgress?: (progress: UploadProgress) => void
  ): Promise<BoardItemCommentDto> {
    const form_data = new FormData();
    form_data.append("body", payload.body);
    if (payload.parent_id !== undefined) form_data.append("parent_id", String(payload.parent_id));
    (payload.mentioned_user_ids ?? []).forEach((user_id) => form_data.append("mentioned_user_ids[]", String(user_id)));
    (payload.notified_user_ids ?? []).forEach((user_id) => form_data.append("notified_user_ids[]", String(user_id)));
    (payload.attachments ?? []).forEach((file) => form_data.append("attachments[]", file));
    if (payload.scheduled_at) form_data.append("scheduled_at", payload.scheduled_at);

    // Files (a screen recording can weigh hundreds of MB) go through the XHR uploader so the composer can show progress.
    const endpoint = `/api/boards/${board_id}/items/${item_id}/comments`;
    const response =
      onUploadProgress && (payload.attachments?.length ?? 0) > 0
        ? await apiClient.postFormDataWithProgress<{ comment: BoardItemCommentDto; item_comments?: unknown }>(endpoint, form_data, onUploadProgress)
        : await apiClient.postFormData<{ comment: BoardItemCommentDto; item_comments?: unknown }>(endpoint, form_data);
    // The row's updates counter on the board refreshes right away, see `useBoardCommentCounts`.
    publishItemCommentSummary(board_id, response.item_comments);
    return response.comment;
  },

  /** GET /api/boards/{board_id}/items/{item_id}/updates/export, item drawer's "Export updates to Excel", downloads every update and reply as an .xlsx workbook. */
  async exportUpdates(board_id: number, item_id: number): Promise<Blob> {
    return apiClient.get<Blob>(`/api/boards/${board_id}/items/${item_id}/updates/export`, { responseType: "blob" });
  },

  /** PATCH /api/boards/{board_id}/items/{item_id}/comments/{comment_id}, the body plus any files added or taken off. */
  async updateComment(board_id: number, item_id: number, comment_id: number, payload: UpdateCommentPayload): Promise<BoardItemCommentDto> {
    // Multipart has to go as POST with `_method=PATCH`, PHP only parses uploaded files on POST.
    const form_data = new FormData();
    form_data.append("_method", "PATCH");
    form_data.append("body", payload.body);
    (payload.attachments ?? []).forEach((file) => form_data.append("attachments[]", file));
    (payload.removed_attachment_ids ?? []).forEach((attachment_id) => form_data.append("removed_attachment_ids[]", String(attachment_id)));
    (payload.mentioned_user_ids ?? []).forEach((user_id) => form_data.append("mentioned_user_ids[]", String(user_id)));

    const response = await apiClient.postFormData<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}`,
      form_data
    );
    return response.comment;
  },

  /** DELETE /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/attachments/{attachment_id}, takes one file off a posted update (its stored file is deleted too). */
  async deleteAttachment(board_id: number, item_id: number, comment_id: number, attachment_id: number): Promise<BoardItemCommentDto> {
    const response = await apiClient.delete<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/attachments/${attachment_id}`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/attachments/{attachment_id}/replace, swaps one file of a posted update, with upload progress. */
  async replaceAttachment(
    board_id: number,
    item_id: number,
    comment_id: number,
    attachment_id: number,
    file: File,
    onUploadProgress?: (progress: UploadProgress) => void
  ): Promise<BoardItemCommentDto> {
    const form_data = new FormData();
    form_data.append("file", file);
    const response = await apiClient.postFormDataWithProgress<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/attachments/${attachment_id}/replace`,
      form_data,
      onUploadProgress
    );
    return response.comment;
  },

  /** DELETE /api/boards/{board_id}/items/{item_id}/comments/{comment_id} */
  async deleteComment(board_id: number, item_id: number, comment_id: number): Promise<void> {
    const response = await apiClient.delete<{ item_comments?: unknown }>(`/api/boards/${board_id}/items/${item_id}/comments/${comment_id}`);
    publishItemCommentSummary(board_id, response?.item_comments);
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/like */
  async toggleLike(board_id: number, item_id: number, comment_id: number): Promise<BoardItemCommentDto> {
    const response = await apiClient.post<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/like`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/reactions */
  async toggleReaction(
    board_id: number,
    item_id: number,
    comment_id: number,
    emoji: string
  ): Promise<BoardItemCommentDto> {
    const response = await apiClient.post<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/reactions`,
      { emoji }
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/seen */
  async toggleSeen(board_id: number, item_id: number, comment_id: number): Promise<BoardItemCommentDto> {
    const response = await apiClient.post<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/seen`
    );
    return response.comment;
  },

  /** GET /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/revisions, earlier bodies of an edited comment, newest edit first. */
  async listRevisions(board_id: number, item_id: number, comment_id: number): Promise<CommentRevisionDto[]> {
    const response = await apiClient.get<{ data: CommentRevisionDto[] }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/revisions`
    );
    return response.data;
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/pin */
  async togglePin(board_id: number, item_id: number, comment_id: number): Promise<BoardItemCommentDto> {
    const response = await apiClient.post<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/pin`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/resolve, marks an update as resolved or reopens it. */
  async toggleResolve(board_id: number, item_id: number, comment_id: number): Promise<BoardItemCommentDto> {
    const response = await apiClient.post<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/resolve`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/restore, the "Undo" of a delete. */
  async restoreComment(board_id: number, item_id: number, comment_id: number): Promise<BoardItemCommentDto> {
    const response = await apiClient.post<{ comment: BoardItemCommentDto; item_comments?: unknown }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/restore`
    );
    publishItemCommentSummary(board_id, response.item_comments);
    return response.comment;
  },

  /** GET /api/boards/{board_id}/items/comment-counts, every row's updates counter at once, read to catch up after the socket was down. */
  async getCommentCounts(board_id: number): Promise<BoardCommentCountsSnapshot> {
    const response = await apiClient.get<{ data: BoardCommentCountsSnapshot }>(`/api/boards/${board_id}/items/comment-counts`);
    return response.data;
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/bookmark */
  async toggleBookmark(board_id: number, item_id: number, comment_id: number): Promise<BoardItemCommentDto> {
    const response = await apiClient.post<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/bookmark`
    );
    return response.comment;
  },

  /** POST /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/mentions-only, toggles "Notify me only when mentioned" on an update. */
  async toggleMentionsOnly(board_id: number, item_id: number, comment_id: number): Promise<BoardItemCommentDto> {
    const response = await apiClient.post<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/mentions-only`
    );
    return response.comment;
  },

  /** GET /api/boards/{board_id}/items/{item_id}/comments/scheduled, the viewer's own comments and replies still waiting to be sent, soonest first. */
  async listScheduled(board_id: number, item_id: number): Promise<BoardItemCommentDto[]> {
    const response = await apiClient.get<{ data: BoardItemCommentDto[] }>(
      `/api/boards/${board_id}/items/${item_id}/comments/scheduled`
    );
    return response.data;
  },

  /** PATCH /api/boards/{board_id}/items/{item_id}/comments/{comment_id}/schedule, moves a scheduled comment to a new time, or sends it now when `scheduled_at` is null. */
  async updateSchedule(board_id: number, item_id: number, comment_id: number, scheduled_at: string | null): Promise<BoardItemCommentDto> {
    const response = await apiClient.patch<{ comment: BoardItemCommentDto }>(
      `/api/boards/${board_id}/items/${item_id}/comments/${comment_id}/schedule`,
      { scheduled_at }
    );
    return response.comment;
  },
};
