import type { DashboardWidget, DashboardWidgetSettings } from "@/types/dashboard";
import type { ChartSelection } from "../widgetData";

/** What every widget body receives from its card. */
export type WidgetBodyProps = {
  widget: DashboardWidget;
  /** The card header's control area, for widgets with their own header buttons (calendar). */
  header_slot: HTMLElement | null;
  /** Full screen: room for more detail. */
  is_expanded: boolean;
  onUpdateSettings: (changes: DashboardWidgetSettings) => void;
  /** Chart widgets: the segment picked by a click, the others fade. */
  chart_selection?: ChartSelection | null;
  /** Chart widgets: a click on a segment (null clears it). Segments are not clickable without it. */
  onChartSelect?: (selection: ChartSelection | null) => void;
};
