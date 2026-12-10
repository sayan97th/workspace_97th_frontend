import { describe, expect, test } from "vitest";
import {
  commentAuthors,
  countActiveCommentFilters,
  countResolvedComments,
  default_comment_filters,
  filterComments,
  markdownToPlainText,
  type CommentFilters,
} from "@/components/board/drawer/commentFilters";
import type { DrawerAttachment, DrawerComment, DrawerReply } from "@/components/board/drawer/types";

const ana = { id: "1", name: "Ana", initials: "AN", avatar_seed: 1 };
const ben = { id: "2", name: "Ben", initials: "BE", avatar_seed: 2 };
const deleted_user = { id: "0", name: "Deleted user", initials: "?", avatar_seed: 0 };
const VIEWER_ID = "1";

const reply = (id: string, overrides: Partial<DrawerReply> = {}): DrawerReply => ({
  id,
  author: ben,
  posted_at: "",
  body: id,
  view_count: 0,
  liked_by_me: false,
  like_count: 0,
  reactions: [],
  ...overrides,
});

const update = (id: string, overrides: Partial<DrawerComment> = {}): DrawerComment => ({
  id,
  author: ana,
  posted_at: "",
  body: id,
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

const file: DrawerAttachment = { id: "f1", file_name: "spec.pdf", download_url: "/spec.pdf", tag: "PDF", tag_color: "#e2445c", media_kind: "file" };

const filtersWith = (patch: Partial<CommentFilters>): CommentFilters => ({ ...default_comment_filters, ...patch });
const idsOf = (comments: DrawerComment[]) => comments.map((comment) => comment.id);

describe("countActiveCommentFilters", () => {
  test("is zero for the defaults and for a blank search", () => {
    expect(countActiveCommentFilters(default_comment_filters)).toBe(0);
    expect(countActiveCommentFilters(filtersWith({ search: "   " }))).toBe(0);
  });

  test("counts every narrowing option once", () => {
    const all_on = filtersWith({
      search: "budget",
      author_id: "2",
      only_pinned: true,
      only_bookmarked: true,
      with_files: true,
      mentioning_me: true,
      only_unresolved: true,
    });
    expect(countActiveCommentFilters(all_on)).toBe(7);
  });
});

describe("filterComments", () => {
  const plain = update("plain");
  const pinned = update("pinned", { pinned: true });
  const with_file = update("with-file", { attachments: [file] });
  const resolved = update("resolved", { is_resolved: true });
  const bookmarked_reply = update("bookmarked-reply", { replies: [reply("r1", { bookmarked_by_me: true })] });
  const mention_in_reply = update("mention-in-reply", { replies: [reply("r2", { mentioned_user_ids: [VIEWER_ID] })] });
  const by_ben = update("by-ben", { author: ben });
  const all = [plain, pinned, with_file, resolved, bookmarked_reply, mention_in_reply, by_ben];

  test("returns the same list untouched while nothing is on", () => {
    expect(filterComments(all, default_comment_filters, VIEWER_ID)).toBe(all);
  });

  test("Pinned keeps only pinned updates", () => {
    expect(idsOf(filterComments(all, filtersWith({ only_pinned: true }), VIEWER_ID))).toEqual(["pinned"]);
  });

  test("With files keeps only updates that carry attachments", () => {
    expect(idsOf(filterComments(all, filtersWith({ with_files: true }), VIEWER_ID))).toEqual(["with-file"]);
  });

  test("Hide resolved drops resolved threads", () => {
    expect(idsOf(filterComments(all, filtersWith({ only_unresolved: true }), VIEWER_ID))).not.toContain("resolved");
  });

  test("Bookmarked matches a thread through a bookmarked reply", () => {
    expect(idsOf(filterComments(all, filtersWith({ only_bookmarked: true }), VIEWER_ID))).toEqual(["bookmarked-reply"]);
  });

  test("Mentions me matches a thread through a reply that tags the viewer", () => {
    expect(idsOf(filterComments(all, filtersWith({ mentioning_me: true }), VIEWER_ID))).toEqual(["mention-in-reply"]);
    expect(filterComments(all, filtersWith({ mentioning_me: true }), "99")).toEqual([]);
  });

  test("Person matches threads where that person wrote the update or a reply", () => {
    expect(idsOf(filterComments(all, filtersWith({ author_id: "2" }), VIEWER_ID))).toEqual(["bookmarked-reply", "mention-in-reply", "by-ben"]);
  });

  test("search needs every term, ignores case and reads the Markdown as plain text", () => {
    const markdown = update("markdown", { body: "Check the **Budget** in [the sheet](https://example.com/q4)" });
    const threads = [plain, markdown];

    expect(idsOf(filterComments(threads, filtersWith({ search: "budget SHEET" }), VIEWER_ID))).toEqual(["markdown"]);
    expect(filterComments(threads, filtersWith({ search: "budget missing" }), VIEWER_ID)).toEqual([]);
    expect(filterComments(threads, filtersWith({ search: "example.com" }), VIEWER_ID)).toEqual([]);
  });

  test("search also matches the author name and the replies", () => {
    expect(idsOf(filterComments([plain, by_ben], filtersWith({ search: "ben" }), VIEWER_ID))).toEqual(["by-ben"]);
    expect(idsOf(filterComments(all, filtersWith({ search: "r2" }), VIEWER_ID))).toEqual(["mention-in-reply"]);
  });

  test("options combine, every one must pass", () => {
    const pinned_with_file = update("pinned-with-file", { pinned: true, attachments: [file] });
    const result = filterComments([...all, pinned_with_file], filtersWith({ only_pinned: true, with_files: true }), VIEWER_ID);
    expect(idsOf(result)).toEqual(["pinned-with-file"]);
  });

  test("keeps the original order", () => {
    const result = filterComments([by_ben, plain, pinned], filtersWith({ only_unresolved: true }), VIEWER_ID);
    expect(idsOf(result)).toEqual(["by-ben", "plain", "pinned"]);
  });
});

describe("commentAuthors", () => {
  test("lists each writer once, sorted by name, and leaves deleted users out", () => {
    const threads = [
      update("a", { author: ben, replies: [reply("r", { author: ana }), reply("r-again", { author: ben })] }),
      update("b", { author: deleted_user }),
    ];
    expect(commentAuthors(threads)).toEqual([
      { id: "1", name: "Ana" },
      { id: "2", name: "Ben" },
    ]);
  });
});

describe("markdownToPlainText", () => {
  test("keeps the words and drops syntax, link targets and image URLs", () => {
    expect(markdownToPlainText("# Title\n- **bold** item\n![diagram](https://x.dev/a.png) [docs](https://x.dev)")).toBe("Title bold item diagram docs");
  });
});

describe("countResolvedComments", () => {
  test("counts only resolved threads", () => {
    expect(countResolvedComments([update("a", { is_resolved: true }), update("b"), update("c", { is_resolved: true })])).toBe(2);
  });
});
