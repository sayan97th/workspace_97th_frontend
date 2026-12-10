import React from "react";

/** Item name widths per row (percent of the name cell), so the rows read as content rather than stripes. */
const NAME_WIDTHS = [64, 46, 72, 52, 38];
const CELL_COUNT = 4;

type DashboardBoardSkeletonProps = {
  /** Rows drawn under the header row. */
  rows?: number;
};

/**
 * Stand in for a connected board while it waits or loads, shaped like the table it becomes:
 * a group title, a header row and a few rows with a name and status like cells. One light sweep
 * crosses the whole block (a single GPU layer), and stops for viewers who reduce motion.
 */
const DashboardBoardSkeleton: React.FC<DashboardBoardSkeletonProps> = ({ rows = NAME_WIDTHS.length }) => (
  <div className="dashboard-board-skeleton" role="progressbar" aria-label="Loading board">
    <div className="dashboard-board-skeleton__group" aria-hidden="true">
      <span className="dashboard-board-skeleton__chevron" />
      <span className="dashboard-board-skeleton__bar dashboard-board-skeleton__bar--title" />
      <span className="dashboard-board-skeleton__bar dashboard-board-skeleton__bar--count" />
    </div>
    <div className="dashboard-board-skeleton__table" aria-hidden="true">
      <div className="dashboard-board-skeleton__row dashboard-board-skeleton__row--head">
        <span className="dashboard-board-skeleton__cell dashboard-board-skeleton__cell--name">
          <span className="dashboard-board-skeleton__bar" style={{ width: "28%" }} />
        </span>
        {Array.from({ length: CELL_COUNT }, (_, index) => (
          <span key={index} className="dashboard-board-skeleton__cell">
            <span className="dashboard-board-skeleton__bar" style={{ width: "54%" }} />
          </span>
        ))}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="dashboard-board-skeleton__row">
          <span className="dashboard-board-skeleton__cell dashboard-board-skeleton__cell--name">
            <span className="dashboard-board-skeleton__bar" style={{ width: `${NAME_WIDTHS[row % NAME_WIDTHS.length]}%` }} />
          </span>
          {Array.from({ length: CELL_COUNT }, (_, cell) => (
            <span key={cell} className="dashboard-board-skeleton__cell">
              <span className={`dashboard-board-skeleton__pill ${(row + cell) % 3 === 0 ? "dashboard-board-skeleton__pill--round" : ""}`} />
            </span>
          ))}
        </div>
      ))}
      <span className="dashboard-board-skeleton__sweep" />
    </div>
  </div>
);

export default DashboardBoardSkeleton;
