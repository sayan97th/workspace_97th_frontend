import type { FeedUpdateDto } from "@/types/feed";

/** The signed in viewer in the feed suites. */
export const VIEWER_ID = 57;

/** A teammate who posts updates and replies. */
export const TEAMMATE_ID = 2;

export const viewer_actor = { id: VIEWER_ID, name: "Tester QA", avatar_url: null };
export const teammate_actor = { id: TEAMMATE_ID, name: "Anna Patterson", avatar_url: null };

/** A feed update as the API returns it: unread, by the teammate, concerning nobody unless overridden. */
export const makeFeedDto = (id: string, overrides: Partial<FeedUpdateDto> = {}): FeedUpdateDto => ({
  id,
  thread_id: id,
  actor: teammate_actor,
  body: `Body of ${id}`,
  created_at: "2026-12-09T10:00:00Z",
  board: { id: 4, name: "Launch", parent_name: null },
  item: { id: 9, name: "Kickoff deck" },
  link: `/boards/4/pulses/9?comment=${id}`,
  view_count: 0,
  is_reply: false,
  is_unread: true,
  is_mentioned: false,
  is_bookmarked: false,
  mentioned_user_ids: [],
  mentions: [],
  pinned: false,
  is_following_item: false,
  is_following_board: false,
  activity: [],
  activity_total: 0,
  like_count: 0,
  liked_by_me: false,
  likers: [],
  reactions: [],
  ...overrides,
});

/** A reply by the teammate inside `thread_id`. */
export const makeFeedReplyDto = (id: string, thread_id: string, overrides: Partial<FeedUpdateDto> = {}): FeedUpdateDto =>
  makeFeedDto(id, { thread_id, is_reply: true, ...overrides });

/**
 * A thread the viewer started with `reply_count` unread teammate replies,
 * each one counts in the viewer's inbox bubble.
 */
export const makeViewerThreadDto = (id: string, reply_count: number, overrides: Partial<FeedUpdateDto> = {}): FeedUpdateDto =>
  makeFeedDto(id, {
    actor: viewer_actor,
    is_unread: false,
    replies: Array.from({ length: reply_count }, (_, index) => makeFeedReplyDto(`${id}-r${index + 1}`, id)),
    ...overrides,
  });
