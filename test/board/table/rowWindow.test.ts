import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { isNearScrollView, observeRowWindow, watchHiddenBlock } from "@/components/board/table/rowWindow";
import { BOARD_SCROLL_ROOT_ATTRIBUTE, findScrollRoot } from "@/components/board/table/scrollRoot";

// Row windowing regression: blocks of rows stayed empty spacers on screen while scrolling slowly.

const setRect = (node: Element, top: number, height: number) => {
  node.getBoundingClientRect = () => ({ top, bottom: top + height, height, width: 800, left: 0, right: 800, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
};

const makeScroller = () => {
  const scroller = document.createElement("div");
  scroller.style.overflowY = "auto";
  const node = document.createElement("div");
  scroller.appendChild(node);
  document.body.appendChild(scroller);
  setRect(scroller, 0, 800);
  return { scroller, node };
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("findScrollRoot", () => {
  test("uses the nearest scrolling ancestor, not the page", () => {
    const { scroller, node } = makeScroller();
    expect(findScrollRoot(node)).toBe(scroller);
  });

  test("a marked root still wins", () => {
    const { scroller, node } = makeScroller();
    const marked = document.createElement("div");
    marked.setAttribute(BOARD_SCROLL_ROOT_ATTRIBUTE, "");
    document.body.appendChild(marked);
    marked.appendChild(scroller);
    expect(findScrollRoot(node)).toBe(marked);
  });

  test("no scrolling ancestor gives the page", () => {
    const node = document.createElement("div");
    document.body.appendChild(node);
    expect(findScrollRoot(node)).toBeNull();
  });
});

describe("isNearScrollView", () => {
  test("near inside the margin, far past it, unknown without a layout box", () => {
    const { scroller, node } = makeScroller();
    setRect(node, 2500, 300);
    expect(isNearScrollView(node, scroller)).toBe(true);
    setRect(node, 3000, 300);
    expect(isNearScrollView(node, scroller)).toBe(false);
    node.getBoundingClientRect = () => ({ top: 0, bottom: 0, height: 0, width: 0 }) as DOMRect;
    expect(isNearScrollView(node, scroller)).toBeNull();
  });
});

describe("observeRowWindow", () => {
  let callback: IntersectionObserverCallback = () => {};
  let options: IntersectionObserverInit | undefined;
  const original = globalThis.IntersectionObserver;

  beforeEach(() => {
    globalThis.IntersectionObserver = class {
      constructor(cb: IntersectionObserverCallback, init?: IntersectionObserverInit) {
        callback = cb;
        options = init;
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    globalThis.IntersectionObserver = original;
  });

  const send = (...states: boolean[]) =>
    callback(
      states.map((is_intersecting) => ({ isIntersecting: is_intersecting, boundingClientRect: { height: 360 } }) as IntersectionObserverEntry),
      {} as IntersectionObserver
    );

  test("observes against the board's own scroll box with a vertical margin", () => {
    const { scroller, node } = makeScroller();
    observeRowWindow(node, vi.fn(), vi.fn());
    expect(options?.root).toBe(scroller);
    expect(options?.rootMargin).toBe("2000px 100000px");
  });

  test("the newest of several entries decides", () => {
    const { node } = makeScroller();
    setRect(node, 5000, 360);
    const onNear = vi.fn();
    const onFar = vi.fn();
    observeRowWindow(node, onNear, onFar);
    send(false, true);
    expect(onNear).toHaveBeenCalledTimes(1);
    expect(onFar).not.toHaveBeenCalled();
  });

  test("a late far report for a block back near view is ignored", () => {
    const { node } = makeScroller();
    setRect(node, 100, 360);
    const onFar = vi.fn();
    observeRowWindow(node, vi.fn(), onFar);
    send(false);
    expect(onFar).not.toHaveBeenCalled();

    setRect(node, 5000, 360);
    send(false);
    expect(onFar).toHaveBeenCalledWith(360);
  });
});

describe("watchHiddenBlock", () => {
  beforeEach(() => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      cb(0);
      return 1;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("a hidden block comes back once a scroll brings it near, even without an observer report", () => {
    const { scroller, node } = makeScroller();
    setRect(node, 5000, 360);
    const onNear = vi.fn();
    const stop = watchHiddenBlock(node, onNear);

    scroller.dispatchEvent(new Event("scroll"));
    expect(onNear).not.toHaveBeenCalled();

    setRect(node, 1500, 360);
    scroller.dispatchEvent(new Event("scroll"));
    expect(onNear).toHaveBeenCalledTimes(1);

    scroller.dispatchEvent(new Event("scroll"));
    expect(onNear).toHaveBeenCalledTimes(1);
    stop();
  });
});
