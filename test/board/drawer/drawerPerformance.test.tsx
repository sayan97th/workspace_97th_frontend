import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useRef } from "react";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import BoardItemDrawerHost, { CLOSED_DRAWER_SUMMARY, type BoardItemDrawerHandle, type BoardItemDrawerSummary } from "@/components/board/drawer/BoardItemDrawerHost";
import { useBoardItemDrawer } from "@/components/board/drawer/useBoardItemDrawer";
import { useProgressiveCount } from "@/components/board/drawer/useProgressiveCount";
import type { BoardItemDrawerConfig } from "@/components/board/drawer/types";
import { createDashboardItemPanelCoordinator } from "@/components/dashboard/itemPanelCoordinator";

// Large boards (30,000+ items) and dashboards stacking many boards: the item drawer must not
// make the board render on each keystroke, fetch board wide data before it is used, or draw
// a long history in one pass.

const { listBoardTeams, listComments, listAttachments } = vi.hoisted(() => ({
  listBoardTeams: vi.fn(),
  listComments: vi.fn(),
  listAttachments: vi.fn(),
}));
// Stable object: a fresh one per call would re-run every effect that depends on the session.
const auth_session = { user: { id: 1, full_name: "Ada Lovelace" } };
vi.mock("@/context/AuthContext", () => ({ useAuth: () => auth_session }));
const toast_api = { showToast: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock("@/components/ui/toast/ToastProvider", () => ({ useToast: () => toast_api }));
vi.mock("@/services/people.service", () => ({ peopleService: { listBoardTeams } }));
// Every other call an opened item makes (scheduled updates, drafts) answers with an empty list.
vi.mock("@/services/board-comments.service", () => ({
  boardCommentsService: new Proxy({}, { get: (_target, key) => (key === "listComments" ? listComments : () => Promise.resolve([])) }),
}));
vi.mock("@/services/board-item-attachments.service", () => ({ boardItemAttachmentsService: { listAttachments } }));

type Row = { id: number; name: string };

const current_user = { id: "1", name: "Ada Lovelace", initials: "AL", avatar_seed: 1 };

const makeConfig = (overrides: Partial<BoardItemDrawerConfig<Row>> = {}): BoardItemDrawerConfig<Row> => ({
  getRowId: (row) => String(row.id),
  getRowTitle: (row) => row.name,
  eyebrow_label: "Board · Item",
  current_user,
  mentionable_people: [current_user],
  getInitialComments: () => [],
  ...overrides,
});

beforeEach(() => {
  listBoardTeams.mockResolvedValue([]);
  listComments.mockResolvedValue([]);
  listAttachments.mockResolvedValue([]);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("BoardItemDrawerHost", () => {
  test("typing in the drawer renders only the drawer, never the board around it", () => {
    let board_renders = 0;
    const config = makeConfig();
    const Board = () => {
      board_renders += 1;
      const handle_ref = useRef<BoardItemDrawerHandle<Row>>(null);
      const summary_ref = useRef<BoardItemDrawerSummary>(CLOSED_DRAWER_SUMMARY);
      return (
        <>
          <button type="button" onClick={() => handle_ref.current?.openRow({ id: 7, name: "Launch plan" })}>
            Open
          </button>
          <BoardItemDrawerHost<Row> config={config} handle_ref={handle_ref} onSummaryChange={(summary) => (summary_ref.current = summary)}>
            {(drawer) =>
              drawer.is_open ? (
                <input aria-label="Update" value={drawer.composer_text} onChange={(event) => drawer.onComposerTextChange(event.target.value)} />
              ) : null
            }
          </BoardItemDrawerHost>
        </>
      );
    };

    render(<Board />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    const renders_after_open = board_renders;

    const input = screen.getByRole("textbox", { name: "Update" });
    for (const value of ["H", "He", "Hel", "Hell", "Hello"]) fireEvent.change(input, { target: { value } });

    expect(input).toHaveValue("Hello");
    expect(board_renders).toBe(renders_after_open);
  });

  test("reports the open item to the board only when it changes", () => {
    const summaries: BoardItemDrawerSummary[] = [];
    const handle_ref: { current: BoardItemDrawerHandle<Row> | null } = { current: null };
    const config = makeConfig();
    render(
      <BoardItemDrawerHost<Row> config={config} handle_ref={handle_ref} onSummaryChange={(summary) => summaries.push(summary)}>
        {() => null}
      </BoardItemDrawerHost>
    );

    act(() => handle_ref.current?.openRow({ id: 7, name: "Launch plan" }));
    act(() => handle_ref.current?.close());

    expect(summaries).toEqual([
      CLOSED_DRAWER_SUMMARY,
      { is_open: true, open_row_id: "7", open_row_title: "Launch plan" },
      CLOSED_DRAWER_SUMMARY,
    ]);
  });
});

describe("useBoardItemDrawer on a large board", () => {
  test("board wide extras wait for the first open item", async () => {
    const { result } = renderHook(() => useBoardItemDrawer(makeConfig({ board_id: 3 })));
    await act(async () => {});
    expect(listBoardTeams).not.toHaveBeenCalled();

    await act(async () => result.current.openRow({ id: 7, name: "Launch plan" }));
    expect(listBoardTeams).toHaveBeenCalledTimes(1);
  });

  test("the item list for # references is only built while the drawer is open", () => {
    const getReferenceItems = vi.fn(() => [{ id: "7", name: "Launch plan" }]);
    const { result } = renderHook(() => useBoardItemDrawer(makeConfig({ board_id: 3, getReferenceItems })));
    expect(getReferenceItems).not.toHaveBeenCalled();

    act(() => result.current.openRow({ id: 7, name: "Launch plan" }));
    expect(result.current.reference_items_with_links).toEqual([{ id: "7", name: "Launch plan", href: "/boards/3/pulses/7" }]);

    const calls_while_open = getReferenceItems.mock.calls.length;
    act(() => result.current.onComposerTextChange("Typing"));
    expect(getReferenceItems).toHaveBeenCalledTimes(calls_while_open);
  });

  test("the open row is looked up in the board once, not on every keystroke", () => {
    const resolveRow = vi.fn((row: Row) => row);
    const { result } = renderHook(() => useBoardItemDrawer(makeConfig({ resolveRow })));
    act(() => result.current.openRow({ id: 7, name: "Launch plan" }));
    const lookups = resolveRow.mock.calls.length;

    act(() => result.current.onComposerTextChange("A"));
    act(() => result.current.onComposerTextChange("AB"));

    expect(resolveRow).toHaveBeenCalledTimes(lookups);
  });
});

describe("useProgressiveCount", () => {
  let intersect: (() => void) | null = null;

  beforeEach(() => {
    intersect = null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private readonly callback: IntersectionObserverCallback) {}
        observe() {
          intersect = () => this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        }
        disconnect() {}
      }
    );
  });

  type WindowProps = { total: number; reset_key: string; min_count?: number };

  // Renders the sentinel like the Updates feed does, and exposes the hook's latest result.
  const renderWindow = (props: WindowProps) => {
    const result: { current: ReturnType<typeof useProgressiveCount> | null } = { current: null };
    const Feed = (current: WindowProps) => {
      const progressive = useProgressiveCount({ ...current, page_size: 20, root_selector: ".feed" });
      result.current = progressive;
      return <div className="feed">{progressive.has_more && <div ref={progressive.attachSentinel} />}</div>;
    };
    const view = render(<Feed {...props} />);
    return { result: result as { current: ReturnType<typeof useProgressiveCount> }, rerender: (next: WindowProps) => view.rerender(<Feed {...next} />) };
  };

  test("shows the first page, then the next one as the end nears", () => {
    const { result } = renderWindow({ total: 50, reset_key: "item-1" });
    expect(result.current.visible_count).toBe(20);

    act(() => intersect?.());
    expect(result.current.visible_count).toBe(40);
    act(() => intersect?.());
    expect(result.current.visible_count).toBe(50);
    expect(result.current.has_more).toBe(false);
  });

  test("another item starts over, and a deep linked entry is always reachable", () => {
    const { result, rerender } = renderWindow({ total: 50, reset_key: "item-1" });
    act(() => intersect?.());
    expect(result.current.visible_count).toBe(40);

    rerender({ total: 50, reset_key: "item-2" });
    expect(result.current.visible_count).toBe(20);

    rerender({ total: 50, reset_key: "item-2", min_count: 35 });
    expect(result.current.visible_count).toBe(35);
  });

  test("without IntersectionObserver everything renders", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const { result } = renderWindow({ total: 50, reset_key: "item-1" });
    expect(result.current.visible_count).toBe(50);
  });
});

describe("Dashboard item panel coordinator", () => {
  test("one board opening its panel closes the one another board had open", () => {
    const coordinator = createDashboardItemPanelCoordinator();
    const close_first = vi.fn();
    const close_second = vi.fn();

    coordinator.claim(1, close_first);
    coordinator.claim(1, close_first);
    expect(close_first).not.toHaveBeenCalled();

    coordinator.claim(2, close_second);
    expect(close_first).toHaveBeenCalledTimes(1);
    expect(close_second).not.toHaveBeenCalled();
  });
});
