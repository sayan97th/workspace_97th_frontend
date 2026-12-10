import { afterEach, describe, expect, test, vi } from "vitest";
import { createRequestCache } from "@/lib/request-cache";

afterEach(() => {
  vi.useRealTimers();
});

describe("createRequestCache", () => {
  test("calls made at the same time share one request", async () => {
    const cache = createRequestCache<string[]>(0);
    const load = vi.fn(async () => ["Ana"]);

    const [first, second] = await Promise.all([cache.get("members", load), cache.get("members", load)]);

    expect(load).toHaveBeenCalledTimes(1);
    expect(first).toEqual(["Ana"]);
    expect(second).toBe(first);
  });

  test("an answer is reused for the reuse window, then asked again", async () => {
    vi.useFakeTimers();
    const cache = createRequestCache<number>(1000);
    let calls = 0;
    const load = async () => ++calls;

    await cache.get("roster", load);
    vi.advanceTimersByTime(500);
    expect(await cache.get("roster", load)).toBe(1);
    vi.advanceTimersByTime(600);
    expect(await cache.get("roster", load)).toBe(2);
  });

  test("with no reuse window a settled answer is never reused", async () => {
    const cache = createRequestCache<number>(0);
    let calls = 0;
    const load = async () => ++calls;

    await cache.get("board", load);
    expect(await cache.get("board", load)).toBe(2);
  });

  test("a failed request is not kept, the next call tries again", async () => {
    const cache = createRequestCache<string>(60_000);
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce("ok");

    await expect(cache.get("roster", load)).rejects.toThrow("offline");
    expect(await cache.get("roster", load)).toBe("ok");
    expect(load).toHaveBeenCalledTimes(2);
  });

  test("clear forgets a key so a write is seen right away", async () => {
    const cache = createRequestCache<number>(60_000);
    let calls = 0;
    const load = async () => ++calls;

    await cache.get("roster", load);
    cache.clear("roster");
    expect(await cache.get("roster", load)).toBe(2);
  });
});
