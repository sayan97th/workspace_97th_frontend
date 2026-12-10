import React from "react";
import type { DashboardWidgetKind, DashboardWidgetSettings } from "@/types/dashboard";

export type WidgetCategory = "data" | "time" | "content";

export type WidgetCatalogEntry = {
  kind: DashboardWidgetKind;
  label: string;
  description: string;
  category: WidgetCategory;
  /** Reads the connected boards, so it needs at least one. */
  needs_boards: boolean;
  /** Size of a new widget on the 12 column grid. */
  w: number;
  h: number;
  /** Shown in the short "Add widget" menu, the rest live in "More widgets". */
  is_featured: boolean;
  default_settings: DashboardWidgetSettings;
};

/** Every widget, in the order monday.com's "Add widget" menu lists them. */
export const WIDGET_CATALOG: WidgetCatalogEntry[] = [
  {
    kind: "chart",
    label: "Chart",
    description: "Create chart widget to visually show data from your boards",
    category: "data",
    needs_boards: true,
    w: 6,
    h: 8,
    is_featured: true,
    default_settings: { chart_type: "bar", aggregate: "count", date_bucket: "month", show_labels: true },
  },
  {
    kind: "numbers",
    label: "Numbers",
    description: "Get a quick view on all number columns",
    category: "data",
    needs_boards: true,
    w: 3,
    h: 4,
    is_featured: true,
    default_settings: { unit_position: "left", decimals: 0, accent: "#2783c5" },
  },
  {
    kind: "battery",
    label: "Battery",
    description: "Your progress at a glance",
    category: "data",
    needs_boards: true,
    w: 6,
    h: 5,
    is_featured: true,
    default_settings: {},
  },
  {
    kind: "calendar",
    label: "Calendar",
    description: "See every dated item of your boards in a monthly calendar",
    category: "time",
    needs_boards: true,
    w: 12,
    h: 10,
    is_featured: true,
    default_settings: {},
  },
  {
    kind: "gantt",
    label: "Gantt",
    description: "Plan, track and present your projects visually using the Gantt chart",
    category: "time",
    needs_boards: true,
    w: 12,
    h: 9,
    is_featured: true,
    default_settings: { color_by: "group" },
  },
  {
    kind: "files_gallery",
    label: "Files Gallery",
    description: "Manage and collaborate on your files with your team",
    category: "data",
    needs_boards: true,
    w: 6,
    h: 9,
    is_featured: true,
    default_settings: { gallery_layout: "grid" },
  },
  {
    kind: "table",
    label: "Table",
    description: "Work with the items of your connected boards right on the dashboard",
    category: "data",
    needs_boards: true,
    w: 12,
    h: 12,
    is_featured: false,
    default_settings: {},
  },
  {
    kind: "text",
    label: "Text",
    description: "Add notes, goals or instructions for everyone who opens the dashboard",
    category: "content",
    needs_boards: false,
    w: 4,
    h: 5,
    is_featured: false,
    default_settings: { content: "", background: "#ffffff" },
  },
  {
    kind: "countdown",
    label: "Countdown",
    description: "Count down the days to a launch, a deadline or any important date",
    category: "time",
    needs_boards: false,
    w: 4,
    h: 5,
    is_featured: false,
    default_settings: { target_at: null },
  },
  {
    kind: "clock",
    label: "World clock",
    description: "Keep track of the local time of your team around the world",
    category: "time",
    needs_boards: false,
    w: 4,
    h: 5,
    is_featured: false,
    default_settings: { time_zones: [] },
  },
];

export const WIDGET_CATEGORY_LABELS: Record<WidgetCategory, string> = {
  data: "Data and reports",
  time: "Time and planning",
  content: "Content",
};

/**
 * Widgets drawn from the dashboard's board data (`DashboardWidgetData`). The others (Table reads
 * its boards itself, Text, Countdown, Clock) never need it, so a dashboard holding only those
 * skips downloading it.
 */
export const DATA_WIDGET_KINDS: ReadonlySet<DashboardWidgetKind> = new Set<DashboardWidgetKind>([
  "chart",
  "numbers",
  "battery",
  "calendar",
  "gantt",
  "files_gallery",
]);

export const getCatalogEntry = (kind: DashboardWidgetKind): WidgetCatalogEntry =>
  WIDGET_CATALOG.find((entry) => entry.kind === kind) ?? WIDGET_CATALOG[0];

/**
 * A small colored illustration per widget, like the thumbnails monday.com shows in its
 * "Add widget" menu and widget center. Pure SVG, so it stays sharp at any size.
 */
export const WidgetThumbnail: React.FC<{ kind: DashboardWidgetKind; size?: number }> = ({ kind, size = 36 }) => {
  const common = { width: size, height: size, viewBox: "0 0 36 36", fill: "none", "aria-hidden": true } as const;

  switch (kind) {
    case "chart":
      return (
        <svg {...common}>
          <rect x="4" y="18" width="6" height="14" rx="1.5" fill="#2783c5" />
          <rect x="12" y="10" width="6" height="22" rx="1.5" fill="#e29703" />
          <rect x="20" y="14" width="6" height="18" rx="1.5" fill="#9a7ab6" />
          <rect x="28" y="4" width="4" height="28" rx="1.5" fill="#60943f" />
        </svg>
      );
    case "numbers":
      return (
        <svg {...common}>
          <rect x="2" y="7" width="32" height="22" rx="5" fill="#e9f3f9" />
          <text x="18" y="23" textAnchor="middle" fontSize="12" fontWeight="700" fill="#2783c5" fontFamily="inherit">
            $378k
          </text>
        </svg>
      );
    case "battery":
      return (
        <svg {...common}>
          <rect x="2" y="11" width="32" height="14" rx="3" fill="#eceff8" />
          <rect x="2" y="11" width="16" height="14" rx="3" fill="#60943f" />
          <rect x="18" y="11" width="8" height="14" fill="#e29703" />
          <rect x="26" y="11" width="5" height="14" fill="#e53e2e" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="30" height="27" rx="4" fill="#fff" stroke="#c3c6d4" />
          <rect x="3" y="5" width="30" height="7" rx="4" fill="#e53e2e" />
          <rect x="7" y="16" width="10" height="3" rx="1.5" fill="#e53e2e" />
          <rect x="19" y="21" width="10" height="3" rx="1.5" fill="#2783c5" />
          <rect x="7" y="26" width="13" height="3" rx="1.5" fill="#9a7ab6" />
        </svg>
      );
    case "gantt":
      return (
        <svg {...common}>
          <rect x="3" y="6" width="14" height="5" rx="2.5" fill="#2783c5" />
          <rect x="11" y="15" width="16" height="5" rx="2.5" fill="#60943f" />
          <rect x="19" y="24" width="14" height="5" rx="2.5" fill="#e29703" />
          <path d="M17 8.5 H20 V17.5 H23" stroke="#676879" strokeWidth="1" />
        </svg>
      );
    case "files_gallery":
      return (
        <svg {...common}>
          <rect x="3" y="6" width="14" height="11" rx="2" fill="#e29703" />
          <rect x="19" y="6" width="14" height="11" rx="2" fill="#d55b08" />
          <rect x="3" y="19" width="14" height="11" rx="2" fill="#8cd1cb" />
          <rect x="19" y="19" width="14" height="11" rx="2" fill="#9a7ab6" />
          <circle cx="8" cy="10" r="1.6" fill="#fff" />
        </svg>
      );
    case "table":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="30" height="26" rx="3" fill="#fff" stroke="#c3c6d4" />
          <rect x="3" y="5" width="3" height="26" rx="1.5" fill="#2783c5" />
          <path d="M6 13 H33 M6 19 H33 M6 25 H33 M17 5 V31" stroke="#d0d4e4" />
          <rect x="22" y="15" width="8" height="2.5" rx="1" fill="#60943f" />
          <rect x="22" y="21" width="8" height="2.5" rx="1" fill="#e29703" />
        </svg>
      );
    case "text":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="30" height="26" rx="4" fill="#fff4cc" />
          <rect x="8" y="11" width="20" height="3" rx="1.5" fill="#2b3c40" />
          <rect x="8" y="17" width="16" height="2" rx="1" fill="#9699a6" />
          <rect x="8" y="22" width="18" height="2" rx="1" fill="#9699a6" />
        </svg>
      );
    case "countdown":
      return (
        <svg {...common}>
          <circle cx="18" cy="19" r="13" fill="#fff" stroke="#e53e2e" strokeWidth="2.5" />
          <path d="M18 11 V19 L23 22" stroke="#2b3c40" strokeWidth="2" strokeLinecap="round" />
          <rect x="15" y="2" width="6" height="3" rx="1" fill="#e53e2e" />
        </svg>
      );
    case "clock":
      return (
        <svg {...common}>
          <circle cx="18" cy="18" r="14" fill="#e9f3f9" />
          <path d="M4 18 H32 M18 4 C12 10 12 26 18 32 M18 4 C24 10 24 26 18 32" stroke="#2783c5" strokeWidth="1.3" />
          <circle cx="26" cy="26" r="7" fill="#fff" stroke="#2b3c40" strokeWidth="1.5" />
          <path d="M26 22.5 V26 H28.5" stroke="#2b3c40" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
};
