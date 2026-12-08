import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useBoardToolbar } from "@/components/board/toolbar/useBoardToolbar";
import type { BoardToolbarConfig } from "@/components/board/toolbar/types";
import type { BoardColumn } from "@/components/board/types";
import { useBoardViewTabs, type UseBoardViewTabsConfig } from "@/hooks/useBoardViewTabs";
import type { BoardViewDto, BoardViewPersonalStateDto } from "@/types/board-content";

const service = vi.hoisted(() => ({
  saveView: vi.fn(),
  savePersonalViewState: vi.fn(),
  deletePersonalViewState: vi.fn(),
}));

vi.mock("@/services/board-content.service", () => ({ boardContentService: service }));

type Row = { id: string; name: string };

const ITEM_COLUMNS: BoardColumn[] = [
  { id: "name", label: "Item", width: 280, hideable: false },
  { id: "1", label: "Person", width: 140 },
  { id: "2", label: "Status", width: 140 },
];
const SUBITEM_COLUMNS: BoardColumn[] = [{ id: "11", label: "Owner", width: 140 }];

const TOOLBAR_CONFIG: BoardToolbarConfig<Row> = {
  columns: ITEM_COLUMNS,
  default_groups: [{ id: "g1", name: "Q1", accent_color: "#000", rows: [] }],
  getRowId: (row) => row.id,
  getColumnText: (row) => row.name,
  persons: [],
  getPersonIds: () => [],
  current_person_id: null,
  sort_options: [],
  group_by_options: [{ id: "default", label: "Default tables" }],
  filter_fields: [],
  subitem_columns: SUBITEM_COLUMNS,
};

const buildView = (id: number, patch: Partial<BoardViewDto> = {}): BoardViewDto => ({
  id,
  board_id: 1,
  label: `View ${id}`,
  view_type: "table",
  source_view_id: null,
  doc_content: null,
  chart_config: null,
  emoji: null,
  description: null,
  position: id,
  is_primary: id === 1,
  pinned: false,
  is_locked: false,
  locked_by_id: null,
  filter_state: null,
  sort_state: null,
  group_by_option_id: null,
  hidden_column_ids: null,
  pinned_column_ids: null,
  row_height: "single",
  header_height: "single",
  conditional_color_rules: null,
  created_at: null,
  updated_at: null,
  creator: null,
  ...patch,
});

type HarnessOptions = Omit<UseBoardViewTabsConfig, "board_id" | "toolbar" | "initial_views">;

const renderBoard = (views: BoardViewDto[], options: HarnessOptions = {}) =>
  renderHook(() => {
    const toolbar = useBoardToolbar(TOOLBAR_CONFIG);
    const tabs = useBoardViewTabs({ board_id: 1, initial_views: views, toolbar, ...options });
    return { toolbar, tabs };
  });

/** Lets the view replay, the auto save and the "remember my changes" timers run. */
const flush = async (ms = 1200) => {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  service.saveView.mockImplementation(async (_board_id: number, view_id: number, payload: Partial<BoardViewDto>) =>
    buildView(view_id, { ...payload, filter_state: null, sort_state: [], conditional_color_rules: [] } as Partial<BoardViewDto>)
  );
  service.savePersonalViewState.mockResolvedValue(undefined);
  service.deletePersonalViewState.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("hidden columns per view", () => {
  test("opening a view shows it with its saved hidden item and subitem columns", async () => {
    const { result } = renderBoard([buildView(1, { hidden_column_ids: ["2", "11"] })]);
    await flush(0);

    expect(result.current.toolbar.hidden_column_ids).toEqual(["2", "11"]);
    expect(result.current.tabs.is_dirty).toBe(false);
  });

  test("a view saved before any column was hidden shows every column", async () => {
    const { result } = renderBoard([buildView(1, { hidden_column_ids: null })]);
    await flush(0);

    expect(result.current.toolbar.hidden_column_ids).toEqual([]);
  });

  test("switching tabs restores each view's own hidden columns", async () => {
    const { result } = renderBoard([buildView(1, { hidden_column_ids: ["1", "11"] }), buildView(2, { hidden_column_ids: ["2"] })]);
    await flush(0);

    act(() => result.current.tabs.selectView(2));
    await flush(0);
    expect(result.current.toolbar.hidden_column_ids).toEqual(["2"]);

    act(() => result.current.tabs.selectView(1));
    await flush(0);
    expect(result.current.toolbar.hidden_column_ids).toEqual(["1", "11"]);
  });

  test("the viewer's remembered hidden columns win over the view as saved", async () => {
    const personal: BoardViewPersonalStateDto = { filter_state: null, sort_state: [], hidden_column_ids: ["11"], group_by_option_id: null };
    const { result } = renderBoard([buildView(1, { hidden_column_ids: ["1"] })], { initial_personal_states: { "1": personal } });
    await flush(0);

    expect(result.current.toolbar.hidden_column_ids).toEqual(["11"]);
    expect(result.current.tabs.has_personal_state).toBe(true);
  });

  test("an editor's change is saved to the view on its own, subitem columns included", async () => {
    const { result } = renderBoard([buildView(1)], { can_auto_save_view: true });
    await flush(0);

    act(() => result.current.toolbar.toggleColumnHidden("2"));
    act(() => result.current.toolbar.setColumnsHidden(["11"], true));
    await flush();

    expect(service.saveView).toHaveBeenCalledTimes(1);
    expect(service.saveView.mock.calls[0][2].hidden_column_ids).toEqual(["2", "11"]);
    expect(service.savePersonalViewState).not.toHaveBeenCalled();
    expect(result.current.tabs.active_view?.hidden_column_ids).toEqual(["2", "11"]);
  });

  test("a burst of toggles becomes one save", async () => {
    const { result } = renderBoard([buildView(1)], { can_auto_save_view: true });
    await flush(0);

    act(() => result.current.toolbar.toggleColumnHidden("1"));
    await flush(300);
    act(() => result.current.toolbar.toggleColumnHidden("2"));
    await flush(300);
    act(() => result.current.toolbar.toggleColumnHidden("11"));
    await flush();

    expect(service.saveView).toHaveBeenCalledTimes(1);
    expect(service.saveView.mock.calls[0][2].hidden_column_ids).toEqual(["1", "2", "11"]);
  });

  test("a viewer without edit rights keeps their hidden columns for themselves", async () => {
    const { result } = renderBoard([buildView(1)], { can_auto_save_view: false });
    await flush(0);

    act(() => result.current.toolbar.toggleColumnHidden("11"));
    await flush();

    expect(service.saveView).not.toHaveBeenCalled();
    expect(service.savePersonalViewState).toHaveBeenCalledWith(1, 1, expect.objectContaining({ hidden_column_ids: ["11"] }));
    expect(result.current.tabs.is_dirty).toBe(true);
  });

  test("a locked view keeps hidden column changes per viewer, even for editors", async () => {
    const { result } = renderBoard([buildView(1, { is_locked: true })], { can_auto_save_view: true });
    await flush(0);

    act(() => result.current.toolbar.toggleColumnHidden("1"));
    await flush();

    expect(service.saveView).not.toHaveBeenCalled();
    expect(service.savePersonalViewState).toHaveBeenCalledWith(1, 1, expect.objectContaining({ hidden_column_ids: ["1"] }));
  });

  test("showing the columns again forgets the remembered changes", async () => {
    const personal: BoardViewPersonalStateDto = { filter_state: null, sort_state: [], hidden_column_ids: ["11"], group_by_option_id: null };
    const { result } = renderBoard([buildView(1)], { initial_personal_states: { "1": personal } });
    await flush(0);

    act(() => result.current.toolbar.showAllColumns());
    await flush();

    expect(service.deletePersonalViewState).toHaveBeenCalledWith(1, 1);
    expect(result.current.tabs.has_personal_state).toBe(false);
  });

  test("Reset to view puts the saved hidden columns back", async () => {
    const personal: BoardViewPersonalStateDto = { filter_state: null, sort_state: [], hidden_column_ids: ["1", "2"], group_by_option_id: null };
    const { result } = renderBoard([buildView(1, { hidden_column_ids: ["11"] })], { initial_personal_states: { "1": personal } });
    await flush(0);

    act(() => result.current.tabs.resetToView());
    await flush(0);

    expect(result.current.toolbar.hidden_column_ids).toEqual(["11"]);
    expect(service.deletePersonalViewState).toHaveBeenCalledWith(1, 1);
  });

  test("a board embedded in a dashboard never writes its hidden columns anywhere", async () => {
    const { result } = renderBoard([buildView(1)], { can_auto_save_view: true, can_persist_state: false });
    await flush(0);

    act(() => result.current.toolbar.hideAllColumns());
    await flush();

    expect(service.saveView).not.toHaveBeenCalled();
    expect(service.savePersonalViewState).not.toHaveBeenCalled();
  });
});
