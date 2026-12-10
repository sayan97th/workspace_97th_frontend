"use client";
import React from "react";
import BoardValueCell, { type BoardCellOption, type BoardCellPerson, type BoardCellValue, type BoardOptionActions } from "../../cells/BoardValueCell";
import KanbanPeopleField from "../../kanban/KanbanPeopleField";
import type { KanbanItemField } from "../../kanban/KanbanItemModal";
import { GroupFieldIcon, KanbanColumnIcon } from "../../kanban/kanbanColumnIcons";
import type { PersonDef } from "../../table/types";
import "../../monday-palette.css";

export type ItemCardViewProps = {
  fields: KanbanItemField[];
  people: BoardCellPerson[];
  getValue: (column_id: string) => BoardCellValue;
  onCommit: (column_id: string, value: BoardCellValue) => void;
  onAddOption: (column_id: string, option: { label: string; color: string }) => Promise<BoardCellOption | null>;
  onEditOptions: (column_id: string) => BoardOptionActions;
  people_picker: {
    people: PersonDef[];
    getNotifyOnAssignment: (column_id: string) => boolean;
    onToggleNotifyOnAssignment: (column_id: string) => void;
  };
  group?: { label: string; color: string } | null;
  can_edit: boolean;
};

/** Column kinds that have no single value to show on a card. */
const HIDDEN_KINDS = new Set<string>(["checklist", "button"]);
/** Kinds whose value paints edge to edge, like the table's status cells. */
const BLEED_KINDS = new Set<string>(["status", "label"]);
const OPTION_KINDS = new Set<string>(["status", "label", "tags", "dropdown"]);

const toIdList = (value: BoardCellValue): string[] => {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string" || typeof value === "number") return value === "" ? [] : [String(value)];
  return [];
};

/**
 * The "Item Card" view: every column of the item as a labeled field, edited
 * with the same cell editors as the table. Each change is saved through the
 * board's own cell update, so the table row changes with it.
 */
const ItemCardView: React.FC<ItemCardViewProps> = ({ fields, people, getValue, onCommit, onAddOption, onEditOptions, people_picker, group, can_edit }) => {
  const visible_fields = fields.filter((field) => !HIDDEN_KINDS.has(field.kind));

  return (
    <div className="shell-scrollbar board-drawer__scroll item-card">
      {group && (
        <div className="item-card__summary">
          <span className="item-card__summary-entry">
            <GroupFieldIcon size={14} />
            <span className="item-card__swatch" style={{ background: group.color }} aria-hidden="true" />
            {group.label}
          </span>
        </div>
      )}
      <div className="item-card__fields" data-readonly={!can_edit || undefined} aria-disabled={!can_edit || undefined}>
        {visible_fields.map((field) => {
          const is_bleed = BLEED_KINDS.has(field.kind) && field.pill_style !== "outline";
          const has_options = OPTION_KINDS.has(field.kind);
          return (
            <div key={field.id} className="item-card__field">
              <div className="item-card__label">
                <KanbanColumnIcon kind={field.kind} size={15} />
                <span className="item-card__label-text" title={field.label}>
                  {field.label}
                </span>
              </div>
              <div className="item-card__value" data-bleed={is_bleed || undefined} data-kind={field.kind}>
                {field.kind === "people" ? (
                  <KanbanPeopleField
                    people={people_picker.people}
                    selected_ids={toIdList(getValue(field.id))}
                    onChange={(person_ids) => onCommit(field.id, person_ids.length ? person_ids : null)}
                    notify_on_assignment={people_picker.getNotifyOnAssignment(field.id)}
                    onToggleNotifyOnAssignment={() => people_picker.onToggleNotifyOnAssignment(field.id)}
                  />
                ) : (
                  <BoardValueCell
                    column={{ id: field.id, kind: field.kind, options: field.options }}
                    value={getValue(field.id)}
                    people={people}
                    onCommit={(value) => onCommit(field.id, value)}
                    onAddOption={has_options ? (option) => onAddOption(field.id, option) : undefined}
                    onEditOptions={has_options ? onEditOptions(field.id) : undefined}
                    bleed={is_bleed}
                    pill_style={field.pill_style}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ItemCardView;
