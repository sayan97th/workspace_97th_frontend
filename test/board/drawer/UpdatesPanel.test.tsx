import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { CommentFeedApi, DrawerActivityEntry, DrawerComment } from "@/components/board/drawer/types";

/*
 * The thread card, composer and filter bar have their own tests and need a
 * real editor, so they are replaced by small stand ins: this suite only checks
 * the order the Updates feed renders its updates in.
 */
vi.mock("@/components/board/drawer/CommentThread", () => ({
  default: ({ comment }: { comment: DrawerComment }) => (
    <article data-testid="update" data-pinned={comment.pinned ? "" : undefined}>
      {comment.body}
    </article>
  ),
}));

vi.mock("@/components/board/drawer/CommentComposer", () => ({
  default: ({ onSubmit }: { onSubmit: () => void }) => (
    <button type="button" onClick={onSubmit}>
      Update
    </button>
  ),
}));

vi.mock("@/components/board/drawer/CommentFilterBar", () => ({
  default: ({ sort_order, onSortChange }: { sort_order: string; onSortChange: (order: string) => void }) => (
    <button type="button" onClick={() => onSortChange(sort_order === "newest" ? "oldest" : "newest")}>
      {sort_order === "newest" ? "Newest first" : "Oldest first"}
    </button>
  ),
}));

vi.mock("@/components/board/drawer/ScheduledCommentsPanel", () => ({ default: () => null }));
vi.mock("@/components/board/drawer/CommentPresenceIndicator", () => ({ default: () => null }));

const { default: UpdatesPanel } = await import("@/components/board/drawer/UpdatesPanel");

const author = { id: "1", name: "Ana", initials: "AN", avatar_seed: 1 };

const update = (body: string, posted_at_iso: string | undefined, pinned = false): DrawerComment => ({
  id: body,
  author,
  posted_at: "",
  posted_at_iso,
  body,
  pinned,
  seen: false,
  seen_by: [],
  attachments: [],
  replies: [],
  view_count: 0,
  liked_by_me: false,
  like_count: 0,
  reactions: [],
});

const activity = (verb: string, occurred_at_iso: string): DrawerActivityEntry => ({
  id: verb,
  actor: author,
  verb,
  occurred_at: "",
  occurred_at_iso,
  accent_color: "#000",
});

const noop = () => {};

const createDrawer = (comments: DrawerComment[], overrides: Partial<CommentFeedApi> = {}): CommentFeedApi =>
  new Proxy(
    {
      comments,
      activity_log: [],
      comments_loading: false,
      comments_error: null,
      current_user: author,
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
    // Every other drawer callback is irrelevant to ordering, any read gets a no op.
    { get: (target, key: string) => (key in target ? target[key] : noop) }
  ) as unknown as CommentFeedApi;

const renderedBodies = () => screen.getAllByTestId("update").map((node) => node.textContent);

const older = update("Older", "2026-12-01T09:00:00Z");
const middle = update("Middle", "2026-12-02T09:00:00Z");
const newest = update("Newest", "2026-12-03T09:00:00Z");

describe("UpdatesPanel order", () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });

  test("shows the newest update first by default", () => {
    render(<UpdatesPanel drawer={createDrawer([older, newest, middle])} />);
    expect(renderedBodies()).toEqual(["Newest", "Middle", "Older"]);
  });

  test("a newly added update appears at the top, not below the older ones", () => {
    const { rerender } = render(<UpdatesPanel drawer={createDrawer([older, middle])} />);
    const just_posted = update("Just posted", "2026-12-04T10:00:00Z");

    rerender(<UpdatesPanel drawer={createDrawer([older, middle, just_posted])} />);

    expect(renderedBodies()[0]).toBe("Just posted");
  });

  test("an optimistic update with no server timestamp yet still lands at the top", () => {
    render(<UpdatesPanel drawer={createDrawer([older, newest, update("Sending", undefined)])} />);
    expect(renderedBodies()[0]).toBe("Sending");
  });

  test("pinned updates stay above every other update, even newer ones", () => {
    const old_pinned = update("Old pinned", "2026-11-01T09:00:00Z", true);
    const new_pinned = update("New pinned", "2026-11-02T09:00:00Z", true);
    render(<UpdatesPanel drawer={createDrawer([older, old_pinned, newest, new_pinned])} />);

    expect(renderedBodies()).toEqual(["New pinned", "Old pinned", "Newest", "Older"]);
    expect(screen.getByText("Pinned")).toBeInTheDocument();
  });

  test("a new update lands under the pinned ones", () => {
    const pinned = update("Pinned note", "2026-11-01T09:00:00Z", true);
    render(<UpdatesPanel drawer={createDrawer([pinned, older, update("Just posted", "2026-12-04T10:00:00Z")])} />);

    expect(renderedBodies()).toEqual(["Pinned note", "Just posted", "Older"]);
  });

  test("the item activity log is interleaved by date, newest first", () => {
    render(
      <UpdatesPanel
        drawer={createDrawer([older, newest], { activity_log: [activity("changed the status", "2026-12-02T09:00:00Z")] })}
      />
    );
    const panel = document.querySelector(".board-drawer__scroll") as HTMLElement;
    const order = Array.from(panel.querySelectorAll("[data-testid='update'], .board-drawer__activity")).map((node) =>
      node.textContent?.includes("changed the status") ? "activity" : node.textContent
    );

    expect(order).toEqual(["Newest", "activity", "Older"]);
  });

  test("switching to oldest first reverses the feed but keeps pinned on top, and the choice is remembered", () => {
    const pinned = update("Pinned note", "2026-12-05T09:00:00Z", true);
    render(<UpdatesPanel drawer={createDrawer([pinned, older, newest])} />);

    fireEvent.click(screen.getByRole("button", { name: "Newest first" }));

    expect(renderedBodies()).toEqual(["Pinned note", "Older", "Newest"]);
    expect(localStorage.getItem("comment-sort-order:v2:item-drawer")).toBe("oldest");
  });

  test("an old saved oldest first choice no longer applies", () => {
    localStorage.setItem("comment-sort-order:item-drawer", "oldest");
    render(<UpdatesPanel drawer={createDrawer([older, newest])} />);
    expect(renderedBodies()).toEqual(["Newest", "Older"]);
  });

  test("posting an update sends it and scrolls the feed to the top", () => {
    const drawer = createDrawer([older]);
    render(<UpdatesPanel drawer={drawer} />);

    fireEvent.click(screen.getByRole("button", { name: "Update" }));

    expect(drawer.postComment).toHaveBeenCalledTimes(1);
    expect(Element.prototype.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  test("posting while reading oldest first does not jump to the top", () => {
    localStorage.setItem("comment-sort-order:v2:item-drawer", "oldest");
    const drawer = createDrawer([older]);
    render(<UpdatesPanel drawer={drawer} />);

    fireEvent.click(screen.getByRole("button", { name: "Update" }));

    expect(drawer.postComment).toHaveBeenCalledTimes(1);
    expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
  });

  test("the pending updates pill sits above the feed when newest first", () => {
    render(<UpdatesPanel drawer={createDrawer([older], { pending_update_count: 2 })} />);
    const panel = document.querySelector(".board-drawer__scroll") as HTMLElement;
    const pill = within(panel).getByRole("button", { name: /2 new updates/ });
    const first_update = within(panel).getAllByTestId("update")[0];

    expect(pill.compareDocumentPosition(first_update) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
