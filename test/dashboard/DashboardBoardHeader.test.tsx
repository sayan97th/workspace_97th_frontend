import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DashboardBoardHeader from "@/components/dashboard/DashboardBoardHeader";
import type { DashboardConnectedBoard } from "@/types/dashboard";
import type { BoardDetail } from "@/types/workspace";

const connectedBoard = (overrides: Partial<BoardDetail> = {}): DashboardConnectedBoard => ({
  id: 12,
  position: 0,
  is_accessible: true,
  board: {
    id: 12,
    label: "Team Blake 2.0",
    board_type: "main",
    view_key: null,
    display_style: null,
    workspace: { id: 1, slug: "fulfillment", name: "Fulfillment" },
    breadcrumb: [{ id: 100, label: "Account teams" }],
    ...overrides,
  } as unknown as BoardDetail,
  workspace_badge: { mono: "F", color: "#e53e2e", avatar_thumbnail_url: null },
});

const locked_board: DashboardConnectedBoard = { id: 99, position: 1, is_accessible: false, board: null, workspace_badge: null };

const renderHeader = (entry: DashboardConnectedBoard, props: { is_collapsed?: boolean; match_count?: number | null } = {}) => {
  const onToggleCollapsed = vi.fn();
  render(
    <DashboardBoardHeader
      entry={entry}
      is_collapsed={props.is_collapsed ?? false}
      onToggleCollapsed={onToggleCollapsed}
      match_count={props.match_count ?? null}
    />
  );
  return { onToggleCollapsed };
};

describe("DashboardBoardHeader", () => {
  test("links the board name to its page and shows Workspace > Folder", () => {
    renderHeader(connectedBoard());

    expect(screen.getByRole("link", { name: /Team Blake 2.0/ })).toHaveAttribute("href", "/boards/12");
    expect(screen.getByText("Fulfillment")).toBeInTheDocument();
    expect(screen.getByText("Account teams")).toBeInTheDocument();
  });

  test("the chevron folds and unfolds the board", async () => {
    const { onToggleCollapsed } = renderHeader(connectedBoard());

    const toggle = screen.getByRole("button", { name: "Collapse Team Blake 2.0" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(toggle);

    expect(onToggleCollapsed).toHaveBeenCalledTimes(1);
  });

  test("a folded board offers to expand", () => {
    renderHeader(connectedBoard(), { is_collapsed: true });

    expect(screen.getByRole("button", { name: "Expand Team Blake 2.0" })).toHaveAttribute("aria-expanded", "false");
  });

  test.each([
    [null, null],
    [0, "No matching items"],
    [1, "1 item"],
    [14, "14 items"],
  ])("a match count of %s reads %s", (match_count, expected) => {
    renderHeader(connectedBoard(), { match_count });

    if (expected === null) {
      expect(screen.queryByText(/item/)).not.toBeInTheDocument();
    } else {
      expect(screen.getByText(expected)).toBeInTheDocument();
    }
  });

  test("a private board the viewer cannot open shows locked, without its name or a link", () => {
    renderHeader(locked_board);

    expect(screen.getByText("Private board")).toBeInTheDocument();
    expect(screen.getByText("You don't have access")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
