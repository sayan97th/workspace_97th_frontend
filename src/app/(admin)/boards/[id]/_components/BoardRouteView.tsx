"use client";
import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HOME_PATH } from "@/layout/sidebar-routes";
import { getViewComponent } from "@/components/workspace-nav/view-registry";
import { buildWorkspaceManagePath } from "@/components/workspace-manage/tab-routing";
import { useAuth } from "@/context/AuthContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { buildPageTitle } from "@/lib/page-title";
import { useBoardRoute } from "../_context/BoardRouteContext";
import { BoardLoadingSpinner, CenteredMessage } from "../../_components/BoardRouteStates";

/**
 * Renders the resolved board's registry view from {@link useBoardRoute}.
 * Keyed only by `board.id`, so it stays mounted across navigations between
 * `/boards/{id}`, `/pulses/{item_id}`, and `/views/{view_id}` for the same
 * board — only the `initial_open_item_id`/`active_view_id` props it passes
 * down change, letting the view react to those instead of remounting.
 *
 * "Manage Workspace" (`view_key: "workspace_manage"`) is the one exception:
 * it now lives at its own tab-addressable `/workspaces/{workspace_id}/...`
 * route, so a `/boards/{id}` link that resolves to it is forwarded there
 * instead of being rendered in place — keeping the old, bookmarked URL
 * working while canonicalizing it to the new one.
 */
export const BoardRouteView: React.FC = () => {
  const router = useRouter();
  const { user } = useAuth();
  const { board, has_error, is_private_board, breadcrumb, open_item_id, active_view_id } = useBoardRoute();
  const is_workspace_manage = board?.view_key === "workspace_manage";

  // Only the states this component renders itself. Once a view mounts, it owns the title
  // (board, active view and open item), since it is the one that knows those names.
  const is_unavailable = has_error || (board !== null && board.type !== "leaf");
  useDocumentTitle(is_unavailable ? buildPageTitle(is_private_board ? "Private board" : "Board unavailable") : null);

  useEffect(() => {
    if (board && is_workspace_manage) {
      router.replace(buildWorkspaceManagePath(board.workspace.id));
    }
  }, [board, is_workspace_manage, router]);

  if (is_private_board) {
    return (
      <CenteredMessage
        title="This board is private"
        detail={
          user?.email
            ? `Only the board creator and the people they invite can see it. You are signed in as ${user.email}. If you were invited with another email, sign in with that account, or ask the creator to add this one.`
            : "Only the board creator and the people they invite can see it. Ask the creator to add you if you need access."
        }
        action={
          <Link
            href={HOME_PATH}
            className="inline-flex rounded-lg bg-brand-500 px-4 py-2 text-[13.5px] font-semibold text-white transition-colors hover:bg-brand-600"
          >
            Back to Home
          </Link>
        }
      />
    );
  }

  if (has_error) {
    return (
      <CenteredMessage title="Something went wrong" detail="We couldn't load this board. Please try again." />
    );
  }

  if (!board || is_workspace_manage) {
    return <BoardLoadingSpinner is_table_page={!is_workspace_manage} />;
  }

  if (board.type !== "leaf") {
    return (
      <CenteredMessage title="Nothing to show here" detail="This navigation item doesn't have a view of its own." />
    );
  }

  const View = getViewComponent(board.view_key);

  return (
    <View
      key={board.id}
      node={board}
      breadcrumb={breadcrumb}
      workspace_slug={board.workspace.slug}
      initial_open_item_id={open_item_id}
      active_view_id={active_view_id}
    />
  );
};
