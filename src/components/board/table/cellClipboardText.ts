import { findDef } from "./colorUtils";
import { formatColumnCenterValue } from "./columnValueFormats";
import { computeFormulaValue } from "./formulaUtils";
import { formatTagLabel } from "./tagLabels";
import type { BoardTableGroup, BoardTableNode, CellValue, ChecklistItemValue, ColumnDef, LinkValue, PersonDef, StatusDef, TagDef } from "./types";

/** The parts of the table state needed to turn stored option ids back into the labels a cell shows. */
export interface CellClipboardContext {
  groups: BoardTableGroup[];
  status_defs: StatusDef[];
  label_defs: StatusDef[];
  tag_defs: TagDef[];
  people: PersonDef[];
}

const LIST_SEPARATOR = ", ";

const asStringList = (value: CellValue): string[] =>
  Array.isArray(value) ? value.flatMap((entry) => (typeof entry === "string" || typeof entry === "number" ? [String(entry)] : [])) : [];

const asSingleString = (value: CellValue): string => (typeof value === "string" || typeof value === "number" ? String(value) : "");

const optionLabels = (defs: StatusDef[], ids: string[]): string =>
  ids
    .map((id) => findDef(defs, id)?.label ?? "")
    .filter((label) => label !== "")
    .join(LIST_SEPARATOR);

/** Finds the column definition behind a cell, item or subitem, across every group. */
export function findColumnDef(groups: BoardTableGroup[], column_id: string): ColumnDef | null {
  for (const group of groups) {
    const column = [...group.base_columns, ...group.custom_columns, ...group.sub_base_columns, ...group.sub_custom_columns].find(
      (entry) => entry.id === column_id
    );
    if (column) return column;
  }
  return null;
}

/** The rendered table cell of an item or subitem, as `ItemRow` and `SubitemRow` tag it. */
export function findCellElement(node_id: string, column_id: string): HTMLElement | null {
  if (typeof document === "undefined") return null;
  return document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(node_id)}"][data-column-id="${CSS.escape(column_id)}"]`);
}

/** The element table shortcuts act on: the active cell, or the table itself when no cell is active. */
export function findTableShortcutAnchor(active_cell: { node_id: string; column_id: string } | null): Element | null {
  if (active_cell) {
    const cell = findCellElement(active_cell.node_id, active_cell.column_id);
    if (cell) return cell;
  }
  return typeof document === "undefined" ? null : document.querySelector(".table-board-view");
}

/** The text the rendered cell shows on screen, used for kinds whose stored value is not readable on its own (connected items, dependencies, mirrors, files, timers, dates). */
function renderedCellText(node_id: string, column_id: string): string {
  const cell = findCellElement(node_id, column_id);
  // `innerText` skips hidden text. `textContent` only stands in where it is missing (jsdom).
  const text = cell ? (cell.innerText ?? cell.textContent ?? "") : "";
  return text.replace(/\s+/g, " ").trim();
}

/**
 * A cell as the plain text a person sees in it, for the OS clipboard, so a cell
 * copied with Cmd/Ctrl+C pastes as "Working on it" or "Ana Lopez" in a doc or
 * a spreadsheet instead of the option or user id the board stores.
 */
export function cellClipboardText(node: BoardTableNode, column_id: string, context: CellClipboardContext): string {
  const column = findColumnDef(context.groups, column_id);
  const value = node.values[column_id] ?? null;
  if (!column) return asSingleString(value);

  switch (column.kind) {
    case "status":
      return optionLabels(column.options ?? context.status_defs, [asSingleString(value)]);
    case "label":
      return optionLabels(column.options ?? context.label_defs, [asSingleString(value)]);
    case "dropdown":
      return optionLabels(column.options ?? [], asStringList(value));
    case "tags":
      return asStringList(value)
        .map((id) => {
          const tag = context.tag_defs.find((entry) => entry.id === id);
          return tag ? formatTagLabel(tag.label) : "";
        })
        .filter((label) => label !== "")
        .join(LIST_SEPARATOR);
    case "people":
      return asStringList(value)
        .map((id) => context.people.find((person) => person.id === id)?.name ?? "")
        .filter((name) => name !== "")
        .join(LIST_SEPARATOR);
    case "checkbox":
      return value === true || value === "true" || value === 1 ? "Yes" : "";
    case "link": {
      const link = value && typeof value === "object" && !Array.isArray(value) && "url" in value ? (value as LinkValue) : null;
      return link?.url ?? "";
    }
    case "checklist":
      return Array.isArray(value)
        ? (value as ChecklistItemValue[])
            .map((entry) => (typeof entry?.text === "string" ? entry.text : ""))
            .filter((text) => text !== "")
            .join(LIST_SEPARATOR)
        : "";
    case "formula":
      return computeFormulaValue(column, node.values, node.name);
    case "text":
    case "longtext":
    case "email":
    case "number":
    case "progress":
      return asSingleString(value);
    default: {
      const column_center_text = formatColumnCenterValue(column.kind, value);
      if (column_center_text !== null) return column_center_text;
      return renderedCellText(node.id, column_id) || asSingleString(value);
    }
  }
}
