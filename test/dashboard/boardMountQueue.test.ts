import { afterEach, describe, expect, test, vi } from "vitest";
import { createBoardMountQueue } from "@/components/dashboard/boardMountQueue";

afterEach(() => {
  vi.useRealTimers();
});

describe("createBoardMountQueue", () => {
  test("lets only max_active boards load at once, in the order they asked", () => {
    const queue = createBoardMountQueue({ max_active: 2 });
    const granted: number[] = [];
    [1, 2, 3, 4].forEach((board_id) => queue.request(board_id, () => granted.push(board_id)));

    expect(granted).toEqual([1, 2]);
    queue.release(1);
    expect(granted).toEqual([1, 2, 3]);
    queue.release(3);
    expect(granted).toEqual([1, 2, 3, 4]);
  });

  test("a board that stops waiting leaves the line without taking a slot", () => {
    const queue = createBoardMountQueue({ max_active: 1 });
    const granted: number[] = [];
    queue.request(1, () => granted.push(1));
    const cancel = queue.request(2, () => granted.push(2));
    queue.request(3, () => granted.push(3));

    cancel();
    queue.release(1);
    expect(granted).toEqual([1, 3]);
  });

  test("a board that never reports frees its slot after the timeout", () => {
    vi.useFakeTimers();
    const queue = createBoardMountQueue({ max_active: 1, slot_timeout_ms: 1000 });
    const granted: number[] = [];
    queue.request(1, () => granted.push(1));
    queue.request(2, () => granted.push(2));

    vi.advanceTimersByTime(999);
    expect(granted).toEqual([1]);
    vi.advanceTimersByTime(1);
    expect(granted).toEqual([1, 2]);
  });

  test("releasing a board that holds no slot changes nothing", () => {
    const queue = createBoardMountQueue({ max_active: 1 });
    const granted: number[] = [];
    queue.request(1, () => granted.push(1));
    queue.request(2, () => granted.push(2));

    queue.release(7);
    expect(granted).toEqual([1]);
  });
});
