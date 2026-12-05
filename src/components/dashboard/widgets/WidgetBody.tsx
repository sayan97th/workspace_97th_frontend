"use client";
import React from "react";
import type { DashboardWidgetKind } from "@/types/dashboard";
import BatteryWidget from "./kinds/BatteryWidget";
import CalendarWidget from "./kinds/CalendarWidget";
import ChartWidget from "./kinds/ChartWidget";
import ClockWidget from "./kinds/ClockWidget";
import CountdownWidget from "./kinds/CountdownWidget";
import FilesGalleryWidget from "./kinds/FilesGalleryWidget";
import GanttWidget from "./kinds/GanttWidget";
import NumbersWidget from "./kinds/NumbersWidget";
import TableWidget from "./kinds/TableWidget";
import TextWidget from "./kinds/TextWidget";
import type { WidgetBodyProps } from "./kinds/types";

/** One component per widget kind, a new kind only needs an entry here and in the catalog. */
const BODIES: Record<DashboardWidgetKind, React.FC<WidgetBodyProps>> = {
  chart: ChartWidget,
  numbers: NumbersWidget,
  battery: BatteryWidget,
  calendar: CalendarWidget,
  gantt: GanttWidget,
  files_gallery: FilesGalleryWidget,
  table: TableWidget,
  text: TextWidget,
  countdown: CountdownWidget,
  clock: ClockWidget,
};

const WidgetBody: React.FC<WidgetBodyProps> = (props) => {
  const Body = BODIES[props.widget.kind];
  return Body ? <Body {...props} /> : null;
};

export default WidgetBody;
