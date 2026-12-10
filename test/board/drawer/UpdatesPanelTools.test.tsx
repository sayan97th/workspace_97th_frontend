import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { CommentFeedApi, DrawerActivityEntry, DrawerComment } from "@/components/board/drawer/types";

/*
 * The Updates tab with the real "Search | Filter" line (CommentFilterBar)
 * wired to UpdatesPanel's own filter and sort state. The thread card and the
 * composer need a real editor, so they are small stand ins here.
 */
vi.mock("@/components/board/drawer/CommentThread", () => ({
  default: ({ comment }: { comment: DrawerComment }) => <article data-testid="update">{comment.body}</article>,
}));

vi.mock("@/components/board/drawer/CommentComposer", () => ({
  default: () => <div data-testid="composer">Composer</div>,
}));

vi.mock("@/components/board/drawer/ScheduledCommentsPanel", () => ({ default: () => null }));
vi.mock("@/components/board/drawer/CommentPresenceIndicator", () => ({ default: () => null }));

const { default: UpdatesPanel } = await import("@/components/board/drawer/UpdatesPanel");

const ana = { id: "1", name: "Ana", initials: "AN", avatar_seed: 1 };
const ben = { id: "2", name: "Ben", initials: "BE", avatar_seed: 2 };

const update = (body: string, posted_at_iso: string, overrides: Partial<DrawerComment> = {}): DrawerComment => ({
  id: body,
  author: ana,
  posted_at: "",
  posted_at_iso,
  body,
  seen: false,
  seen_by: [],
  attachments: [],
  replies: [],
  view_count: 0,
  liked_by_me: false,
  like_count: 0,
  reactions: [],
  ...overrides,
});

const status_change: DrawerActivityEntry = {
  id: "activity",
  actor: ana,
  verb: "changed status",
  occurred_at: "",
  occurred_at_iso: "2026-12-02T12:00:00Z",
  accent_color: "#000",
};

const noop = () => {};

const createDrawer = (comments: DrawerComment[], overrides: Partial<CommentFeedApi> = {}): CommentFeedApi =>
  new Proxy(
    {
      comments,
      activity_log: [status_change],
      comments_loading: false,
      comments_error: null,
      current_user: ana,
      board_id: undefined,
      composer_text: "",
      pending_update_count: 0,
      reply_text_by_comment: {},
      notified_people_by_target: {},
      mentionable_people: [],
      collaboration: {},
      postComment: vi.fn(),
      loadPendingUpdates: vi.fn(),
      ...overrides,
    } as Record<string, unknown>,
    { get: (target, key: string) => (key in target ? target[key] : noop) }
  ) as unknown as CommentFeedApi;

const kickoff = update("Kickoff notes", "2026-12-01T09:00:00Z");
const budget = update("Budget review", "2026-12-02T09:00:00Z", { author: ben, mentioned_user_ids: ["1"] });
const spec = update("Spec draft", "2026-12-03T09:00:00Z", { pinned: true, is_resolved: true });
const threads = [kickoff, budget, spec];

const renderedBodies = () => screen.queryAllByTestId("update").map((node) => node.textContent);
const openMenu = () => fireEvent.click(screen.getByRole("button", { name: /^Filter and sort updates/ }));

describe("Updates tab tools line", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("sits above the composer, and the feed follows the composer with no toolbar in between", () => {
    render(<UpdatesPanel drawer={createDrawer(threads)} />);

    const search_link = screen.getByRole("button", { name: "Search updates" });
    const composer = screen.getByTestId("composer");
    const first_update = screen.getAllByTestId("update")[0];

    expect(search_link.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(composer.compareDocumentPosition(first_update) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Mentions me")).not.toBeInTheDocument();
    expect(screen.queryByText("Newest first")).not.toBeInTheDocument();
  });

  test("is not shown at all while the item has no updates", () => {
    render(<UpdatesPanel drawer={createDrawer([])} />);

    expect(screen.getByTestId("composer")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Search updates" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Filter and sort updates/ })).not.toBeInTheDocument();
  });

  test("the default view keeps pinned on top, newest first, with the activity log mixed in", () => {
    render(<UpdatesPanel drawer={createDrawer(threads)} />);

    expect(renderedBodies()).toEqual(["Spec draft", "Budget review", "Kickoff notes"]);
    expect(screen.getByText(/changed status/)).toBeInTheDocument();
  });

  test("searching narrows the feed, hides the activity log and shows N of M", () => {
    vi.useFakeTimers();
    render(<UpdatesPanel drawer={createDrawer(threads)} />);

    fireEvent.click(screen.getByRole("button", { name: "Search updates" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Search updates" }), { target: { value: "budget" } });
    act(() => vi.advanceTimersByTime(250));

    expect(renderedBodies()).toEqual(["Budget review"]);
    expect(screen.queryByText(/changed status/)).not.toBeInTheDocument();
    expect(screen.getByText("1 of 3 updates")).toBeInTheDocument();
  });

  test("Mentions me from the menu keeps only threads that tag the viewer, and Clear brings everything back", () => {
    render(<UpdatesPanel drawer={createDrawer(threads)} />);

    openMenu();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Mentions me" }));
    expect(renderedBodies()).toEqual(["Budget review"]);
    expect(screen.getByRole("button", { name: "Filter and sort updates, 1 applied" })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(renderedBodies()).toEqual(["Spec draft", "Budget review", "Kickoff notes"]);
    expect(screen.getByText(/changed status/)).toBeInTheDocument();
  });

  test("Person narrows the feed to what that person wrote", () => {
    render(<UpdatesPanel drawer={createDrawer(threads)} />);

    openMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Ben" }));

    expect(renderedBodies()).toEqual(["Budget review"]);
  });

  test("Hide resolved is offered once a thread is resolved and drops it", () => {
    render(<UpdatesPanel drawer={createDrawer(threads)} />);

    openMenu();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Hide resolved (1)" }));

    expect(renderedBodies()).toEqual(["Budget review", "Kickoff notes"]);
  });

  test("a filter that matches nothing says so", () => {
    render(<UpdatesPanel drawer={createDrawer(threads)} />);

    openMenu();
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "With files" }));

    expect(renderedBodies()).toEqual([]);
    expect(screen.getByText("No updates match these filters.")).toBeInTheDocument();
  });

  test("Oldest first from the menu reverses the feed, keeps pinned on top and is remembered", () => {
    render(<UpdatesPanel drawer={createDrawer(threads)} />);

    openMenu();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Oldest first" }));

    expect(renderedBodies()).toEqual(["Spec draft", "Kickoff notes", "Budget review"]);
    expect(localStorage.getItem("comment-sort-order:v2:item-drawer")).toBe("oldest");
  });
});
