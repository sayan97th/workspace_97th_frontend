"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useSidebar } from "@/context/SidebarContext";
import { useBranding } from "@/context/BrandingContext";
import UserAvatar from "@/components/common/UserAvatar";
import OrganizationLogo from "@/components/common/OrganizationLogo";
import { ORGANIZATION_SETTINGS_PATH } from "@/components/organization/organization-routes";
import AccountMenu from "./AccountMenu";
import { HOME_PATH, isSidebarlessPath } from "./sidebar-routes";
import { onShellPanelOpen } from "./shell-events";
import HelpMenu from "./HelpMenu";
import MobileBottomNav from "./MobileBottomNav";
import GlobalSearch from "./GlobalSearch";
import SearchEverythingHost from "@/components/search-everything/SearchEverythingHost";
import RequestAccessModal, {
  type RequestAccessSubmission,
} from "./RequestAccessModal";
import {
  InviteMembersModal,
  type InviteMembersResult,
  type InviteMembersSubmission,
} from "@/components/invitations/invite-members";
import { useWorkspaces } from "@/context/WorkspaceContext";
import { invitationService } from "@/services/invitation.service";
import { useNotifications } from "@/hooks/useNotifications";
import { useFeedUnreadCount } from "@/hooks/feedUnreadStore";
import { useFeedUnreadSync } from "@/hooks/useFeedUnreadSync";
import CountBubble from "@/components/common/CountBubble";
import NotificationsPanel from "./NotificationsPanel";
import UpdateFeedPanel from "./UpdateFeedPanel";
import { TrashModal, type TrashTabId } from "@/components/trash";
import { SLACK_PERSONAL_SETUP_PATH } from "@/lib/slackSetup";
import {
  BellIcon,
  EyeIcon,
  FeedIcon,
  HamburgerIcon,
  HelpIcon,
  InviteIcon,
} from "@/icons/workspace-icons";

/**
 * Full-width application bar that sits above the sidebar and main content.
 * Shares the app rail's background (monday.com look) and keeps the organization
 * logo (Administration > Organization, the 97th mark by default) centered over
 * the rail column. Colors come from theme tokens, so it repaints
 * with AccountMenu's Light/Dark/System default switcher.
 */
const AppTopBar: React.FC = () => {
  const router = useRouter();
  const { toggleMobileSidebar, closeMobileSidebar } = useSidebar();
  const is_sidebarless = isSidebarlessPath(usePathname());
  const { user } = useAuth();
  const { branding } = useBranding();
  const { active_workspace, active_workspace_slug } = useWorkspaces();
  const is_active_workspace_viewer = active_workspace?.role === "Viewer";
  const {
    notifications,
    unread_count,
    filters: notification_filters,
    updateFilters: updateNotificationFilters,
    filter_options: notification_filter_options,
    loadFilterOptions: loadNotificationFilterOptions,
    is_loading: is_loading_notifications,
    is_loading_more: is_loading_more_notifications,
    has_more: has_more_notifications,
    loadMore: loadMoreNotifications,
    selectNotification,
    markAsRead,
    markAsUnread,
    markAllAsRead,
    dismissNotification,
    snoozeNotification,
    muteNotificationItem,
    unmuteNotificationItem,
    replyToNotification,
    toggleNotificationLike,
    toggleNotificationSaved,
    bulkAction,
    deleteAllNotifications,
  } = useNotifications();
  // The one place the inbox bubble is kept live, every surface reads the same shared count.
  useFeedUnreadSync();
  const feed_unread_count = useFeedUnreadCount();
  const [is_account_open, setIsAccountOpen] = useState(false);
  const [is_help_open, setIsHelpOpen] = useState(false);
  const help_button_ref = useRef<HTMLButtonElement>(null);
  const [is_request_access_open, setIsRequestAccessOpen] = useState(false);
  const [is_invite_open, setIsInviteOpen] = useState(false);
  const [is_notifications_open, setIsNotificationsOpen] = useState(false);
  const [is_feed_open, setIsFeedOpen] = useState(false);
  const [is_trash_open, setIsTrashOpen] = useState(false);
  const [trash_initial_tab, setTrashInitialTab] = useState<TrashTabId>("trash");

  const toggleNotifications = () => setIsNotificationsOpen((previous) => !previous);
  const closeNotifications = () => setIsNotificationsOpen(false);

  const toggleFeed = () => setIsFeedOpen((previous) => !previous);
  const closeFeed = () => setIsFeedOpen(false);

  const openRequestAccess = () => setIsRequestAccessOpen(true);
  const closeRequestAccess = () => setIsRequestAccessOpen(false);

  const openInvite = () => setIsInviteOpen(true);
  const closeInvite = () => setIsInviteOpen(false);

  // Pages (Home's quick actions) open the inbox, the feed or the invite dialog through `openShellPanel`.
  useEffect(
    () =>
      onShellPanelOpen((panel) => {
        if (panel === "notifications") setIsNotificationsOpen(true);
        if (panel === "feed") setIsFeedOpen(true);
        if (panel === "invite") setIsInviteOpen(true);
      }),
    []
  );

  /** "My Profile" is now a routed page (`/profile`) rather than a modal. */
  const openProfile = () => router.push("/profile");

  /** My Profile > Integrations, where any member sets up Slack for their own account. */
  const openIntegrations = () => router.push(SLACK_PERSONAL_SETUP_PATH);

  /** "Teams" is now a routed page (`/teams`) rather than a modal. */
  const openTeams = () => router.push("/teams");

  /** "Administration" is now a routed page (`/administration`) rather than a modal. */
  const openAdministration = () => router.push("/administration");

  /** "Organization" opens the company profile and branding page. */
  const openOrganization = () => router.push(ORGANIZATION_SETTINGS_PATH);

  /** "Manage users" opens the site-wide user list, gated to super_admin/admin. */
  const openUsers = () => router.push("/users");

  /** "Invitations" opens the Sent invitations page, scoped to the active workspace. */
  const openInvitations = () =>
    router.push(active_workspace_slug ? `/invitations?workspace=${active_workspace_slug}` : "/invitations");

  const openTrash = () => {
    setTrashInitialTab("trash");
    setIsTrashOpen(true);
  };
  const openArchive = () => {
    setTrashInitialTab("archive");
    setIsTrashOpen(true);
  };
  const closeTrash = () => setIsTrashOpen(false);

  const handleRequestAccessSubmit = (submission: RequestAccessSubmission) => {
    // No backend wiring yet — surface the payload for the future API hook.
    console.log("Request edit access submitted", submission);
  };

  const handleInviteSubmit = async (
    submission: InviteMembersSubmission
  ): Promise<InviteMembersResult> => {
    if (!active_workspace_slug) {
      throw new Error("Select a workspace before inviting members.");
    }
    const result = await invitationService.inviteMembers(
      active_workspace_slug,
      submission.emails,
      submission.role,
      submission.message
    );
    return {
      invited_emails: result.data.map((invitation) => invitation.email),
      resent_emails: result.resent_emails ?? [],
      skipped: result.skipped,
    };
  };

  const toggleAccount = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setIsAccountOpen((prev) => !prev);
  };

  const closeAccount = () => setIsAccountOpen(false);

  const icon_button_class =
    "relative flex h-[34px] w-[34px] items-center justify-center rounded-lg text-shell-text-secondary transition-colors hover:bg-shell-hover";

  return (
    <>
    <header className="app-top-bar relative z-[60] flex h-[52px] flex-none items-center gap-3.5 bg-sidebar-rail px-3.5 text-shell-text lg:pl-0">
      {/* Left cluster */}
      <div className="flex flex-none items-center gap-2.5 lg:gap-0.5">
        {/* Pages without the workspace sidebar have nothing to toggle. */}
        {is_sidebarless ? null : (
          <button
            type="button"
            onClick={toggleMobileSidebar}
            className="flex h-[30px] w-[30px] items-center justify-center rounded-lg text-shell-text-secondary hover:bg-shell-hover lg:hidden"
            aria-label="Toggle sidebar"
          >
            <HamburgerIcon size={18} />
          </button>
        )}

        {/* Same width as the app rail below, so the logo sits centered over it. Clicking it opens Home. */}
        <span className="flex flex-none items-center lg:w-[72px] lg:justify-center">
          <Link
            href={HOME_PATH}
            aria-label="Go to Home"
            title="Home"
            className="flex rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          >
            <OrganizationLogo
              logo_url={branding.logo_url}
              logo_dark_url={branding.logo_dark_url}
              company_name={branding.company_name}
              size={32}
            />
          </Link>
        </span>

        {branding.show_name_in_top_bar && (
          <span className="hidden max-w-[220px] truncate text-[15px] font-semibold text-shell-text sm:block">
            {branding.company_name}
          </span>
        )}

        {is_active_workspace_viewer && (
          <>
            <span className="hidden items-center gap-1.5 rounded-lg bg-shell-hover px-[11px] py-1.5 text-[13px] font-semibold text-shell-text-secondary sm:flex">
              <EyeIcon size={15} />
              Viewer
            </span>

            <button
              type="button"
              onClick={openRequestAccess}
              className="hidden rounded-lg border border-shell-border-strong px-[13px] py-1.5 text-[13px] font-semibold text-shell-text transition-colors hover:border-brand-500 hover:text-brand-500 md:block"
            >
              Request edit access
            </button>
          </>
        )}
      </div>

      {/* Center search */}
      <div className="flex min-w-0 flex-1 justify-center">
        <GlobalSearch />
      </div>

      {/* Right cluster */}
      <div className="flex flex-none items-center gap-0.5">
        <button
          type="button"
          onClick={toggleNotifications}
          className={`${icon_button_class} max-md:hidden ${is_notifications_open ? "bg-shell-hover-strong" : ""}`}
          aria-label="Notifications"
          aria-haspopup="dialog"
          aria-expanded={is_notifications_open}
        >
          <BellIcon size={17} />
          {unread_count > 0 && (
            <span className="absolute right-2 top-[7px] h-[7px] w-[7px] rounded-full border-[1.5px] border-shell-surface bg-brand-500" />
          )}
        </button>

        <button
          type="button"
          onClick={toggleFeed}
          className={`${icon_button_class} max-md:hidden ${is_feed_open ? "bg-shell-hover-strong" : ""}`}
          aria-label={feed_unread_count > 0 ? `Update feed, ${feed_unread_count > 99 ? "99+" : feed_unread_count} unread` : "Update feed"}
          aria-haspopup="dialog"
          aria-expanded={is_feed_open}
        >
          <FeedIcon size={17} />
          <CountBubble count={feed_unread_count} className="count-bubble--top-bar" />
        </button>

        <button
          type="button"
          onClick={openInvite}
          className={`${icon_button_class} ${is_invite_open ? "bg-shell-hover-strong" : ""}`}
          aria-label="Invite members"
          aria-haspopup="dialog"
          aria-expanded={is_invite_open}
        >
          <InviteIcon size={17} />
        </button>

        <button
          ref={help_button_ref}
          type="button"
          onClick={() => setIsHelpOpen((previous) => !previous)}
          className={`${icon_button_class} hidden sm:flex ${is_help_open ? "bg-shell-hover-strong" : ""}`}
          aria-label="Help"
          aria-haspopup="menu"
          aria-expanded={is_help_open}
        >
          <HelpIcon size={17} />
        </button>

        <button
          type="button"
          onClick={toggleAccount}
          className="dropdown-toggle ml-1.5 flex flex-none rounded-full border-2 border-transparent transition-colors hover:border-shell-border-strong aria-expanded:border-shell-border-strong"
          aria-label="Account"
          aria-haspopup="menu"
          aria-expanded={is_account_open}
        >
          <UserAvatar user={user} size={30} font_size={11} />
        </button>
      </div>
    </header>

      <RequestAccessModal
        is_open={is_request_access_open}
        onClose={closeRequestAccess}
        onSubmit={handleRequestAccessSubmit}
      />

      <InviteMembersModal
        is_open={is_invite_open}
        onClose={closeInvite}
        workspace_slug={active_workspace_slug}
        workspace_name={active_workspace?.name}
        onSubmit={handleInviteSubmit}
      />

      <NotificationsPanel
        is_open={is_notifications_open}
        onClose={closeNotifications}
        notifications={notifications}
        filters={notification_filters}
        onFiltersChange={updateNotificationFilters}
        filter_options={notification_filter_options}
        onLoadFilterOptions={loadNotificationFilterOptions}
        is_loading={is_loading_notifications}
        is_loading_more={is_loading_more_notifications}
        has_more={has_more_notifications}
        onLoadMore={loadMoreNotifications}
        onSelectNotification={(id) => {
          const selected = selectNotification(id);
          if (selected?.link) router.push(selected.link);
        }}
        onMarkAllAsRead={markAllAsRead}
        onDeleteAll={deleteAllNotifications}
        onDismissNotification={dismissNotification}
        onMarkAsRead={markAsRead}
        onMarkAsUnread={markAsUnread}
        onSnoozeNotification={snoozeNotification}
        onToggleLikeNotification={toggleNotificationLike}
        onToggleSaveNotification={toggleNotificationSaved}
        onReplyToNotification={replyToNotification}
        onMuteNotificationItem={muteNotificationItem}
        onUnmuteNotificationItem={unmuteNotificationItem}
        onBulkAction={bulkAction}
      />

      <UpdateFeedPanel is_open={is_feed_open} onClose={closeFeed} />

      {/* Phones only, see `mobile-bottom-nav.scss`. Opening a panel from it also folds the sidebar drawer away. */}
      <MobileBottomNav
        unread_notifications={unread_count}
        unread_updates={feed_unread_count}
        is_notifications_open={is_notifications_open}
        is_feed_open={is_feed_open}
        onOpenNotifications={() => {
          closeMobileSidebar();
          setIsFeedOpen(false);
          toggleNotifications();
        }}
        onOpenFeed={() => {
          closeMobileSidebar();
          setIsNotificationsOpen(false);
          toggleFeed();
        }}
      />

      <TrashModal is_open={is_trash_open} onClose={closeTrash} initial_tab={trash_initial_tab} />

      <SearchEverythingHost />

      <HelpMenu anchor_el={help_button_ref.current} is_open={is_help_open} onClose={() => setIsHelpOpen(false)} />

      <AccountMenu
        is_open={is_account_open}
        organization_name={branding.company_name}
        organization_logo_url={branding.logo_url}
        organization_logo_dark_url={branding.logo_dark_url}
        onOpenOrganization={openOrganization}
        onClose={closeAccount}
        onOpenProfile={openProfile}
        onOpenIntegrations={openIntegrations}
        onInviteMembers={openInvite}
        onOpenTeams={openTeams}
        onOpenInvitations={openInvitations}
        onOpenTrash={openTrash}
        onOpenArchive={openArchive}
        onOpenAdministration={openAdministration}
        onOpenUsers={openUsers}
      />
    </>
  );
};

export default AppTopBar;
