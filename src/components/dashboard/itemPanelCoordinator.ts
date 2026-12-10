/**
 * Like monday.com, a dashboard shows one item panel at a time: a board opening its panel
 * closes the one another board had open. A plain object the dashboard creates once, so
 * opening a panel renders only the two boards involved, never the whole stack.
 */
export type DashboardItemPanelCoordinator = {
  /** `board_id` opened its panel, `close` closes it when another board opens one. */
  claim: (board_id: number, close: () => void) => void;
};

export function createDashboardItemPanelCoordinator(): DashboardItemPanelCoordinator {
  let owner: { board_id: number; close: () => void } | null = null;
  return {
    claim: (board_id, close) => {
      if (owner && owner.board_id !== board_id) owner.close();
      owner = { board_id, close };
    },
  };
}
