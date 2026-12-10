import { apiClient, persistSession } from "@/lib/api-client";
import { createRequestCache } from "@/lib/request-cache";
import type { AuthResponse } from "@/types/auth";
import type {
  AcceptBoardInvitationPayload,
  AddBoardCollaboratorsResult,
  BoardAccessEntry,
  BoardAccessRoster,
  BoardInvitationPreview,
  BoardMember,
  InviteBoardViewersResult,
} from "@/types/board-invitation";

/**
 * Requests for one board's members in flight at the same moment share one answer. Nothing is
 * reused once it settled: a board asks again right after an invite and must see the new people.
 */
const board_members_cache = createRequestCache<BoardMember[]>(0);

/**
 * Talks to the Laravel board-invitation endpoints, granting view access to a
 * single board rather than a whole workspace. The "manage" calls go through
 * the shared {@link apiClient} like every other authenticated service; the
 * preview/accept/decline calls hit public `auth/board-invitations/*` routes
 * since the invitee may not have a session yet.
 */
export const boardInvitationService = {
  /** GET /api/boards/{id}/invitations — the "Invite to this board" dialog's roster (owners, collaborators, pending invites). */
  async listAccess(board_id: number): Promise<BoardAccessEntry[]> {
    const response = await apiClient.get<{ data: BoardAccessEntry[] }>(`/api/boards/${board_id}/invitations`);
    return response.data;
  },

  /**
   * GET /api/boards/{id}/invitations, the whole response: the people given access plus
   * `workspace_access`, everyone who sees the board through its workspace.
   */
  async listRoster(board_id: number): Promise<BoardAccessRoster> {
    return apiClient.get<BoardAccessRoster>(`/api/boards/${board_id}/invitations`);
  },

  /**
   * GET /api/boards/{id}/members, the people added to the board. The only ones its People,
   * mention and Notify pickers offer, the API refuses everyone else too.
   */
  async listMembers(board_id: number): Promise<BoardMember[]> {
    // The dashboard's People filter and the board itself ask at the same time: one request.
    const members = await board_members_cache.get(String(board_id), async () => {
      const response = await apiClient.get<{ data: BoardMember[] }>(`/api/boards/${board_id}/members`);
      return response.data;
    });
    return [...members];
  },

  /** POST /api/boards/{id}/invitations — invite one or more emails to view the board. */
  async inviteViewers(board_id: number, emails: string[], message?: string): Promise<InviteBoardViewersResult> {
    return apiClient.post<InviteBoardViewersResult>(`/api/boards/${board_id}/invitations`, {
      emails,
      message: message || undefined,
    });
  },

  /** POST /api/boards/{id}/collaborators, gives existing workspace members access right away (no email). */
  async addCollaborators(board_id: number, user_ids: number[]): Promise<AddBoardCollaboratorsResult> {
    return apiClient.post<AddBoardCollaboratorsResult>(`/api/boards/${board_id}/collaborators`, { user_ids });
  },

  /** DELETE /api/boards/{id}/invitations/{invitation_id} — revokes a still-pending invitation. */
  async revokeInvitation(board_id: number, invitation_id: number): Promise<{ message: string }> {
    return apiClient.delete<{ message: string }>(`/api/boards/${board_id}/invitations/${invitation_id}`);
  },

  /** DELETE /api/boards/{id}/collaborators/{user_id} — removes a collaborator's explicit board access. */
  async removeCollaborator(board_id: number, user_id: number): Promise<{ message: string }> {
    return apiClient.delete<{ message: string }>(`/api/boards/${board_id}/collaborators/${user_id}`);
  },

  /** GET /api/auth/board-invitations/{code} — preview before accepting/declining. */
  async previewInvitation(code: string): Promise<BoardInvitationPreview> {
    return apiClient.get<BoardInvitationPreview>(`/api/auth/board-invitations/${code}`);
  },

  /**
   * POST /api/auth/board-invitations/{code}/accept — creates or
   * authenticates the invitee's account, grants them view access to the
   * board, and starts a session.
   */
  async acceptInvitation(code: string, payload: AcceptBoardInvitationPayload): Promise<AuthResponse> {
    const data = await apiClient.post<AuthResponse>(`/api/auth/board-invitations/${code}/accept`, payload);
    persistSession(data);
    return data;
  },

  /** POST /api/auth/board-invitations/{code}/decline */
  async declineInvitation(code: string): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>(`/api/auth/board-invitations/${code}/decline`);
  },
};
