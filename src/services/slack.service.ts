import { apiClient } from "@/lib/api-client";
import type {
  SlackAppCredentialsDto,
  SlackAppCredentialsPayload,
  SlackAppIdentityDto,
  SlackAppKey,
  SlackAuthorizationDisplay,
  SlackChannelDto,
  SlackConnectedWorkspaceDto,
  SlackConnectionsResponse,
  SlackDiagnosticsDto,
  SlackMemberMatchResult,
  SlackNotificationTestCatalogDto,
  SlackNotificationTestResultDto,
  SlackNotificationTestTargets,
  SlackRecipientDto,
  SlackStatusDto,
  SlackWorkspaceMemberDto,
  SlackWorkspacesResponse,
} from "@/types/slack";

/**
 * Talks to the Slack controllers of the API. Both OAuth flows work the same way: ask the API
 * for the Slack URL, then open it, since a top level navigation cannot carry the JWT. With
 * `display: "tab"` Slack opens in a new tab and the API's public callback finishes on
 * `/integrations/slack/complete`, which reports back to this tab. With `"page"` the callback
 * redirects into the app with `?slack=connected` or `?slack=error`.
 */
export const slackService = {
  /** GET /api/integrations/slack */
  async getStatus(): Promise<SlackStatusDto> {
    return apiClient.get<SlackStatusDto>("/api/integrations/slack");
  },

  /**
   * GET /api/integrations/slack/channels. Every public channel plus the private channels the
   * app was invited to. `refresh` skips the API's short lived cache, for a channel just
   * created or joined in Slack.
   */
  async getChannels(refresh = false): Promise<SlackChannelDto[]> {
    const response = await apiClient.get<{ data: SlackChannelDto[] }>(`/api/integrations/slack/channels${refresh ? "?refresh=1" : ""}`);
    return response.data;
  },

  /**
   * POST /api/integrations/slack/install-url, administrators only. `return_path` is an in-app
   * path (e.g. `/boards/42?integrate=slack`) the callback sends the browser back to.
   */
  async requestInstallUrl(return_path?: string, display: SlackAuthorizationDisplay = "tab"): Promise<string> {
    const response = await apiClient.post<{ url: string }>("/api/integrations/slack/install-url", { return_path, display });
    return response.url;
  },

  /** DELETE /api/integrations/slack, administrators only. Disconnects the active workspace. */
  async disconnectWorkspace(): Promise<SlackStatusDto & { message: string }> {
    return apiClient.delete<SlackStatusDto & { message: string }>("/api/integrations/slack");
  },

  /** POST /api/integrations/slack/link-url, `return_path` works as in {@link requestInstallUrl}. */
  async requestLinkUrl(return_path?: string, display: SlackAuthorizationDisplay = "tab"): Promise<string> {
    const response = await apiClient.post<{ url: string }>("/api/integrations/slack/link-url", { return_path, display });
    return response.url;
  },

  /** GET /api/integrations/slack/connections. The caller's own Slack accounts for automations, the newest first. */
  async getConnections(): Promise<SlackConnectionsResponse> {
    return apiClient.get<SlackConnectionsResponse>("/api/integrations/slack/connections");
  },

  /** POST /api/integrations/slack/connections/url. The "Connect your Slack account" URL, `return_path` works as in {@link requestInstallUrl}. */
  async requestConnectionUrl(return_path?: string, display: SlackAuthorizationDisplay = "tab"): Promise<string> {
    const response = await apiClient.post<{ url: string }>("/api/integrations/slack/connections/url", { return_path, display });
    return response.url;
  },

  /** GET /api/integrations/slack/connections/{id}/channels. Channels of that account's workspace, `refresh` skips the API cache. */
  async getConnectionChannels(connection_id: number, refresh = false): Promise<SlackChannelDto[]> {
    const response = await apiClient.get<{ data: SlackChannelDto[] }>(`/api/integrations/slack/connections/${connection_id}/channels${refresh ? "?refresh=1" : ""}`);
    return response.data;
  },

  /** DELETE /api/integrations/slack/connections/{id}. The workspace stays connected for everyone else. */
  async deleteConnection(connection_id: number): Promise<{ message: string }> {
    return apiClient.delete<{ message: string }>(`/api/integrations/slack/connections/${connection_id}`);
  },

  /** GET /api/integrations/slack/workspaces, administrators only. The active workspace first. */
  async getWorkspaces(): Promise<SlackConnectedWorkspaceDto[]> {
    const response = await apiClient.get<{ data: SlackConnectedWorkspaceDto[] }>("/api/integrations/slack/workspaces");
    return response.data;
  },

  /** POST /api/integrations/slack/workspaces/{id}/activate, administrators only. */
  async activateWorkspace(workspace_id: number): Promise<SlackWorkspacesResponse> {
    return apiClient.post<SlackWorkspacesResponse>(`/api/integrations/slack/workspaces/${workspace_id}/activate`);
  },

  /** PATCH /api/integrations/slack/workspaces/{id}, administrators only. Per workspace settings. */
  async updateWorkspaceSettings(workspace_id: number, payload: { notify_invitations: boolean }): Promise<SlackWorkspacesResponse> {
    return apiClient.patch<SlackWorkspacesResponse>(`/api/integrations/slack/workspaces/${workspace_id}`, payload);
  },

  /** DELETE /api/integrations/slack/workspaces/{id}, administrators only. */
  async disconnectWorkspaceById(workspace_id: number): Promise<SlackWorkspacesResponse> {
    return apiClient.delete<SlackWorkspacesResponse>(`/api/integrations/slack/workspaces/${workspace_id}`);
  },

  /** POST /api/integrations/slack/match-members, administrators only. Links members by email in the active workspace. */
  async matchMembersByEmail(): Promise<SlackWorkspacesResponse & { result: SlackMemberMatchResult }> {
    return apiClient.post<SlackWorkspacesResponse & { result: SlackMemberMatchResult }>("/api/integrations/slack/match-members");
  },

  /** GET /api/integrations/slack/app, administrators only. The app in use plus every app that can be selected. */
  async getAppCredentials(): Promise<SlackAppCredentialsDto> {
    return apiClient.get<SlackAppCredentialsDto>("/api/integrations/slack/app");
  },

  /**
   * POST /api/integrations/slack/app/create, administrators only. Creates a Slack app from the
   * site's manifest with an app configuration token and saves its credentials, the token is not stored.
   */
  async createApp(configuration_token: string, label: string | null): Promise<SlackAppCredentialsDto & { message: string }> {
    return apiClient.post<SlackAppCredentialsDto & { message: string }>("/api/integrations/slack/app/create", { configuration_token, label });
  },

  /** POST /api/integrations/slack/app, administrators only. Saves another app, it is not used until selected. */
  async addAppCredentials(payload: SlackAppCredentialsPayload): Promise<SlackAppCredentialsDto & { message: string }> {
    return apiClient.post<SlackAppCredentialsDto & { message: string }>("/api/integrations/slack/app", payload);
  },

  /** PUT /api/integrations/slack/app/{id}, administrators only. */
  async updateAppCredentials(app_id: number, payload: SlackAppCredentialsPayload): Promise<SlackAppCredentialsDto & { message: string }> {
    return apiClient.put<SlackAppCredentialsDto & { message: string }>(`/api/integrations/slack/app/${app_id}`, payload);
  },

  /** DELETE /api/integrations/slack/app/{id}, administrators only. When it was in use, the app in the API .env file takes over. */
  async removeAppCredentials(app_id: number): Promise<SlackAppCredentialsDto & { message: string }> {
    return apiClient.delete<SlackAppCredentialsDto & { message: string }>(`/api/integrations/slack/app/${app_id}`);
  },

  /**
   * PUT /api/integrations/slack/app/active, administrators only. Selects the app in use, the active
   * workspace follows the app.
   */
  async selectApp(app: SlackAppKey): Promise<SlackAppCredentialsDto & { message: string }> {
    return apiClient.put<SlackAppCredentialsDto & { message: string }>("/api/integrations/slack/app/active", { app });
  },

  /** GET /api/integrations/slack/app/{key}/identity, administrators only. `refresh` skips the API cache. */
  async getAppIdentity(app: SlackAppKey, refresh = false): Promise<SlackAppIdentityDto> {
    return apiClient.get<SlackAppIdentityDto>(`/api/integrations/slack/app/${encodeURIComponent(app)}/identity${refresh ? "?refresh=1" : ""}`);
  },

  /**
   * POST /api/integrations/slack/app/{key}/rename, administrators only. Gives the app and its bot
   * the product name inside Slack, the configuration token is used once and never stored.
   */
  async renameApp(app: SlackAppKey, configuration_token: string): Promise<{ message: string; identity: SlackAppIdentityDto }> {
    return apiClient.post<{ message: string; identity: SlackAppIdentityDto }>(`/api/integrations/slack/app/${encodeURIComponent(app)}/rename`, {
      configuration_token,
    });
  },

  /** DELETE /api/integrations/slack/link */
  async unlinkMyAccount(): Promise<SlackStatusDto> {
    return apiClient.delete<SlackStatusDto & { message: string }>("/api/integrations/slack/link");
  },

  /** POST /api/integrations/slack/link/test, sends the caller a direct message. */
  async sendTestMessage(): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>("/api/integrations/slack/link/test");
  },

  /** GET /api/integrations/slack/diagnostics, administrators only. Runs every check live. */
  async runDiagnostics(): Promise<SlackDiagnosticsDto> {
    return apiClient.get<SlackDiagnosticsDto>("/api/integrations/slack/diagnostics");
  },

  /** POST /api/integrations/slack/diagnostics/channel-test, administrators only. */
  async sendChannelTestMessage(channel_id: string): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>("/api/integrations/slack/diagnostics/channel-test", { channel_id });
  },

  /** GET /api/integrations/slack/diagnostics/recipients, administrators only. Members with a linked Slack account. */
  async getNotificationRecipients(): Promise<SlackRecipientDto[]> {
    const response = await apiClient.get<{ data: SlackRecipientDto[] }>("/api/integrations/slack/diagnostics/recipients");
    return response.data;
  },

  /** POST /api/integrations/slack/diagnostics/user-test, administrators only. Sends `message` to `user_id` as a Slack direct message. */
  async sendUserTestNotification(user_id: number, message: string): Promise<{ message: string }> {
    return apiClient.post<{ message: string }>("/api/integrations/slack/diagnostics/user-test", { user_id, message });
  },

  /** GET /api/integrations/slack/diagnostics/notification-tests, administrators only. Every test of the notification test suite. */
  async getNotificationTests(): Promise<SlackNotificationTestCatalogDto> {
    return apiClient.get<SlackNotificationTestCatalogDto>("/api/integrations/slack/diagnostics/notification-tests");
  },

  /**
   * GET /api/integrations/slack/diagnostics/slack-members, administrators only. Every person in the
   * active Slack workspace, linked to the app or not. `refresh` skips the API's short lived cache.
   */
  async getSlackMembers(refresh = false): Promise<SlackWorkspaceMemberDto[]> {
    const response = await apiClient.get<{ data: SlackWorkspaceMemberDto[] }>(`/api/integrations/slack/diagnostics/slack-members${refresh ? "?refresh=1" : ""}`);
    return response.data;
  },

  /**
   * POST /api/integrations/slack/diagnostics/notification-tests/{key}, administrators only. Runs one
   * test against the real Slack workspace, a failed test still answers 200 with its result.
   */
  async runNotificationTest(key: string, targets: SlackNotificationTestTargets): Promise<SlackNotificationTestResultDto> {
    return apiClient.post<SlackNotificationTestResultDto>(`/api/integrations/slack/diagnostics/notification-tests/${encodeURIComponent(key)}`, targets);
  },
};
