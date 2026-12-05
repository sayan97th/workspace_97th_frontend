import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DashboardBoardOption, DashboardConnectedBoard } from "@/types/dashboard";
import type { BoardDetail } from "@/types/workspace";

const service = vi.hoisted(() => ({
  getBoards: vi.fn(),
  syncBoards: vi.fn(),
  getBoardOptions: vi.fn(),
  saveSettings: vi.fn(),
}));

vi.mock("@/services/dashboard.service", () => ({ dashboardService: service }));

import ConnectBoardsModal from "@/components/dashboard/ConnectBoardsModal";

const workspace = { id: 1, name: "Fulfillment", mono: "F", color: "#e53e2e", avatar_thumbnail_url: null };

const option = (id: number, label: string, folders: string[] = []): DashboardBoardOption => ({
  id,
  label,
  board_type: "main",
  workspace,
  folder_path: folders.map((folder, index) => ({ id: index + 100, label: folder })),
});

const connectedBoard = (id: number, label: string): DashboardConnectedBoard => ({
  id,
  position: 0,
  is_accessible: true,
  board: {
    id,
    label,
    board_type: "main",
    view_key: null,
    display_style: null,
    workspace: { id: 1, slug: "fulfillment", name: "Fulfillment" },
    breadcrumb: [],
  } as unknown as BoardDetail,
  workspace_badge: null,
});

const locked_board: DashboardConnectedBoard = { id: 99, position: 1, is_accessible: false, board: null, workspace_badge: null };

beforeEach(() => {
  Object.values(service).forEach((mock) => mock.mockReset());
  service.getBoardOptions.mockResolvedValue([
    option(10, "Blake To Do List"),
    option(20, "Team Blake 2.0", ["Account teams"]),
    option(30, "Client Services"),
  ]);
});

const renderModal = (connected: DashboardConnectedBoard[] = [], max_boards = 50) => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  render(<ConnectBoardsModal is_open dashboard_id={5} connected={connected} max_boards={max_boards} onClose={onClose} onSave={onSave} />);
  return { onSave, onClose };
};

describe("ConnectBoardsModal", () => {
  test("lists the boards the viewer can connect, grouped by workspace, with their folder", async () => {
    renderModal();

    expect(await screen.findByRole("option", { name: /Blake To Do List/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Fulfillment" })).toBeInTheDocument();
    expect(screen.getByText("Account teams")).toBeInTheDocument();
    expect(service.getBoardOptions).toHaveBeenCalledWith(5, "");
  });

  test("saves the picked boards in the order they were picked, keeping a locked board somebody else connected", async () => {
    const user = userEvent.setup();
    const { onSave, onClose } = renderModal([connectedBoard(30, "Client Services"), locked_board]);

    await user.click(await screen.findByRole("option", { name: /Team Blake 2.0/ }));
    await user.click(screen.getByRole("option", { name: /Blake To Do List/ }));
    // Unticking a connected board removes it.
    await user.click(screen.getByRole("option", { name: /Client Services/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith([99, 20, 10]));
    expect(onClose).toHaveBeenCalled();
  });

  test("a selected board can be removed from the right pane", async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal([connectedBoard(10, "Blake To Do List"), connectedBoard(20, "Team Blake 2.0")]);

    await user.click(screen.getByRole("button", { name: "Remove Blake To Do List" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith([20]));
  });

  test("no more boards can be picked once the dashboard is full", async () => {
    renderModal([connectedBoard(10, "Blake To Do List")], 1);

    expect(await screen.findByRole("option", { name: /Team Blake 2.0/ })).toBeDisabled();
    expect(screen.getByRole("option", { name: /Blake To Do List/ })).toBeEnabled();
  });

  test("shows the server's message when saving fails and stays open", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockRejectedValue({ message: "Some of these boards cannot be connected to this dashboard." });
    const onClose = vi.fn();
    render(<ConnectBoardsModal is_open dashboard_id={5} connected={[]} max_boards={50} onClose={onClose} onSave={onSave} />);

    await user.click(await screen.findByRole("option", { name: /Client Services/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Some of these boards cannot be connected to this dashboard.");
    expect(onClose).not.toHaveBeenCalled();
  });

  test("explains why a board can be missing from the list", async () => {
    const user = userEvent.setup();
    renderModal();

    expect(screen.queryByText(/Private boards show only if you were added/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Can't find a board?" }));

    expect(screen.getByText(/Private boards show only if you were added/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Can't find a board?" })).toHaveAttribute("aria-expanded", "true");
  });
});
