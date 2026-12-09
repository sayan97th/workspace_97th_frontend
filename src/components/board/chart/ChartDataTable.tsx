"use client";
import React from "react";
import type { ChartTable } from "./chartExport";

export type ChartDataTableProps = {
  table: ChartTable;
  /** Color dot per row, e.g. each bar's or stage's color. */
  row_colors?: string[];
};

const formatCell = (value: string | number | null) => (value === null ? "" : typeof value === "number" ? value.toLocaleString() : value);

/** The numbers behind the chart, shown under it in split mode. */
const ChartDataTable: React.FC<ChartDataTableProps> = ({ table, row_colors = [] }) => (
  <div className="chart-data-table shell-scrollbar">
    <table>
      <thead>
        <tr>
          {table.headers.map((header, index) => (
            <th key={`${header}-${index}`} scope="col">
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, row_index) => (
          <tr key={row_index}>
            {row.map((cell, cell_index) =>
              cell_index === 0 ? (
                <th key={cell_index} scope="row">
                  {row_colors[row_index] && <span className="chart-data-table__dot" style={{ background: row_colors[row_index] }} aria-hidden="true" />}
                  {formatCell(cell)}
                </th>
              ) : (
                <td key={cell_index} data-empty={cell === null || undefined}>
                  {cell === null ? "-" : formatCell(cell)}
                </td>
              )
            )}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default ChartDataTable;
