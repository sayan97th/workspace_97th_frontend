import type { DashboardWidget, DashboardWidgetSettings } from "@/types/dashboard";

/** What every widget body receives from its card. */
export type WidgetBodyProps = {
  widget: DashboardWidget;
  /** The card header's control area, for widgets with their own header buttons (calendar). */
  header_slot: HTMLElement | null;
  /** Full screen: room for more detail. */
  is_expanded: boolean;
  onUpdateSettings: (changes: DashboardWidgetSettings) => void;
};
