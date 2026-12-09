import React, { forwardRef } from "react";
import type { IconComponent } from "@/icons/workspace-icons";

/**
 * When the toolbar runs out of room its labels fold into icons, least used first
 * (see `board-toolbar.scss`): 1 folds first (Starred, Hide, Group by), 2 next
 * (Person, Sort), 3 last (Search, Filter). The icon, the count and the tooltip stay.
 */
export type ToolbarCollapseTier = 1 | 2 | 3;

export type ToolbarButtonProps = {
  label: string;
  Icon: IconComponent;
  is_open?: boolean;
  has_selection?: boolean;
  badge_count?: number;
  /** Filter uses the light accent surface while open or applied, as on monday. Other controls use a neutral highlight. */
  variant?: "neutral" | "accent";
  /** Defaults to `label` when set; required when `label` is empty (e.g. the icon-only overflow button). */
  aria_label?: string;
  /** Marks the button as an on/off toggle (e.g. "Starred") and reports its state to assistive tech. */
  is_pressed?: boolean;
  /** Native tooltip, for toggles whose effect the label alone doesn't spell out. */
  title?: string;
  /** Left half of a split button (e.g. Filter and its saved filters chevron): only the left corners are rounded. */
  is_split?: boolean;
  /** How early the label folds into an icon on a narrow toolbar. */
  collapse_tier?: ToolbarCollapseTier;
  onClick: () => void;
};

/** Shared toolbar button for Person/Filter/Sort/Hide/Group by/"...". `forwardRef` so callers can anchor a popover to it. */
const ToolbarButton = forwardRef<HTMLButtonElement, ToolbarButtonProps>(
  (
    {
      label,
      Icon,
      is_open,
      has_selection,
      badge_count,
      variant = "neutral",
      aria_label,
      is_pressed,
      title,
      is_split = false,
      collapse_tier = 2,
      onClick,
    },
    ref
  ) => {
    const is_active = is_open || has_selection;
    const active_class =
      variant === "accent"
        ? "bg-boardtree-accent-surface text-boardtree-text"
        : "bg-boardtree-hover-strong text-boardtree-text";

    return (
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        aria-label={aria_label ?? label}
        aria-pressed={is_pressed}
        title={title}
        data-collapse-tier={label ? collapse_tier : undefined}
        data-variant={variant}
        className={`board-toolbar__button flex h-8 flex-none items-center gap-1.5 whitespace-nowrap ${
          is_split ? "rounded-l-[4px]" : "rounded-[4px]"
        } px-2 text-board-nav transition-colors ${is_active ? active_class : "text-boardtree-text hover:bg-boardtree-hover-strong"}`}
      >
        <Icon size={16} />
        {label && <span className="board-toolbar__label">{label}</span>}
        {/* monday writes the count into the label, e.g. "Filter / 1". Folded, it becomes a small badge. */}
        {label && !!badge_count && (
          <span className="board-toolbar__count" aria-hidden>
            <span className="board-toolbar__count-separator">/ </span>
            {badge_count}
          </span>
        )}
      </button>
    );
  }
);

ToolbarButton.displayName = "ToolbarButton";

export default ToolbarButton;
