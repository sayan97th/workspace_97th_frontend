/**
 * Mounts a dashboard's connected boards a few at a time.
 *
 * A board out of sight normally waits until it scrolls near (see `DashboardLazyBoard`), but an
 * active dashboard filter needs every board's match count, so every board must load. Mounting
 * 50 boards at once fired hundreds of requests together and froze the page. The queue lets
 * `max_active` boards load at the same time, in the order they asked (top of the dashboard
 * first); a board frees its slot once it reports its match count (`release`), or after
 * `slot_timeout_ms` so one slow board never holds the rest back.
 */
export type BoardMountQueue = {
  /** Asks for a slot, `onGrant` runs once it is this board's turn. Returns a cancel for a board that stops waiting. */
  request: (board_id: number, onGrant: () => void) => () => void;
  /** The board finished its first load (or left the page): the next waiting board may start. */
  release: (board_id: number) => void;
};

export type BoardMountQueueOptions = {
  max_active?: number;
  slot_timeout_ms?: number;
};

export const DEFAULT_MAX_ACTIVE_BOARD_MOUNTS = 2;
export const DEFAULT_BOARD_SLOT_TIMEOUT_MS = 4000;

export const createBoardMountQueue = ({
  max_active = DEFAULT_MAX_ACTIVE_BOARD_MOUNTS,
  slot_timeout_ms = DEFAULT_BOARD_SLOT_TIMEOUT_MS,
}: BoardMountQueueOptions = {}): BoardMountQueue => {
  const waiting: { board_id: number; onGrant: () => void }[] = [];
  const active = new Map<number, ReturnType<typeof setTimeout>>();

  const release = (board_id: number) => {
    const timeout = active.get(board_id);
    if (timeout === undefined) return;
    clearTimeout(timeout);
    active.delete(board_id);
    pump();
  };

  const pump = () => {
    while (active.size < max_active && waiting.length > 0) {
      const next = waiting.shift()!;
      active.set(
        next.board_id,
        setTimeout(() => release(next.board_id), slot_timeout_ms)
      );
      next.onGrant();
    }
  };

  return {
    request(board_id, onGrant) {
      const entry = { board_id, onGrant };
      waiting.push(entry);
      pump();
      return () => {
        const index = waiting.indexOf(entry);
        if (index >= 0) waiting.splice(index, 1);
      };
    },
    release,
  };
};
