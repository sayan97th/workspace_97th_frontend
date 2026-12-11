"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardAutomationDto, CreateBoardAutomationPayload } from "@/types/board-automation";
import type { AutomationColumn } from "../builder/automationCatalog";
import {
  buildStatusMoveSuggestion,
  dismissKey,
  readDismissed,
  statusMoveRulePayload,
  writeDismissed,
  type StatusMoveSuggestion,
  type SuggestionGroup,
} from "./statusMoveSuggestion";

type UseStatusMoveSuggestionInput = {
  board_id: number;
  /** False hides the suggestion: viewers who cannot edit, or a view that is not a table. */
  can_offer: boolean;
  columns: AutomationColumn[];
  groups: SuggestionGroup[];
  automations: BoardAutomationDto[];
  /** Saves one rule on the active table, returns it. */
  createAutomation: (payload: Omit<CreateBoardAutomationPayload, "view_id">) => Promise<BoardAutomationDto | void>;
  /** Moves the item that set the suggestion off, the rule only acts on later changes. */
  moveItemNow: (item_id: number, group_id: string) => Promise<void>;
  /** Whether the item still holds the label, read at the moment the rule is turned on. */
  itemHoldsValue: (item_id: number, column_id: string, option_id: string) => boolean;
  onTurnedOn: (count: number, group_label: string) => void;
  onError: (error: unknown) => void;
};

/**
 * State of the "Move to Done automatically?" card. Everything is read through a ref, so `offer`
 * stays stable for the memoized table config that calls it after a status cell change.
 */
export function useStatusMoveSuggestion(input: UseStatusMoveSuggestionInput) {
  const [suggestion, setSuggestion] = useState<StatusMoveSuggestion | null>(null);
  const [is_saving, setIsSaving] = useState(false);
  const input_ref = useRef(input);
  input_ref.current = input;
  const dismissed_ref = useRef<Set<string>>(new Set());

  useEffect(() => {
    dismissed_ref.current = readDismissed(input.board_id);
    setSuggestion(null);
  }, [input.board_id]);

  // A rule saved elsewhere (the Automations dialog, another tab) makes the open card pointless.
  useEffect(() => {
    if (!suggestion || is_saving) return;
    const column = input.columns.find((entry) => entry.id === suggestion.column_id);
    const fresh = buildStatusMoveSuggestion({
      column,
      option_id: suggestion.pair.option_id,
      item_id: suggestion.item_id,
      item_group_id: null,
      is_subitem: false,
      groups: input.groups,
      automations: input.automations,
      dismissed: dismissed_ref.current,
    });
    if (!fresh) setSuggestion(null);
  }, [input.automations, input.columns, input.groups, suggestion, is_saving]);

  const offer = useCallback((item: { id: number; group_id: string | null; is_subitem: boolean }, column_id: string, value: unknown) => {
    const current = input_ref.current;
    if (!current.can_offer) return;
    const option_id = typeof value === "string" || typeof value === "number" ? String(value) : null;
    const next = buildStatusMoveSuggestion({
      column: current.columns.find((entry) => entry.id === column_id),
      option_id,
      item_id: item.id,
      item_group_id: item.group_id,
      is_subitem: item.is_subitem,
      groups: current.groups,
      automations: current.automations,
      dismissed: dismissed_ref.current,
    });
    // A status picked that has nothing to offer leaves an open card for another label alone.
    if (next) setSuggestion(next);
  }, []);

  const close = useCallback(() => setSuggestion(null), []);

  const dismiss = useCallback(() => {
    setSuggestion((current) => {
      if (!current) return null;
      const next = new Set(dismissed_ref.current);
      next.add(dismissKey(current.column_id, current.pair.option_id));
      dismissed_ref.current = next;
      writeDismissed(input_ref.current.board_id, next);
      return null;
    });
  }, []);

  const turnOn = useCallback(
    async (include_others: boolean) => {
      if (!suggestion || is_saving) return;
      const current = input_ref.current;
      const pairs = include_others ? [suggestion.pair, ...suggestion.other_pairs] : [suggestion.pair];
      setIsSaving(true);
      try {
        // One at a time, so each rule lands in the list in a predictable order.
        for (const pair of pairs) {
          await current.createAutomation(statusMoveRulePayload(suggestion.column_id, pair));
        }
        if (current.itemHoldsValue(suggestion.item_id, suggestion.column_id, suggestion.pair.option_id)) {
          await current.moveItemNow(suggestion.item_id, suggestion.pair.group_id).catch(() => undefined);
        }
        current.onTurnedOn(pairs.length, suggestion.pair.group_label);
        setSuggestion(null);
      } catch (error) {
        current.onError(error);
      } finally {
        setIsSaving(false);
      }
    },
    [suggestion, is_saving]
  );

  return { suggestion, is_saving, offer, close, dismiss, turnOn };
}
