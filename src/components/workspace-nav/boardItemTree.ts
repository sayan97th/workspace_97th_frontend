import type { CommentCountResolver } from "@/types/board-comment-counts";
import type { BoardItemDto } from "@/types/board-content";

// Pure helpers over the Table view's `items` tree, kept out of `TableBoardView`
// so the row menu's structural edits can be unit tested without rendering it.

/**
 * `items` is a tree (each root's `children` holds its subitems, recursively),
 * not a flat list, a subitem's id never appears at the top level. These
 * three helpers let every per-item mutation handler (rename, edit a cell,
 * delete, ...) find/update/remove an item regardless of how deep it's
 * nested, without each handler having to walk the tree itself.
 */
export const mapItemInTree = (
  items: BoardItemDto[],
  item_id: number,
  updater: (item: BoardItemDto) => BoardItemDto
): BoardItemDto[] =>
  items.map((item) =>
    item.id === item_id
      ? updater(item)
      : item.children.length
        ? { ...item, children: mapItemInTree(item.children, item_id, updater) }
        : item
  );

export const removeItemFromTree = (items: BoardItemDto[], item_id: number): BoardItemDto[] =>
  items
    .filter((item) => item.id !== item_id)
    .map((item) => (item.children.length ? { ...item, children: removeItemFromTree(item.children, item_id) } : item));

/** Copies every row's `from_column_id` cell into `to_column_id`, subitems included, after a "Column and cell values" duplicate. */
export const copyColumnValuesInTree = (items: BoardItemDto[], from_column_id: string, to_column_id: string): BoardItemDto[] =>
  items.map((item) => ({
    ...item,
    values: from_column_id in item.values ? { ...item.values, [to_column_id]: item.values[from_column_id] } : item.values,
    children: item.children.length ? copyColumnValuesInTree(item.children, from_column_id, to_column_id) : item.children,
  }));

/**
 * Writes `values_by_item_id` (item id => value) into `column_id` on the matching rows, subitems included.
 * Rows and subitem lists with nothing to write keep their identity, so they don't re-render.
 */
export const setColumnValuesInTree = (items: BoardItemDto[], column_id: string, values_by_item_id: Record<string, unknown>): BoardItemDto[] => {
  let has_changed = false;
  const next = items.map((item) => {
    const has_value = String(item.id) in values_by_item_id;
    const children = item.children.length ? setColumnValuesInTree(item.children, column_id, values_by_item_id) : item.children;
    if (!has_value && children === item.children) return item;
    has_changed = true;
    return {
      ...item,
      values: has_value ? { ...item.values, [column_id]: values_by_item_id[String(item.id)] as BoardItemDto["values"][string] } : item.values,
      children,
    };
  });
  return has_changed ? next : items;
};

/**
 * Applies live updates counters (see `useBoardCommentCounts`) to every row the resolver answers
 * for, subitems included. Rows whose counter did not change keep their identity, and so does the
 * whole tree when nothing changed, so a socket event touching one row re-renders only that row.
 */
export const patchCommentCountsInTree = (items: BoardItemDto[], resolve: CommentCountResolver): BoardItemDto[] => {
  let has_changed = false;
  const next = items.map((item) => {
    const patch = resolve(item.id);
    const children = item.children.length ? patchCommentCountsInTree(item.children, resolve) : item.children;
    const is_count_changed =
      patch !== null &&
      (patch.comment_count !== item.comment_count || patch.has_viewer_mention !== (item.has_viewer_mention ?? false));
    if (!is_count_changed && children === item.children) return item;
    has_changed = true;
    return is_count_changed ? { ...item, ...patch, children } : { ...item, children };
  });
  return has_changed ? next : items;
};

export const findItemInTree = (items: BoardItemDto[], item_id: number): BoardItemDto | undefined => {
  for (const item of items) {
    if (item.id === item_id) return item;
    const found = findItemInTree(item.children, item_id);
    if (found) return found;
  }
  return undefined;
};

/**
 * Inserts `created` right after `reference` among its siblings and shifts every
 * later sibling of the same table down by one, mirroring the backend's
 * `after_item_id` create. Works on any sibling list (the root items, or one
 * item's subitems), since `items` renders a table's rows in array order.
 */
export const insertAfterSibling = (siblings: BoardItemDto[], reference: BoardItemDto, created: BoardItemDto): BoardItemDto[] => {
  const shifted = siblings.map((sibling) =>
    sibling.group_id === created.group_id && sibling.position >= created.position ? { ...sibling, position: sibling.position + 1 } : sibling
  );
  const index = shifted.findIndex((sibling) => sibling.id === reference.id);
  return [...shifted.slice(0, index + 1), created, ...shifted.slice(index + 1)];
};

/** `item` and its whole subtree pointed at `group_id`, since a subitem's group is denormalized from its parent. */
export const withGroupInTree = (item: BoardItemDto, group_id: number): BoardItemDto => ({
  ...item,
  group_id,
  children: item.children.map((child) => withGroupInTree(child, group_id)),
});

/**
 * Puts the root rows of `group_id` named in `ordered_ids` into that order,
 * with `position` 0..n-1. Each table renders its rows in array order, so the
 * rows are rearranged among the array slots they already hold, every other
 * row stays exactly where it is.
 */
export const applyGroupOrder = (items: BoardItemDto[], group_id: number, ordered_ids: number[]): BoardItemDto[] => {
  if (ordered_ids.length === 0) return items;
  const wanted = new Set(ordered_ids);
  const by_id = new Map(items.map((item) => [item.id, item]));
  const reordered = ordered_ids.map((id) => by_id.get(id)).filter((item): item is BoardItemDto => Boolean(item));
  let cursor = 0;
  return items.map((item) => {
    if (item.group_id !== group_id || !wanted.has(item.id) || cursor >= reordered.length) return item;
    const next = { ...reordered[cursor], position: cursor };
    cursor += 1;
    return next;
  });
};


/**
 * Places `created` (the row the server just made with `after_item_id`) right
 * below `reference`, as a root row or as one of its parent's subitems, and
 * keeps the parent's `subitem_count` in step.
 */
export const insertItemBelowInTree = (items: BoardItemDto[], reference: BoardItemDto, created: BoardItemDto): BoardItemDto[] =>
  reference.parent_id === null
    ? insertAfterSibling(items, reference, created)
    : mapItemInTree(items, reference.parent_id, (parent) => ({
        ...parent,
        subitem_count: parent.subitem_count + 1,
        children: insertAfterSibling(parent.children, reference, created),
      }));

/**
 * Adds the copies a Duplicate returned: a root copy at the end of the list
 * (the server appended it to its group), a subitem copy at the end of its
 * parent's subitems, keeping that parent's `subitem_count` in step. The copies'
 * own counters (updates, files, subitems) come from the response as they are.
 */
export const addDuplicatesToTree = (items: BoardItemDto[], duplicates: BoardItemDto[]): BoardItemDto[] =>
  duplicates.reduce(
    (acc, duplicate) =>
      duplicate.parent_id == null
        ? [...acc, duplicate]
        : mapItemInTree(acc, duplicate.parent_id, (parent) => ({
            ...parent,
            subitem_count: parent.subitem_count + 1,
            children: [...parent.children, duplicate],
          })),
    items
  );

/**
 * Moves `node` to where the server put it after a convert / move-to-item call
 * (`updated` is that response): out of its old parent (or the root list) and
 * to the end of its new one. Keeps everything the response does not carry, the
 * rollup counts included, from `node`, and re-points its subtree at the new
 * group. Both parents' `subitem_count` follow the move.
 */
export const relocateItemInTree = (items: BoardItemDto[], node: BoardItemDto, updated: BoardItemDto): BoardItemDto[] => {
  const relocated: BoardItemDto = {
    ...withGroupInTree(node, updated.group_id),
    parent_id: updated.parent_id,
    position: updated.position,
    values: updated.values,
  };
  const detached = removeItemFromTree(items, node.id).map((item) =>
    item.id === node.parent_id ? { ...item, subitem_count: Math.max(0, item.subitem_count - 1) } : item
  );

  return updated.parent_id === null
    ? [...detached, relocated]
    : mapItemInTree(detached, updated.parent_id, (parent) => ({
        ...parent,
        subitem_count: parent.subitem_count + 1,
        children: [...parent.children, relocated],
      }));
};
