"use client";
import React from "react";
import { MAX_TABLE_ROWS, type ItemsTable } from "./chartItemsTable";

/** The items behind the chart, under it in split mode, like monday's chart table. */
const ChartItemsTable: React.FC<{ table: ItemsTable }> = ({ table }) => (
  <div className="chart-data-table shell-scrollbar">
    <table>
      <thead>
        <tr>
          {table.columns.map((column) => (
            <th key={column.key} scope="col" data-type={column.type}>
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row) => (
          <tr key={row.id}>
            {row.cells.map((cell, index) => {
              const type = table.columns[index]?.type;
              const content = cell.color ? (
                <span className="chart-data-table__pill" style={{ background: cell.color }}>
                  {cell.text}
                </span>
              ) : (
                cell.text
              );
              return index === 0 ? (
                <th key={index} scope="row" title={cell.text}>
                  {content}
                </th>
              ) : (
                <td key={index} data-type={type} data-pill={cell.color ? "" : undefined} title={cell.text || undefined}>
                  {content}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
    {table.total > MAX_TABLE_ROWS && <p className="chart-data-table__more">Showing the first {MAX_TABLE_ROWS.toLocaleString()} of {table.total.toLocaleString()} items.</p>}
  </div>
);

export default ChartItemsTable;
