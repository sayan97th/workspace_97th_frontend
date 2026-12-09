"use client";

import { useId, useState, type ReactNode } from "react";
import type { DuplicateNodeOptions } from "../types";
import { AddSubitemIcon, UpdatesBubbleIcon } from "./row-menu-icons";
import "./duplicate-options-panel.scss";

/** What the row being duplicated has to copy along, the counts shown next to each option. */
export interface DuplicateContentCounts {
  /** Direct subitems, null for a subitem row (it can't have any). */
  subitem_count: number | null;
  /** Updates posted on the row itself. */
  update_count: number;
  /** Updates posted on its subitems, copied too when subitems are. */
  subitem_update_count: number;
}

interface DuplicateOptionsPanelProps {
  counts: DuplicateContentCounts;
  onDuplicate: (options: DuplicateNodeOptions) => void;
}

/** True when the row has nothing besides itself to copy, Duplicate then runs straight from the menu row. */
export const hasNothingToCopyAlong = ({ subitem_count, update_count, subitem_update_count }: DuplicateContentCounts): boolean =>
  !subitem_count && update_count + subitem_update_count === 0;

interface OptionRowProps {
  icon: ReactNode;
  label: string;
  count: number;
  is_checked: boolean;
  is_disabled?: boolean;
  onToggle: () => void;
}

/** One "include this" line: icon, label, count and a switch. The whole line toggles. */
const OptionRow = ({ icon, label, count, is_checked, is_disabled = false, onToggle }: OptionRowProps) => {
  const label_id = useId();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={is_checked}
      aria-labelledby={label_id}
      disabled={is_disabled}
      onClick={onToggle}
      className="duplicate-options__row"
      data-checked={is_checked || undefined}
    >
      <span className="duplicate-options__icon" aria-hidden="true">{icon}</span>
      <span id={label_id} className="duplicate-options__label">{label}</span>
      <span className="duplicate-options__count">{count}</span>
      <span className="duplicate-options__switch" aria-hidden="true">
        <span className="duplicate-options__knob" />
      </span>
    </button>
  );
};

/**
 * The row menu's Duplicate flyout, monday.com's "Duplicate with/without
 * updates" choice as two independent switches: Subitems (root items only)
 * and Updates, then a single Duplicate button. The updates count follows the
 * Subitems switch, since subitem updates only come along with the subitems.
 */
export default function DuplicateOptionsPanel({ counts, onDuplicate }: DuplicateOptionsPanelProps) {
  const has_subitems = !!counts.subitem_count;
  const [with_subitems, setWithSubitems] = useState(has_subitems);
  const [with_updates, setWithUpdates] = useState(false);

  const update_count = counts.update_count + (with_subitems ? counts.subitem_update_count : 0);

  return (
    <form
      className="duplicate-options"
      onSubmit={(event) => {
        event.preventDefault();
        onDuplicate({ with_subitems: has_subitems && with_subitems, with_updates: with_updates && update_count > 0 });
      }}
    >
      <div className="duplicate-options__list">
        {counts.subitem_count !== null && (
          <OptionRow
            icon={<AddSubitemIcon size={16} />}
            label="Subitems"
            count={counts.subitem_count}
            is_checked={has_subitems && with_subitems}
            is_disabled={!has_subitems}
            onToggle={() => setWithSubitems((current) => !current)}
          />
        )}
        <OptionRow
          icon={<UpdatesBubbleIcon size={16} />}
          label="Updates"
          count={update_count}
          is_checked={with_updates && update_count > 0}
          is_disabled={update_count === 0}
          onToggle={() => setWithUpdates((current) => !current)}
        />
      </div>

      <button type="submit" className="duplicate-options__submit">
        Duplicate
      </button>
    </form>
  );
}
