import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React, { useEffect } from "react";
import type { DashboardBoardsResponse, DashboardConnectedBoard, DashboardWidget, DashboardWidgetData } from "@/types/dashboard";
import type { BoardDetail } from "@/types/workspace";

// Page dependencies that need the Next.js runtime or the signed in session.
const navigation = vi.hoisted(() => ({ replace: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, push: vi.fn() }),
  usePathname: () => "/boards/7",
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
// One stable session object, like the real provider: a new `user` per render would refetch people forever.
const auth_session = vi.hoisted(() => ({ user: { id: 1 } }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth_session }));

const toast_mock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock("@/components/ui/toast/ToastProvider", () => ({ useToast: () => toast_mock }));

// Network.
const dashboard_service = vi.hoisted(() => ({
  getBoards: vi.fn(),
  syncBoards: vi.fn(),
  getBoardOptions: vi.fn(),
  saveSettings: vi.fn(),
  getMembers: vi.fn(),
  getWidgets: vi.fn(),
  getWidgetData: vi.fn(),
  createWidget: vi.fn(),
  updateWidget: vi.fn(),
  duplicateWidget: vi.fn(),
  deleteWidget: vi.fn(),
  saveWidgetLayout: vi.fn(),
}));
vi.mock("@/services/dashboard.service", () => ({ dashboardService: dashboard_service }));

const personal_service = vi.hoisted(() => ({ setFavorite: vi.fn() }));
vi.mock("@/services/personal.service", () => ({ personalService: personal_service }));

const workspace_service = vi.hoisted(() => ({ getWorkspaceMembers: vi.fn() }));
vi.mock("@/services/workspace.service", () => ({ workspaceService: workspace_service }));

const invitation_service = vi.hoisted(() => ({ listMembers: vi.fn() }));
vi.mock("@/services/board-invitation.service", () => ({ boardInvitationService: invitation_service }));

// The board table and the widget grid have their own tests. Here they are stand ins that show
// what the page hands them: the embed filter for each board, and the widgets with the boards stack.
type EmbedProps = {
  search_query: string;
  person_ids: string[];
  header: React.ReactNode;
  onMatchCountChange: (id: number, count: number | null) => void;
};
const match_counts = vi.hoisted(() => new Map<number, number>());
// How many times each embedded board rendered, to check the page leaves them alone.
const board_renders = vi.hoisted(() => new Map<number, number>());
vi.mock("@/components/workspace-nav/TableBoardView", () => ({
  default: function TableBoardViewStub({ node, embed }: { node: { id: number; label: string }; embed: EmbedProps }) {
    board_renders.set(node.id, (board_renders.get(node.id) ?? 0) + 1);
    const count = match_counts.get(node.id) ?? null;
    useEffect(() => {
      embed.onMatchCountChange(node.id, count);
    }, [embed, node.id, count]);
    return (
      // Embedded, the real table draws the header the dashboard gives it (name, location, match count).
      <section data-testid={`embedded-board-${node.id}`} data-search={embed.search_query} data-people={embed.person_ids.join(",")}>
        {embed.header}
        {node.label} table
      </section>
    );
  },
}));

vi.mock("@/components/dashboard/widgets/DashboardWidgets", async () => {
  const { useDashboardWidgetContext } = await import("@/components/dashboard/widgets/DashboardWidgetContext");
  return {
    default: function DashboardWidgetsStub({ widgets }: { widgets: DashboardWidget[] }) {
      const context = useDashboardWidgetContext();
      return (
        <div data-testid="widgets" data-editing={String(context.is_editing)}>
          {widgets.map((widget) => (
            <section key={widget.id} aria-label={`Widget ${widget.title}`}>
              {widget.kind === "table" ? context.renderBoardsStack([]) : widget.title}
            </section>
          ))}
        </div>
      );
    },
  };
});

import DashboardPageView from "@/components/dashboard/DashboardPageView";

const node = (overrides: Partial<BoardDetail> = {}): BoardDetail =>
  ({
    id: 7,
    label: "Book Deliveries Dashboard",
    board_type: "main",
    view_key: "dashboard",
    is_favorite: false,
    can_edit: true,
    workspace: { id: 1, slug: "fulfillment", name: "Fulfillment" },
    breadcrumb: [],
    ...overrides,
  }) as unknown as BoardDetail;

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

const locked_board: DashboardConnectedBoard = { id: 99, position: 2, is_accessible: false, board: null, workspace_badge: null };

const boardsResponse = (overrides: Partial<DashboardBoardsResponse> = {}): DashboardBoardsResponse => ({
  data: [connectedBoard(10, "Kids Fiction"), connectedBoard(20, "Adult Fiction"), locked_board],
  settings: { search_query: "", person_ids: [], board_filters: {} },
  can_edit: true,
  max_boards: 50,
  ...overrides,
});

const table_widget = { id: 1, kind: "table", title: "Table", layout: { x: 0, y: 0, w: 12, h: 12 }, settings: {} } as DashboardWidget;
const numbers_widget = { id: 2, kind: "numbers", title: "Total books", layout: { x: 0, y: 12, w: 3, h: 4 }, settings: {} } as DashboardWidget;

const empty_data: DashboardWidgetData = { boards: [], people: [], is_truncated: false, max_items: 5000 };

const setup = ({
  boards = boardsResponse(),
  can_edit_widgets = true,
  page_node = node(),
  widgets = [table_widget, numbers_widget],
}: { boards?: DashboardBoardsResponse; can_edit_widgets?: boolean; page_node?: BoardDetail; widgets?: DashboardWidget[] } = {}) => {
  dashboard_service.getBoards.mockResolvedValue(boards);
  dashboard_service.getWidgets.mockResolvedValue({ data: widgets, can_edit: can_edit_widgets, max_widgets: 30 });
  return render(<DashboardPageView node={page_node} breadcrumb={[]} workspace_slug="fulfillment" />);
};

beforeEach(() => {
  [dashboard_service, personal_service, workspace_service, invitation_service, toast_mock].forEach((service) =>
    Object.values(service).forEach((mock) => mock.mockReset())
  );
  navigation.replace.mockReset();
  navigation.search = "";
  match_counts.clear();
  board_renders.clear();
  dashboard_service.getMembers.mockResolvedValue({ data: [], can_manage: true });
  dashboard_service.getWidgetData.mockResolvedValue(empty_data);
  dashboard_service.getBoardOptions.mockResolvedValue([]);
  workspace_service.getWorkspaceMembers.mockResolvedValue([]);
  invitation_service.listMembers.mockResolvedValue([]);
  personal_service.setFavorite.mockResolvedValue(undefined);
});

describe("DashboardPageView: loading", () => {
  test("shows the dashboard name, its connected boards and its widgets", async () => {
    setup();

    expect(screen.getByRole("heading", { name: "Book Deliveries Dashboard" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Widget Total books" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /3 connected boards/ })).toBeEnabled();
    expect(dashboard_service.getBoards).toHaveBeenCalledWith(7);
    expect(dashboard_service.getWidgets).toHaveBeenCalledWith({ kind: "dashboard", dashboard_id: 7 });
    // A first load sends no version: the whole payload comes back.
    await waitFor(() => expect(dashboard_service.getWidgetData).toHaveBeenCalledWith({ kind: "dashboard", dashboard_id: 7 }, null, expect.any(AbortSignal)));
  });

  test("the Table widget stacks every connected board, a private one stays locked", async () => {
    setup();
    const table = await screen.findByRole("region", { name: "Widget Table" });

    expect(within(table).getByRole("link", { name: /Kids Fiction/ })).toHaveAttribute("href", "/boards/10");
    expect(within(table).getByRole("link", { name: /Adult Fiction/ })).toBeInTheDocument();
    expect(within(table).getByText("Private board")).toBeInTheDocument();
    // Boards out of sight wait to mount, so a big dashboard does not load every board at once.
    expect(within(table).getAllByLabelText("Loading board")).toHaveLength(2);
    expect(screen.queryByTestId("embedded-board-10")).not.toBeInTheDocument();
  });

  test("a dashboard that cannot be loaded says so", async () => {
    dashboard_service.getBoards.mockRejectedValue(new Error("offline"));
    dashboard_service.getWidgets.mockResolvedValue({ data: [], can_edit: true, max_widgets: 30 });
    render(<DashboardPageView node={node()} breadcrumb={[]} workspace_slug="fulfillment" />);

    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
  });

  test("tells when widgets only read part of the items", async () => {
    dashboard_service.getWidgetData.mockResolvedValue({ ...empty_data, is_truncated: true });
    setup();

    expect(await screen.findByText(/Widgets show the first 5,000 items/)).toBeInTheDocument();
  });

  test("the Invite button counts the people added to the dashboard", async () => {
    dashboard_service.getMembers.mockResolvedValue({ data: [{ id: 1 }, { id: 2 }], can_manage: true });
    setup();

    expect(await screen.findByRole("button", { name: "Invite / 2" })).toBeInTheDocument();
  });
});

describe("DashboardPageView: View and Edit", () => {
  test("an editor starts in Edit with Add widget, and View hides it and is remembered", async () => {
    const user = userEvent.setup();
    const { unmount } = setup();

    const mode = await screen.findByRole("radiogroup", { name: "Dashboard mode" });
    expect(within(mode).getByRole("radio", { name: "Edit" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Add widget" })).toBeInTheDocument();

    await user.click(within(mode).getByRole("radio", { name: "View" }));
    expect(screen.queryByRole("button", { name: "Add widget" })).not.toBeInTheDocument();
    expect(screen.getByTestId("widgets")).toHaveAttribute("data-editing", "false");
    expect(localStorage.getItem("dashboard_mode_7")).toBe("view");

    unmount();
    setup();
    const remembered = await screen.findByRole("radiogroup", { name: "Dashboard mode" });
    expect(within(remembered).getByRole("radio", { name: "View" })).toHaveAttribute("aria-checked", "true");
  });

  test("a viewer gets a read only dashboard", async () => {
    setup({ boards: boardsResponse({ can_edit: false }), can_edit_widgets: false, page_node: node({ can_edit: false }) });

    await screen.findByRole("region", { name: "Widget Total books" });
    expect(screen.queryByRole("radiogroup", { name: "Dashboard mode" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add widget" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save filter" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /3 connected boards/ })).toBeDisabled();
    expect(screen.getByTestId("widgets")).toHaveAttribute("data-editing", "false");
  });
});

describe("DashboardPageView: connect boards", () => {
  test("a new dashboard opens Connect boards once and clears the flag from the URL", async () => {
    navigation.search = "connect=1";
    setup({ boards: boardsResponse({ data: [] }) });

    expect(await screen.findByRole("dialog", { name: "Connect boards" })).toBeInTheDocument();
    expect(navigation.replace).toHaveBeenCalledWith("/boards/7");
  });

  test("the flag does not open the dialog for a dashboard that already has boards", async () => {
    navigation.search = "connect=1";
    setup();

    await screen.findByRole("region", { name: "Widget Total books" });
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/boards/7"));
    expect(screen.queryByRole("dialog", { name: "Connect boards" })).not.toBeInTheDocument();
  });

  test("saving the dialog connects the boards and confirms it", async () => {
    const user = userEvent.setup();
    const workspace = { id: 1, name: "Fulfillment", mono: "F", color: "#e53e2e", avatar_thumbnail_url: null };
    dashboard_service.getBoardOptions.mockResolvedValue([{ id: 30, label: "Client Services", board_type: "main", workspace, folder_path: [] }]);
    dashboard_service.syncBoards.mockResolvedValue([connectedBoard(30, "Client Services")]);
    setup({ boards: boardsResponse({ data: [] }) });

    await user.click(await screen.findByRole("button", { name: /0 connected boards/ }));
    const dialog = await screen.findByRole("dialog", { name: "Connect boards" });
    await user.click(await within(dialog).findByRole("option", { name: /Client Services/ }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(dashboard_service.syncBoards).toHaveBeenCalledWith(7, [30]));
    expect(toast_mock.success).toHaveBeenCalledWith("1 board connected");
    expect(await screen.findByRole("button", { name: /1 connected board$/ })).toBeInTheDocument();
  });
});

describe("DashboardPageView: dashboard filter", () => {
  test("typing filters every board once typing settles, and Clear filter resets it", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole("region", { name: "Widget Table" });

    await user.type(screen.getByRole("textbox", { name: "Filter items on every board" }), "renewal");

    // An active filter mounts every board, each one searching its own items.
    const board = await screen.findByTestId("embedded-board-10");
    expect(board).toHaveAttribute("data-search", "renewal");
    expect(screen.getByTestId("embedded-board-20")).toHaveAttribute("data-search", "renewal");

    await user.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(screen.getByRole("textbox", { name: "Filter items on every board" })).toHaveValue("");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Clear filter" })).not.toBeInTheDocument());
  });

  test("each board shows how many items match, and a page wide message when none do", async () => {
    const user = userEvent.setup();
    match_counts.set(10, 0);
    match_counts.set(20, 0);
    setup();
    await screen.findByRole("region", { name: "Widget Table" });

    await user.type(screen.getByRole("textbox", { name: "Filter items on every board" }), "zzz");

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("No items match this filter");
    expect(screen.getAllByText("No matching items")).toHaveLength(2);

    await user.click(within(status).getByRole("button", { name: "Clear filter" }));
    expect(screen.getByRole("textbox", { name: "Filter items on every board" })).toHaveValue("");
  });

  test("one board with matches is enough to hide the page wide message", async () => {
    const user = userEvent.setup();
    match_counts.set(10, 3);
    match_counts.set(20, 0);
    setup();
    await screen.findByRole("region", { name: "Widget Table" });

    await user.type(screen.getByRole("textbox", { name: "Filter items on every board" }), "fiction");

    expect(await screen.findByText("3 items")).toBeInTheDocument();
    expect(screen.queryByText("No items match this filter")).not.toBeInTheDocument();
  });

  test("a folded board is remembered on this device and leaves the stack", async () => {
    const user = userEvent.setup();
    setup();
    const table = await screen.findByRole("region", { name: "Widget Table" });

    await user.click(within(table).getByRole("button", { name: "Collapse Kids Fiction" }));

    expect(within(table).getByRole("button", { name: "Expand Kids Fiction" })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("dashboard_collapsed_boards_7") ?? "[]")).toEqual([10]);

    await user.type(screen.getByRole("textbox", { name: "Filter items on every board" }), "x");
    await screen.findByTestId("embedded-board-20");
    expect(screen.queryByTestId("embedded-board-10")).not.toBeInTheDocument();
  });

  test("the saved filter is where everyone starts, and Save is off until it changes", async () => {
    setup({ boards: boardsResponse({ settings: { search_query: "late", person_ids: [], board_filters: {} } }) });

    const input = await screen.findByDisplayValue("late");
    expect(input).toHaveAttribute("aria-label", "Filter items on every board");
    expect(screen.getByRole("button", { name: "Save filter" })).toBeDisabled();
  });

  test("Save filter stores the trimmed filter for everyone", async () => {
    const user = userEvent.setup();
    dashboard_service.saveSettings.mockImplementation(async (_id, settings) => settings);
    setup();
    await screen.findByRole("region", { name: "Widget Table" });

    await user.type(screen.getByRole("textbox", { name: "Filter items on every board" }), "  late ");
    const save = screen.getByRole("button", { name: "Save filter" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);

    await waitFor(() =>
      expect(dashboard_service.saveSettings).toHaveBeenCalledWith(7, { search_query: "late", person_ids: [], board_filters: {} })
    );
    expect(toast_mock.success).toHaveBeenCalledWith("Filter saved");
  });

  test("a filter the server refuses shows its message", async () => {
    const user = userEvent.setup();
    dashboard_service.saveSettings.mockRejectedValue({ message: "You have view-only access to this board." });
    setup();
    await screen.findByRole("region", { name: "Widget Table" });

    await user.type(screen.getByRole("textbox", { name: "Filter items on every board" }), "late");
    const save = screen.getByRole("button", { name: "Save filter" });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);

    await waitFor(() => expect(toast_mock.error).toHaveBeenCalledWith("You have view-only access to this board."));
    expect(save).toBeEnabled();
  });

  test("the People filter offers everyone on the connected boards, the viewer first, and narrows every board", async () => {
    const user = userEvent.setup();
    invitation_service.listMembers.mockImplementation(async (board_id: number) =>
      board_id === 10
        ? [{ id: 2, full_name: "Zoe Park" }, { id: 1, full_name: "Me Myself" }]
        : [{ id: 2, full_name: "Zoe Park" }, { id: 3, full_name: "Ana Ruiz" }]
    );
    setup();
    await screen.findByRole("region", { name: "Widget Table" });
    // Only boards the viewer can open are asked for their people.
    await waitFor(() => expect(invitation_service.listMembers).toHaveBeenCalledTimes(2));
    expect(invitation_service.listMembers).not.toHaveBeenCalledWith(99);

    await user.click(screen.getByRole("button", { name: "People" }));
    const panel = await screen.findByRole("dialog", { name: "Filter by person" });
    const names = within(panel).getAllByRole("button", { pressed: false }).map((button) => button.getAttribute("aria-label"));
    expect(names).toEqual(["Me Myself (Me)", "Ana Ruiz", "Zoe Park"]);

    await user.click(within(panel).getByRole("button", { name: "Zoe Park" }));

    expect(await screen.findByTestId("embedded-board-10")).toHaveAttribute("data-people", "2");
  });
});

describe("DashboardPageView: favorites", () => {
  test("the star adds the dashboard to favorites", async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole("button", { name: "Add to favorites" }));

    expect(personal_service.setFavorite).toHaveBeenCalledWith(7, true);
    expect(screen.getByRole("button", { name: "Remove from favorites" })).toHaveAttribute("aria-pressed", "true");
  });

  test("the star goes back when saving the favorite fails", async () => {
    const user = userEvent.setup();
    personal_service.setFavorite.mockRejectedValue(new Error("offline"));
    setup();

    await user.click(screen.getByRole("button", { name: "Add to favorites" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false"));
  });
});

describe("DashboardPageView: big dashboards", () => {
  const saved_person_filter = { search_query: "", person_ids: ["1"], board_filters: {} };

  test("a dashboard of Table widgets never downloads the board data, the Filter panel asks for it", async () => {
    const user = userEvent.setup();
    setup({ widgets: [table_widget] });
    await screen.findByRole("region", { name: "Widget Table" });
    await waitFor(() => expect(dashboard_service.getBoards).toHaveBeenCalled());

    expect(dashboard_service.getWidgetData).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Filter" }));
    await waitFor(() => expect(dashboard_service.getWidgetData).toHaveBeenCalledTimes(1));
  });

  test("typing in the filter box leaves the boards alone until typing settles", async () => {
    const user = userEvent.setup();
    setup({ boards: boardsResponse({ settings: saved_person_filter }) });
    // The saved People filter mounts the boards right away.
    await screen.findByTestId("embedded-board-10");
    await screen.findByTestId("embedded-board-20");
    await waitFor(() => expect(dashboard_service.getWidgetData).toHaveBeenCalled());
    const renders_before = new Map(board_renders);

    await user.type(screen.getByRole("textbox", { name: "Filter items on every board" }), "abc");

    expect(board_renders.get(10)).toBe(renders_before.get(10));
    expect(board_renders.get(20)).toBe(renders_before.get(20));
    // Once typing settles every board gets the text.
    await waitFor(() => expect(screen.getByTestId("embedded-board-10")).toHaveAttribute("data-search", "abc"));
  });

  test("an active filter loads the boards two at a time, the rest wait their turn", async () => {
    setup({
      boards: boardsResponse({
        data: [connectedBoard(10, "Kids Fiction"), connectedBoard(20, "Adult Fiction"), connectedBoard(30, "Poetry")],
        settings: saved_person_filter,
      }),
    });

    await screen.findByTestId("embedded-board-10");
    expect(screen.getByTestId("embedded-board-20")).toBeInTheDocument();
    // Neither reported a count yet, so the third board still waits with its skeleton.
    expect(screen.queryByTestId("embedded-board-30")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Loading board")).toBeInTheDocument();
  });

  test("a board that reports its count lets the next one load", async () => {
    match_counts.set(10, 2);
    match_counts.set(20, 1);
    setup({
      boards: boardsResponse({
        data: [connectedBoard(10, "Kids Fiction"), connectedBoard(20, "Adult Fiction"), connectedBoard(30, "Poetry")],
        settings: saved_person_filter,
      }),
    });

    expect(await screen.findByTestId("embedded-board-30")).toBeInTheDocument();
  });
});
