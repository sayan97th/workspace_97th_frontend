import "./subitems-section.scss";
import TreeBar from "./TreeBar";
import TreeHook from "./TreeHook";
import { stickyCellStyle, useStickyColumns } from "../stickyColumns";

interface AddSubitemRowProps {
  min_width: number;
  color: string;
  tint: string;
  /** No subitems yet: the row is the only one in the table, so it leads with the accent color to invite the first one. */
  is_first?: boolean;
  onAdd: () => void;
}

export default function AddSubitemRow({ min_width, color, tint, is_first = false, onAdd }: AddSubitemRowProps) {
  const is_sticky_columns = useStickyColumns();
  return (
    <div className="flex items-stretch" style={{ minWidth: min_width }}>
      <TreeBar variant="faded" color={color} tint={tint} />
      <TreeHook color={tint} ghost />
      <div className="w-[5px] flex-none rounded-bl-[5px]" style={{ background: tint }} />
      <div className="grid flex-1 grid-cols-[34px_max-content_1fr] rounded-br-[10px] border-r border-b border-boardtree-border bg-boardtree-surface">
        <div className="flex h-9 items-center justify-center border-r border-boardtree-grid" style={{ ...stickyCellStyle(is_sticky_columns, 0), zIndex: 15, background: "var(--color-boardtree-surface)" }}>
          <span className="h-4 w-4 rounded-[4px] border border-boardtree-control-border bg-boardtree-surface" />
        </div>
        <button
          type="button"
          onClick={onAdd}
          data-first={is_first || undefined}
          className="add-subitem-button flex h-9 items-center gap-1.5 pr-3 pl-5 text-board-cell text-boardtree-text-secondary hover:text-boardtree-accent"
          style={{ ...stickyCellStyle(is_sticky_columns, 34), zIndex: 15, background: "var(--color-boardtree-surface)" }}
        >
          <svg className="add-subitem-button__icon" viewBox="0 0 14 14" width="12" height="12" aria-hidden>
            <path d="M7 2.5 V11.5 M2.5 7 H11.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          Add subitem
        </button>
        {/* Filler track: the button only takes its own width, so it has room to stay frozen while the row scrolls. */}
        <div aria-hidden />
      </div>
    </div>
  );
}
