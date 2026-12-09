"use client";
import React from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";

type SortableRowProps = {
  id: string;
  is_disabled: boolean;
  is_active?: boolean;
  children: React.ReactNode;
};

const SortableRow: React.FC<SortableRowProps> = ({ id, is_disabled, is_active, children }) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: is_disabled });
  return (
    <li
      ref={setNodeRef}
      className="chart-sortable__row"
      data-dragging={isDragging || undefined}
      data-active={is_active || undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {children}
      {!is_disabled && (
        <button type="button" ref={setActivatorNodeRef} className="chart-sortable__handle" aria-label="Drag to reorder" {...attributes} {...listeners}>
          <GripVertical size={14} />
        </button>
      )}
    </li>
  );
};

export type ChartSortableListProps<T> = {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (item: T) => React.ReactNode;
  /** Every key in its new order. */
  onReorder: (keys: string[]) => void;
  is_disabled?: boolean;
  isActive?: (item: T) => boolean;
  aria_label: string;
};

/** A vertical list whose rows drag by the grip on their right, like monday's funnel stages and label lists. */
function ChartSortableList<T>({ items, getKey, renderItem, onReorder, is_disabled = false, isActive, aria_label }: ChartSortableListProps<T>) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const keys = items.map(getKey);

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = keys.indexOf(String(active.id));
    const to = keys.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(keys, from, to));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={handleDragEnd}>
      <SortableContext items={keys} strategy={verticalListSortingStrategy}>
        <ul className="chart-sortable" aria-label={aria_label}>
          {items.map((item) => (
            <SortableRow key={getKey(item)} id={getKey(item)} is_disabled={is_disabled} is_active={isActive?.(item)}>
              {renderItem(item)}
            </SortableRow>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

export default ChartSortableList;
