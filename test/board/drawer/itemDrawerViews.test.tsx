import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useEffect } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import BoardItemDrawer from "@/components/board/drawer/BoardItemDrawer";
import { ThemeProvider } from "@/context/ThemeContext";
import { useBoardItemDrawer } from "@/components/board/drawer/useBoardItemDrawer";
import { collectItemFiles } from "@/components/board/drawer/item-views/itemFiles";
import { ITEM_VIEW_DEFINITIONS, addableItemViewKinds } from "@/components/board/drawer/item-views/itemViewRegistry";
import type { BoardItemDrawerApi, BoardItemDrawerConfig, DrawerComment } from "@/components/board/drawer/types";

// The item drawer: the container (header, view navigation, active view) stays apart from the
// views, which come from one registry and share the open item through a context.

const { listViews, createView, renameView, removeView, listComments, listAttachments } = vi.hoisted(() => ({
  listViews: vi.fn(),
  createView: vi.fn(),
  renameView: vi.fn(),
  removeView: vi.fn(),
  listComments: vi.fn(),
  listAttachments: vi.fn(),
}));

const auth_session = { user: { id: 1, full_name: "Ada Lovelace" } };
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth_session }));
const toast_api = { showToast: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock("@/components/ui/toast/ToastProvider", () => ({ useToast: () => toast_api }));
vi.mock("@/lib/echo", () => ({ getEcho: () => ({ join: () => ({ here: () => ({ joining: () => ({ leaving: () => ({ listenForWhisper: () => ({ listen: () => ({}) }) }) }) }) }), leave: vi.fn() }) }));
vi.mock("@/services/people.service", () => ({ peopleService: { listBoardTeams: () => Promise.resolve([]) } }));
vi.mock("@/services/board-comments.service", () => ({
  boardCommentsService: new Proxy({}, { get: (_target, key) => (key === "listComments" ? listComments : () => Promise.resolve([])) }),
}));
vi.mock("@/services/board-item-attachments.service", () => ({ boardItemAttachmentsService: { listAttachments } }));
vi.mock("@/services/board-item-views.service", () => ({
  boardItemViewsService: { list: listViews, create: createView, rename: renameView, remove: removeView },
}));
vi.mock("@/services/board-options.service", () => ({
  boardOptionsService: {
    getActivityFeed: () => Promise.resolve({ data: [], meta: { next_cursor: null, facets: null, scanned_until: null } }),
  },
}));

type Row = { id: number; name: string; description: string };

const current_user = { id: "1", name: "Ada Lovelace", initials: "AL", avatar_seed: 1 };

const makeConfig = (overrides: Partial<BoardItemDrawerConfig<Row>> = {}): BoardItemDrawerConfig<Row> => ({
  getRowId: (row) => String(row.id),
  getRowTitle: (row) => row.name,
  current_user,
  mentionable_people: [current_user],
  getInitialComments: () => [],
  getInfoBoxes: () => [{ id: "details", label: "Details", accent_color: "#60943f", rows: [{ label: "Group", value: "Sprint" }] }],
  getDescription: (row) => row.description,
  onDescriptionChange: () => {},
  ...overrides,
});

const DrawerHarness = ({ config, row }: { config: BoardItemDrawerConfig<Row>; row: Row }) => {
  const drawer = useBoardItemDrawer(config);
  const { openRow } = drawer;
  useEffect(() => {
    openRow(row);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <ThemeProvider>
      <BoardItemDrawer drawer={drawer} />
    </ThemeProvider>
  );
};

const row: Row = { id: 7, name: "Flex tasks", description: "Ship the theme updates" };

beforeEach(() => {
  listViews.mockResolvedValue([]);
  listComments.mockResolvedValue([]);
  listAttachments.mockResolvedValue([]);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("item view registry", () => {
  test("Updates, Activity Log and Files are always tabs, in that order", () => {
    expect(ITEM_VIEW_DEFINITIONS.filter((definition) => definition.placement === "tab").map((definition) => definition.label)).toEqual(["Updates", "Activity Log", "Files"]);
  });

  test("Add view only offers what the board can show", () => {
    const drawer = { has_description: false, renderItemCard: undefined, renderDependenciesTab: undefined, renderAutomationsTab: undefined } as unknown as BoardItemDrawerApi<unknown>;
    expect(addableItemViewKinds(drawer).map((definition) => definition.kind)).toEqual(["info_boxes", "file_gallery"]);

    const full = { has_description: true, renderItemCard: () => null, renderDependenciesTab: () => null, renderAutomationsTab: () => null } as unknown as BoardItemDrawerApi<unknown>;
    expect(addableItemViewKinds(full).map((definition) => definition.kind)).toEqual(["info_boxes", "item_card", "item_description", "file_gallery", "dependencies", "automations"]);
  });
});

describe("collectItemFiles", () => {
  test("lists item uploads, update files and Files column files, and only item uploads can be deleted", () => {
    const comment = {
      id: "10",
      author: current_user,
      posted_at: "Feb 2025",
      attachments: [{ id: "55", file_name: "brief.pdf", tag: "PDF", tag_color: "#e0524a", download_url: "https://files.test/brief.pdf" }],
    } as unknown as DrawerComment;
    const files = collectItemFiles(
      [{ id: "item-3", file_name: "logo.png", tag: "IMG", tag_color: "#9a7ab6", media_kind: "image", download_url: "https://files.test/logo.png", can_delete: true }],
      [comment],
      [{ id: "f1", file_name: "Spec", url: "https://docs.test/spec", mime_type: "", size_bytes: 0, column_id: "9", column_label: "Assets", is_link: true }]
    );

    expect(files.map((file) => [file.file_name, file.source, file.source_label])).toEqual([
      ["logo.png", "item", "Item"],
      ["brief.pdf", "update", "Update"],
      ["Spec", "column", "Assets"],
    ]);
    expect(files.map((file) => file.attachment_id)).toEqual(["item-3", null, null]);
    expect(files[0].thumb_url).toBe("https://files.test/logo.png");
    expect(files[1].author?.name).toBe("Ada Lovelace");
    expect(files[2].is_link).toBe(true);
  });
});

describe("BoardItemDrawer views", () => {
  test("shows the monday tabs, and All finds the other views by name", async () => {
    render(<DrawerHarness config={makeConfig()} row={row} />);

    const tablist = await screen.findByRole("tablist", { name: "Item views" });
    expect(within(tablist).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Updates", "Activity Log", "Files"]);
    expect(within(tablist).getByRole("tab", { name: "Updates" })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("button", { name: /^All/ }));
    const menu = await screen.findByRole("dialog", { name: "All views" });
    fireEvent.change(within(menu).getByRole("textbox", { name: "Search view" }), { target: { value: "info" } });
    expect(within(menu).getAllByRole("button").map((button) => button.textContent)).toEqual(["Info Boxes"]);

    fireEvent.click(within(menu).getByRole("button", { name: "Info Boxes" }));
    expect(await screen.findByRole("tab", { name: "Info Boxes" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Sprint")).toBeInTheDocument();
    // The open item never changes while views switch.
    expect(screen.getByRole("heading", { name: "Flex tasks" })).toBeInTheDocument();
  });

  test("only an active tab with a ... menu gives up its right padding", async () => {
    listViews.mockResolvedValue([]);
    render(<DrawerHarness config={makeConfig({ board_id: 12 })} row={row} />);

    const updates_tab = await screen.findByRole("tab", { name: "Updates" });
    expect(updates_tab.parentElement).toHaveAttribute("data-has-menu");

    fireEvent.click(screen.getByRole("tab", { name: "Activity Log" }));
    const activity_tab = screen.getByRole("tab", { name: "Activity Log" });
    expect(activity_tab.parentElement).toHaveAttribute("data-active");
    expect(activity_tab.parentElement).not.toHaveAttribute("data-has-menu");
    expect(screen.queryByRole("button", { name: "Activity Log options" })).not.toBeInTheDocument();
  });

  test("Files shows its empty state with Add file", async () => {
    render(<DrawerHarness config={makeConfig()} row={row} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Files" }));
    expect(screen.getByText(/add files here/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Add file/ }).length).toBeGreaterThan(0);
  });

  test("a board kept in the browser offers no Add view", async () => {
    render(<DrawerHarness config={makeConfig()} row={row} />);
    await screen.findByRole("tablist", { name: "Item views" });
    expect(screen.queryByRole("button", { name: "Add item view" })).not.toBeInTheDocument();
    expect(listViews).not.toHaveBeenCalled();
  });

  test("the board's added views are tabs, and Add view adds one for every item and opens it", async () => {
    listViews.mockResolvedValue([{ id: 4, kind: "file_gallery", label: "Designs", position: 1, created_by: 1, created_at: null }]);
    createView.mockResolvedValue({ id: 5, kind: "item_description", label: "Item description", position: 2, created_by: 1, created_at: null });

    render(<DrawerHarness config={makeConfig({ board_id: 12 })} row={row} />);

    expect(await screen.findByRole("tab", { name: "Designs" })).toBeInTheDocument();
    expect(listViews).toHaveBeenCalledWith(12);

    fireEvent.click(screen.getByRole("button", { name: "Add item view" }));
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Item description" }));
    });

    expect(createView).toHaveBeenCalledWith(12, "item_description");
    await waitFor(() => expect(screen.getByRole("tab", { name: "Item description" })).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByDisplayValue("Ship the theme updates")).toBeInTheDocument();
  });

  test("removing the open view goes back to Updates, even when it was the board's last added view", async () => {
    listViews.mockResolvedValue([{ id: 4, kind: "info_boxes", label: "Details", position: 1, created_by: 1, created_at: null }]);
    removeView.mockResolvedValue(undefined);

    render(<DrawerHarness config={makeConfig({ board_id: 12 })} row={row} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Details" }));
    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");

    fireEvent.click(screen.getByRole("button", { name: "Details options" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove view" }));
    const dialog = await screen.findByRole("alertdialog", { name: /Remove view/ });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove view" }));
    });

    expect(removeView).toHaveBeenCalledWith(12, 4);
    await waitFor(() => expect(screen.getByRole("tab", { name: "Updates" })).toHaveAttribute("aria-selected", "true"));
    expect(screen.queryByRole("tab", { name: "Details" })).not.toBeInTheDocument();
    expect(await screen.findByText("No updates yet for this item")).toBeInTheDocument();
  });
});

describe("BoardItemDrawer header", () => {
  test("shows no board or group line under the title, like monday's item panel", async () => {
    render(<DrawerHarness config={makeConfig()} row={{ ...row, name: "Testing" }} />);
    const heading = await screen.findByRole("heading", { name: "Testing" });

    expect(document.querySelector(".board-drawer__eyebrow")).toBeNull();
    expect(screen.queryByText(/· Item/)).not.toBeInTheDocument();
    expect(heading.closest(".board-drawer__header")).toHaveAttribute("data-compact");
  });

  test("a name with blank lines reads as one heading, not a detached second title", async () => {
    render(<DrawerHarness config={makeConfig()} row={{ ...row, name: "Browser width bug (specifically for People)\n\nTesting" }} />);
    const heading = await screen.findByRole("heading", { name: /^Browser width bug/ });
    const header = heading.closest(".board-drawer__header") as HTMLElement;

    expect(heading.textContent).toBe("Browser width bug (specifically for People)\nTesting");
    expect(within(header).getAllByRole("heading")).toHaveLength(1);
  });

  test("the tab bar comes right after the header", async () => {
    render(<DrawerHarness config={makeConfig()} row={row} />);
    const tablist = await screen.findByRole("tablist", { name: "Item views" });
    const header = document.querySelector(".board-drawer__header") as HTMLElement;

    expect(header.nextElementSibling).toBe(tablist.closest("nav"));
  });

  test("the header Updates button brings back the Updates tab", async () => {
    render(<DrawerHarness config={makeConfig()} row={row} />);
    fireEvent.click(await screen.findByRole("tab", { name: "Activity Log" }));
    expect(screen.getByRole("button", { name: "Show updates" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "Show updates" }));
    expect(screen.getByRole("tab", { name: "Updates" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Show updates" })).toHaveAttribute("aria-pressed", "true");
  });

  test("the close button sits before the title and closes the drawer", async () => {
    render(<DrawerHarness config={makeConfig()} row={row} />);
    const heading = await screen.findByRole("heading", { name: "Flex tasks" });
    const close_button = screen.getByRole("button", { name: "Close item" });
    expect(close_button.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(close_button);
    await waitFor(() => expect(screen.queryByRole("tablist", { name: "Item views" })).not.toBeInTheDocument());
  });
});
