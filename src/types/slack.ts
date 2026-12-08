/**
 * API types for the Slack integration, mirrors the payloads of
 * `App\Http\Controllers\Integration\SlackIntegrationController`.
 */

export type SlackWorkspaceDto = {
  id: number;
  team_id: string;
  team_name: string;
  /** The workspace's own address, such as `https://97thfloor.slack.com/`, null when Slack did not report it. */
  team_url: string | null;
  connected_at: string | null;
  /** Full name of the administrator who installed the app. */
  connected_by: string | null;
  linked_members_count: number;
};

/**
 * The Slack account the signed in user's direct messages go to: their link in the active workspace,
 * or in a Slack workspace they set up for themselves from My Profile > Integrations.
 */
export type SlackUserLinkDto = {
  slack_user_id: string;
  slack_display_name: string | null;
  linked_at: string | null;
  /** Workspace of the link, older API answers omit these. */
  team_id?: string;
  team_name?: string;
  team_url?: string | null;
  /** False when the link is in the member's own workspace instead of the account's active one. */
  is_active_workspace?: boolean;
};

/**
 * Which Slack page "Connect my Slack" opens. `sign_in` is Slack's "Sign in with Slack", `authorize`
 * is the "Add to Slack" approval page, used when the site has no HTTPS redirect URL. Mirrors
 * `SlackService::LINK_METHOD_*` on the API.
 */
export type SlackLinkMethod = "sign_in" | "authorize";

/**
 * Where the Slack app in use comes from: `environment` is the app set in the API .env file (97th
 * Floor), `database` is one of the apps saved in Administration > Integrations > Slack.
 */
export type SlackCredentialsSource = "environment" | "database" | "none";

/** Key of a Slack app: `environment` for the app in the API .env file, a saved app's id otherwise. */
export type SlackAppKey = string;

/** Whether Slack shows an app and its bot with the product name. */
export type SlackAppIdentityState = "up_to_date" | "outdated" | "not_installed" | "unknown";

/**
 * GET /api/integrations/slack/app/{key}/identity. How Slack itself names the app (profile,
 * install screen) and its bot (sender of every message), read from a workspace it is installed in.
 */
export type SlackAppIdentityDto = {
  app_key: SlackAppKey;
  app_id: string | null;
  expected_name: string;
  workspace_name: string | null;
  app_name: string | null;
  bot_name: string | null;
  bot_username: string | null;
  state: SlackAppIdentityState;
  /** False when Slack never told the app id, renaming needs it. */
  can_rename: boolean;
  error: string | null;
  checked_at: string;
};

export type SlackStatusDto = {
  /** Whether a Slack app is in use, the one in the API .env file or a saved one. */
  is_configured: boolean;
  is_connected: boolean;
  /** True until the Slack app is set up and a workspace is connected, "Connect my Slack" cannot work before that. */
  needs_setup?: boolean;
  /** Frontend path of the Slack setup page, Administration > Integrations > Slack. */
  setup_path?: string;
  /** True only while no Slack app is in use, the one part of the setup that needs an administrator. */
  needs_app_setup?: boolean;
  /** Frontend path where any member sets up Slack for their own account, My Profile > Integrations. */
  personal_setup_path?: string;
  /** Whether the signed in user may set up Slack for their own account (app in use and the integrations permission). */
  can_connect_account?: boolean;
  /** How many Slack accounts the signed in user connected themselves. */
  connections_count?: number;
  /** Whether the current user may connect, switch or disconnect workspaces (admin and account owner). */
  can_manage: boolean;
  /** Whether the current user may set up the Slack app itself, a one time setting (admin and account owner). */
  can_configure_app: boolean;
  /** Which Slack page "Connect my Slack" opens, older API answers omit it. */
  link_method?: SlackLinkMethod;
  credentials_source: SlackCredentialsSource;
  /** Name of the Slack app in use. */
  app_name?: string | null;
  /** How many Slack workspaces are connected, only one of them is active. */
  workspaces_count: number;
  /** The active workspace, the one notifications and automations use. */
  workspace: SlackWorkspaceDto | null;
  current_user_link: SlackUserLinkDto | null;
};

export type SlackChannelDto = {
  id: string;
  name: string;
  is_private: boolean;
};

/** What the backend redirects the browser back with after a Slack OAuth round trip (`?slack=...&reason=...`). */
export type SlackCallbackResult = "connected" | "error";

/**
 * Which OAuth flow finished: installing the app into a workspace, a member linking their own account
 * for notifications, or a member connecting their Slack account for automations.
 */
export type SlackAuthorizationPurpose = "install" | "link" | "connect";

/** How a Slack authorization is opened, `tab` keeps the workspace open in the original tab. */
export type SlackAuthorizationDisplay = "tab" | "page";

/** What the completion tab tells the tab that started a Slack authorization. */
export type SlackAuthorizationMessage = {
  type: "slack_authorization_complete";
  result: SlackCallbackResult;
  purpose: SlackAuthorizationPurpose | null;
  reason: string | null;
  workspace: string | null;
  matched: number | null;
  /** The account a "connect" flow just connected, so the Automations center can select it. */
  connection_id?: number | null;
};

/**
 * One of the signed in user's own Slack accounts, connected from the Automations center. Slack
 * channel automations made with it post through its workspace, from `GET /api/integrations/slack/connections`.
 */
export type SlackConnectionDto = {
  id: number;
  team_id: string;
  team_name: string;
  team_url: string | null;
  slack_user_id: string | null;
  /** The Slack member's name, null when the app cannot read profiles. */
  slack_user_name: string | null;
  /** Whether this is the account wide active workspace, the one notifications use. */
  is_active_workspace: boolean;
  connected_at: string | null;
  /** How many automations post through this account. */
  automations_count: number;
};

export type SlackConnectionsResponse = {
  data: SlackConnectionDto[];
  /** Whether the Slack app was set up in Administration, nothing can be connected before. */
  is_configured: boolean;
  /** Whether the caller may connect another account (the app is set up and they may use integrations). */
  can_connect: boolean;
};

/** One connected Slack workspace, from `GET /api/integrations/slack/workspaces`. */
export type SlackConnectedWorkspaceDto = {
  id: number;
  team_id: string;
  team_name: string;
  team_url: string | null;
  is_active: boolean;
  connected_at: string | null;
  updated_at: string | null;
  connected_by: string | null;
  linked_members_count: number;
  /** Bot scopes this workspace was installed without, "Reconnect" grants them. */
  missing_scopes: string[];
  /** Workspace and board invitations also go out as a Slack direct message. */
  notify_invitations: boolean;
  /** Whether the app can find invitees by email (`users:read.email`), otherwise only linked members get them. */
  can_lookup_by_email: boolean;
  /** Which Slack app installed it, null when it matches no known app. */
  app?: { key: SlackAppKey; name: string } | null;
};

/** Answer of the workspace actions: a message, the refreshed status and the refreshed list. */
export type SlackWorkspacesResponse = SlackStatusDto & {
  message: string;
  workspaces: SlackConnectedWorkspaceDto[];
};

export type SlackMemberMatchResult = {
  matched: number;
  already_linked: number;
  unmatched: number;
};

/** `GET /api/integrations/slack/app`. Secrets are never returned, only their last four characters. */
/** One Slack app that can be selected, the one in the API .env file or a saved one. */
export type SlackAppOptionDto = {
  key: SlackAppKey;
  /** Null for the app in the API .env file. */
  id: number | null;
  source: Exclude<SlackCredentialsSource, "none">;
  name: string;
  label: string | null;
  is_configured: boolean;
  is_active: boolean;
  /** False for the app in the API .env file, it is changed on the server only. */
  is_editable: boolean;
  app_id: string | null;
  app_settings_url: string | null;
  client_id: string | null;
  client_secret_hint: string | null;
  signing_secret_hint: string | null;
  has_verification_token: boolean;
  redirect_uri: string;
  redirect_uri_override: string | null;
  updated_at: string | null;
  updated_by: string | null;
};

/** The Slack app in use (top level fields) plus every app that can be selected. */
export type SlackAppCredentialsDto = {
  source: SlackCredentialsSource;
  /** Key of the app in use, null when none is set up. */
  active_key: SlackAppKey | null;
  is_configured: boolean;
  app_name: string | null;
  /** Slack app id of the app in use, links below go to that app in Slack. */
  app_id: string | null;
  app_settings_url: string | null;
  /** Where public distribution is turned on, needed to add the app to more than one workspace. */
  distribution_url: string | null;
  /** Whether Slack can reach the events URL, false for a local API. */
  can_receive_events: boolean;
  client_id: string | null;
  client_secret_hint: string | null;
  signing_secret_hint: string | null;
  redirect_uri: string;
  redirect_uri_override: string | null;
  default_redirect_uri: string;
  events_url: string;
  bot_scopes: string[];
  user_scopes: string[];
  updated_at: string | null;
  updated_by: string | null;
  /** A Slack app manifest, pasted into "Create New App > From an app manifest". */
  manifest: Record<string, unknown>;
  /** The app in the API .env file first, then the saved apps in the order they were added. */
  apps: SlackAppOptionDto[];
};

/** Body of `POST /api/integrations/slack/app` and `PUT /api/integrations/slack/app/{id}`, a blank secret keeps the saved one. */
export type SlackAppCredentialsPayload = {
  label: string;
  client_id: string;
  client_secret?: string | null;
  signing_secret?: string | null;
  redirect_uri?: string | null;
};

export type SlackDiagnosticStatus = "passed" | "warning" | "failed" | "skipped";

/** One live check run by `App\Services\Slack\SlackDiagnosticsService`. */
export type SlackDiagnosticCheckDto = {
  key: string;
  label: string;
  status: SlackDiagnosticStatus;
  detail: string;
};

/** Values an administrator copies into the Slack app settings, never includes a secret. */
export type SlackAppSetupDto = {
  client_id: string | null;
  credentials_source?: SlackCredentialsSource;
  /** Name of the Slack app in use, null when none is set up. */
  app_name?: string | null;
  /** How "Connect my Slack" opens Slack with the current redirect URL. */
  link_method?: SlackLinkMethod;
  redirect_uri: string;
  events_url: string;
  bot_scopes: string[];
  user_scopes: string[];
};

export type SlackDiagnosticsDto = {
  ran_at: string;
  summary: Record<SlackDiagnosticStatus, number>;
  app: SlackAppSetupDto;
  checks: SlackDiagnosticCheckDto[];
};

/** A member who linked their Slack account and can receive a direct message, from the diagnostics recipients endpoint. */
export type SlackRecipientDto = {
  user_id: number;
  full_name: string;
  email: string;
  profile_photo_url: string | null;
  slack_user_id: string;
  slack_display_name: string | null;
};

/** Mirrors `SlackUserTestRequest::MESSAGE_MAX_LENGTH` on the API. */
export const SLACK_TEST_MESSAGE_MAX_LENGTH = 1000;

/** Groups of the Slack notification test suite, in the order the page shows them. */
export type SlackNotificationTestCategory = "connection" | "notifications" | "direct_messages" | "channels" | "events";

/**
 * What a notification test sends to: nothing, a linked member, a channel, a channel about a member,
 * or any person in the Slack workspace with a custom message.
 */
export type SlackNotificationTestTarget = "none" | "user" | "channel" | "user_and_channel" | "slack_member";

/** One test of `App\Enums\SlackNotificationTest`, as the catalog endpoint describes it. */
export type SlackNotificationTestDto = {
  key: string;
  label: string;
  description: string;
  category: SlackNotificationTestCategory;
  target: SlackNotificationTestTarget;
  required_scopes: string[];
  /** Scopes of `required_scopes` the active workspace was installed without, the test is skipped until it is reconnected. */
  missing_scopes: string[];
  /** Whether running the test puts a message or a file in Slack. */
  sends_message: boolean;
};

/** `GET /api/integrations/slack/diagnostics/notification-tests`. */
export type SlackNotificationTestCatalogDto = {
  workspace: { team_id: string; team_name: string } | null;
  granted_scopes: string[];
  /** Laravel queue connection, `sync` delivers queued Slack messages right away. */
  queue_connection: string;
  /** Whether Slack can reach the events URL, needed by the app mention test. */
  can_receive_events: boolean;
  tests: SlackNotificationTestDto[];
};

/** One Slack Web API call a test made, or a local check such as the recipient's preferences. */
export type SlackNotificationTestStepDto = {
  name: string;
  status: Exclude<SlackDiagnosticStatus, "skipped">;
  detail: string | null;
};

/** `POST /api/integrations/slack/diagnostics/notification-tests/{key}`. */
export type SlackNotificationTestResultDto = {
  key: string;
  label: string;
  status: SlackDiagnosticStatus;
  detail: string;
  steps: SlackNotificationTestStepDto[];
  /** Links to what the test produced in Slack, such as the message permalink. */
  links: { label: string; url: string }[];
  duration_ms: number;
  ran_at: string;
};

/** Who and where the notification tests send to. */
export type SlackNotificationTestTargets = {
  user_id: number | null;
  channel_id: string | null;
  /** Any Slack workspace member, for the "message any Slack member" test. */
  slack_user_id: string | null;
  message: string | null;
};

/** A person in the active Slack workspace, linked to the app or not, from the diagnostics slack-members endpoint. */
export type SlackWorkspaceMemberDto = {
  id: string;
  /** Slack handle. */
  name: string;
  real_name: string | null;
  display_name: string | null;
  /** Only present when the app holds `users:read.email`. */
  email: string | null;
  image_url: string | null;
  is_admin: boolean;
};
