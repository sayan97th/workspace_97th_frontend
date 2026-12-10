import { apiClient } from "@/lib/api-client";
import type { BoardItemViewDto, BoardItemViewKind } from "@/types/board-item-views";

/** The item drawer's added views (`/api/boards/{id}/item-views`), shared by every item of the board. */
export const boardItemViewsService = {
  /** GET /api/boards/{id}/item-views, in tab order. */
  async list(board_id: number): Promise<BoardItemViewDto[]> {
    const response = await apiClient.get<{ data: BoardItemViewDto[] }>(`/api/boards/${board_id}/item-views`);
    return response.data;
  },

  /** POST /api/boards/{id}/item-views, "Add view". The API names the tab after its kind when no label is sent. */
  async create(board_id: number, kind: BoardItemViewKind, label?: string): Promise<BoardItemViewDto> {
    const response = await apiClient.post<{ data: BoardItemViewDto }>(`/api/boards/${board_id}/item-views`, { kind, label });
    return response.data;
  },

  /** PATCH /api/boards/{id}/item-views/{view_id}, renames the tab. */
  async rename(board_id: number, view_id: number, label: string): Promise<BoardItemViewDto> {
    const response = await apiClient.patch<{ data: BoardItemViewDto }>(`/api/boards/${board_id}/item-views/${view_id}`, { label });
    return response.data;
  },

  /** DELETE /api/boards/{id}/item-views/{view_id} */
  async remove(board_id: number, view_id: number): Promise<void> {
    await apiClient.delete(`/api/boards/${board_id}/item-views/${view_id}`);
  },
};
