import { describe, expect, test, vi } from "vitest";
import { render } from "@testing-library/react";
import BoardTable from "@/components/board/table/BoardTable";
import type { UseBoardTableConfig } from "@/components/board/table/useBoardTable";
import type { BoardTableGroup, ColumnDef } from "@/components/board/table/types";
import { ThemeProvider } from "@/context/ThemeContext";
import { PendingMoveProvider } from "@/components/board/automations/pending-move/PendingMoveBadge";
import type { PendingAutomationMove } from "@/components/board/automations/pending-move/usePendingAutomationMoves";
import { RowHoldProvider, type RowHoldContextValue } from "@/components/board/row-hold/RowHoldContext";
import { makeGroup, makeItem } from "../../support/tableFixtures";

// A row an automation is about to move to another group shows where it is going, in the table itself.

const columns: ColumnDef[] = [{ id: "notes", title: "Notes", kind: "text", width: 140 }];

const move = (patch: Partial<PendingAutomationMove> = {}): PendingAutomationMove => ({
  delayed_run_id: 1,
  run_uuid: "run-1",
  item_id: 1,
  automation_name: null,
  target_group_name: "Completed",
  target_group_color: "#00c875",
  started_at: Date.now(),
  run_at: Date.now() + 3000,
  is_own: true,
  ...patch,
});

const renderTable = (moves: Record<string, PendingAutomationMove> | null, hold_rows: string[] = []) => {
  const config: UseBoardTableConfig = {
    initial_groups: [{ ...makeGroup("g1", [makeItem("a"), makeItem("b")]), base_columns: columns }] as BoardTableGroup[],
  };
  let ui = (
    <ThemeProvider>
      <BoardTable embedded config={config} />
    </ThemeProvider>
  );
  if (moves) ui = <PendingMoveProvider value={moves}>{ui}</PendingMoveProvider>;
  if (hold_rows.length > 0) {
    const value: RowHoldContextValue = {
      badges: Object.fromEntries(
        hold_rows.map((row_id) => [row_id, { kind: "move", entry: { reason: "edited", group_key: null, index: null, duration_ms: 2000, expires_at: Date.now() + 2000, paused_remaining_ms: null, is_pinned: false } }])
      ),
      pauseRow: vi.fn(),
      pinRow: vi.fn(),
      unpinRow: vi.fn(),
      resumeRow: vi.fn(),
    };
    ui = <RowHoldProvider value={value}>{ui}</RowHoldProvider>;
  }
  return render(ui);
};

const rowOf = (node_id: string) => document.querySelector<HTMLElement>(`[data-row-node-id="${node_id}"]`)!;

vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});

describe("pending automation moves in the table", () => {
  test("only the waiting row shows the pill and the line", () => {
    renderTable({ a: move() });

    const badge = rowOf("a").querySelector(".pending-move-badge");
    expect(badge?.querySelector(".pending-move-badge__label")?.textContent).toBe("Completed");
    expect(rowOf("a").querySelector(".pending-move-timer__line")).not.toBeNull();
    expect(rowOf("b").querySelector(".pending-move-badge, .pending-move-timer")).toBeNull();
  });

  test("a board without the provider renders no pending move markup", () => {
    renderTable(null);
    expect(document.querySelector(".pending-move-badge, .pending-move-timer")).toBeNull();
  });

  test("the pill goes away once the move lands", () => {
    const view = renderTable({ a: move() });
    view.rerender(
      <PendingMoveProvider value={{}}>
        <ThemeProvider>
          <BoardTable embedded config={{ initial_groups: [{ ...makeGroup("g1", [makeItem("a"), makeItem("b")]), base_columns: columns }] as BoardTableGroup[] }} />
        </ThemeProvider>
      </PendingMoveProvider>
    );
    expect(rowOf("a").querySelector(".pending-move-badge")).toBeNull();
  });

  test("a row held by the sort keeps its own line, both pills show", () => {
    renderTable({ a: move() }, ["a"]);

    expect(rowOf("a").querySelector(".row-hold-badge")).not.toBeNull();
    expect(rowOf("a").querySelector(".pending-move-badge")).not.toBeNull();
    // One line under the row at a time, the hold wins.
    expect(rowOf("a").querySelector(".row-hold-timer")).not.toBeNull();
    expect(rowOf("a").querySelector(".pending-move-timer")).toBeNull();
  });
});
