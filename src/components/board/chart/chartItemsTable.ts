import type { DashboardDataBoard, DashboardDataPerson } from "@/types/dashboard";
import { columnKey, dateRange, parseDateKey, type WidgetItem } from "@/components/dashboard/widgets/widgetData";

/** "Choose which columns to show" key of the item name, see `ChartSettingsSections`. */
export const NAME_COLUMN_KEY = "__name__";

/** Most rows the table under the chart draws. */
export const MAX_TABLE_ROWS = 500;

export type ItemsTableColumn = { key: string; label: string; type: string };
export type ItemsTableCell = { text: string; color?: string };
export type ItemsTable = { columns: ItemsTableColumn[]; rows: { id: string; cells: ItemsTableCell[] }[]; total: number };

const formatDate = (key: string) => parseDateKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** A cell as text, the way the board shows it: label names, people names, dates, numbers. */
const formatCell = (item: WidgetItem, column_id: string | undefined, type: string, people: Map<string, DashboardDataPerson>): ItemsTableCell => {
  if (column_id === undefined) return { text: "" };
  const raw = item.values[column_id];
  if (raw === undefined || raw === null || raw === "") return { text: "" };
  const options = item.board.columns.find((column) => column.id === column_id)?.options ?? [];

  switch (type) {
    case "status":
    case "label": {
      const option = options.find((entry) => entry.id === String(raw));
      return option ? { text: option.label, color: option.color } : { text: "" };
    }
    case "dropdown":
    case "tags":
      return { text: (Array.isArray(raw) ? raw : [raw]).map((id) => options.find((entry) => entry.id === String(id))?.label ?? "").filter(Boolean).join(", ") };
    case "people":
      return { text: (Array.isArray(raw) ? raw : []).map((id) => people.get(String(id))?.full_name ?? "").filter(Boolean).join(", ") };
    case "vote": {
      const count = Array.isArray(raw) ? raw.length : 0;
      return { text: count === 1 ? "1 vote" : `${count} votes` };
    }
    case "date":
    case "timeline": {
      const range = dateRange(raw);
      if (!range) return { text: "" };
      return { text: range.start === range.end ? formatDate(range.start) : `${formatDate(range.start)} - ${formatDate(range.end)}` };
    }
    case "number":
    case "rating":
      return { text: Number.isFinite(Number(raw)) ? Number(raw).toLocaleString() : String(raw) };
    case "checkbox":
      return { text: raw === true || raw === "true" ? "✓" : "" };
    case "files": {
      const count = Array.isArray(raw) ? raw.length : 0;
      return { text: count === 1 ? "1 file" : count > 0 ? `${count} files` : "" };
    }
    default: {
      if (typeof raw === "object") {
        const record = raw as Record<string, unknown>;
        return { text: String(record.text ?? record.label ?? record.url ?? "") };
      }
      return { text: String(raw) };
    }
  }
};

/**
 * The items behind the chart as table rows, with the columns picked in "Choose which columns
 * to show" (all of them when nothing is picked). Columns are matched across boards by type and
 * name, like the rest of the widget engine.
 */
export const buildItemsTable = (items: WidgetItem[], boards: DashboardDataBoard[], people: DashboardDataPerson[], picked: string[] | undefined): ItemsTable => {
  const all: ItemsTableColumn[] = [{ key: NAME_COLUMN_KEY, label: "Name", type: "name" }];
  const seen = new Set<string>();
  boards.forEach((board) =>
    board.columns.forEach((column) => {
      const key = columnKey(column);
      if (seen.has(key)) return;
      seen.add(key);
      all.push({ key, label: column.label, type: column.type });
    })
  );
  // Picks of another level (items vs subitems) match nothing here: show every column then.
  const matched = all.filter((column) => picked?.includes(column.key));
  const columns = matched.length > 0 ? matched : all;
  const people_by_id = new Map(people.map((person) => [person.id, person]));

  const rows = items.slice(0, MAX_TABLE_ROWS).map((item) => ({
    id: `${item.board.id}-${item.id}`,
    cells: columns.map((column) => {
      if (column.key === NAME_COLUMN_KEY) return { text: item.name };
      const board_column = item.board.columns.find((entry) => columnKey(entry) === column.key);
      return formatCell(item, board_column?.id, column.type, people_by_id);
    }),
  }));

  return { columns, rows, total: items.length };
};
