import type { BoardAutomationDto, CreateBoardAutomationPayload } from "@/types/board-automation";
import type { AutomationColumn } from "../builder/automationCatalog";

/**
 * "Move items to the Done group automatically?" A status change on a board whose groups are named
 * after its labels (Done label, Done group) is the moment people notice they still move the item by
 * hand. monday.com only moves items through the "When status changes to something, move item to
 * group" automation, so the board offers that exact rule, in one click, right then.
 */

export const STATUS_MOVE_SUGGESTION_WAIT_SECONDS = 3;

export type SuggestionGroup = { id: string; label: string; color: string };

/** One label to group pair a rule could connect. */
export type StatusMovePair = {
  option_id: string;
  option_label: string;
  option_color: string;
  group_id: string;
  group_label: string;
  group_color: string;
};

export type StatusMoveSuggestion = {
  column_id: string;
  column_title: string;
  item_id: number;
  /** The pair the status just changed to. */
  pair: StatusMovePair;
  /** Other labels of the same column that also have a group of their name and no rule yet. */
  other_pairs: StatusMovePair[];
};

const DONE_NAME = /^(done|completed?|finished|closed)$/;

const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/** Whether a group reads like the home of a label: same name, or both read like finished work. */
export function groupMatchesLabel(group_label: string, option_label: string): boolean {
  const group_name = normalizeName(group_label);
  const option_name = normalizeName(option_label);
  if (!group_name || !option_name) return false;
  return group_name === option_name || (DONE_NAME.test(group_name) && DONE_NAME.test(option_name));
}

/** The group for a label, an exact name match first. */
export function groupForLabel(groups: SuggestionGroup[], option_label: string): SuggestionGroup | null {
  const exact = groups.find((group) => normalizeName(group.label) === normalizeName(option_label));
  return exact ?? groups.find((group) => groupMatchesLabel(group.label, option_label)) ?? null;
}

/**
 * Whether the board already decided about moving items for this label: any rule on the column, on
 * or off, that fires for this label (or for any label) and moves the item to a group. A rule that
 * was turned off counts too, the board owner chose that.
 */
export function hasMoveRuleFor(automations: BoardAutomationDto[], column_id: string, option_id: string): boolean {
  return automations.some((automation) => {
    if (automation.trigger_type !== "status_changed") return false;
    if (String(automation.trigger_column_id ?? "") !== column_id) return false;
    const trigger_value = automation.trigger_value;
    if (trigger_value !== null && trigger_value !== undefined && String(trigger_value) !== option_id) return false;
    return [...(automation.actions ?? []), ...(automation.else_actions ?? [])].some((action) => action.type === "move_to_group");
  });
}

/** Every label of the column with a group of its name and no rule yet. */
export function suggestablePairs(column: AutomationColumn, groups: SuggestionGroup[], automations: BoardAutomationDto[], dismissed: ReadonlySet<string>): StatusMovePair[] {
  return (column.options ?? []).flatMap((option): StatusMovePair[] => {
    if (option.is_active === false) return [];
    if (dismissed.has(dismissKey(column.id, option.id))) return [];
    if (hasMoveRuleFor(automations, column.id, option.id)) return [];
    const group = groupForLabel(groups, option.label);
    if (!group) return [];
    return [
      {
        option_id: option.id,
        option_label: option.label,
        option_color: option.color,
        group_id: group.id,
        group_label: group.label,
        group_color: group.color,
      },
    ];
  });
}

/**
 * The suggestion for a status change, or null when there is nothing to offer: not a top level
 * status change, no group of the label's name, the item already sits there, or a rule exists.
 */
export function buildStatusMoveSuggestion(input: {
  column: AutomationColumn | undefined;
  option_id: string | null;
  item_id: number;
  item_group_id: string | null;
  is_subitem: boolean;
  groups: SuggestionGroup[];
  automations: BoardAutomationDto[];
  dismissed: ReadonlySet<string>;
}): StatusMoveSuggestion | null {
  const { column, option_id, item_id, item_group_id, is_subitem, groups, automations, dismissed } = input;
  if (!column || column.kind !== "status" || column.scope !== "item" || is_subitem || !option_id) return null;
  if (groups.length < 2) return null;

  const pairs = suggestablePairs(column, groups, automations, dismissed);
  const pair = pairs.find((entry) => entry.option_id === option_id);
  if (!pair || pair.group_id === item_group_id) return null;

  return {
    column_id: column.id,
    column_title: column.title,
    item_id,
    pair,
    other_pairs: pairs.filter((entry) => entry.option_id !== option_id),
  };
}

/** The rule monday.com's recipe builds: status changes to the label, wait, move to the group. */
export function statusMoveRulePayload(column_id: string, pair: StatusMovePair): Omit<CreateBoardAutomationPayload, "view_id"> {
  return {
    trigger_type: "status_changed",
    trigger_column_id: Number(column_id),
    trigger_value: pair.option_id,
    trigger_config: null,
    conditions: [],
    is_enabled: true,
    actions: [
      { type: "wait", params: { amount: STATUS_MOVE_SUGGESTION_WAIT_SECONDS, unit: "seconds", recheck_trigger: true } },
      { type: "move_to_group", params: { target_group_id: Number(pair.group_id) } },
    ],
  };
}

// ── "Not now" memory, per board, so a dismissed label is never offered again on that board. ──

export const dismissKey = (column_id: string, option_id: string) => `${column_id}:${option_id}`;

const storageKey = (board_id: number) => `status_move_suggestion_dismissed:${board_id}`;

export function readDismissed(board_id: number): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey(board_id)) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string") : []);
  } catch {
    return new Set();
  }
}

export function writeDismissed(board_id: number, dismissed: ReadonlySet<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(board_id), JSON.stringify(Array.from(dismissed)));
  } catch {
    // Private mode or a full storage, the suggestion simply comes back next time.
  }
}
