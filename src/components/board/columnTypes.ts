import { PALETTE, PALETTE_CYCLE } from "@/lib/color-palette";
import type { BoardColumnSwatch } from "./types";

/**
 * The canonical set of board column data-types. Kept here (in the generic board
 * kit) so both the presentational kit and the engine's API layer
 * (`@/types/board-content`, which re-exports this as `BoardColumnType`) share a
 * single source of truth without creating a circular import.
 */
export type BoardColumnKind =
  | "text"
  | "status"
  | "people"
  | "date"
  | "tags"
  | "dropdown"
  | "number"
  | "checkbox"
  | "timeline"
  | "dependency"
  | "label"
  | "progress"
  | "long_text"
  | "phone"
  | "email"
  | "rating"
  | "vote"
  | "link"
  | "files"
  | "time_tracking"
  | "auto_number"
  | "formula"
  | "connect_board"
  | "mirror"
  | "checklist"
  | "button"
  | "doc"
  | "world_clock"
  | "location"
  | "creation_log"
  | "last_updated"
  | "item_number"
  | "week"
  | "country"
  | "color_picker"
  | "hour"
  | "progress_tracking";

/** Colour + glyph badge shown for each column kind across every picker (Add column, Sort, Group by, Hide, Filter), all from Tonk's palette. */
export const COLUMN_KIND_SWATCH: Record<BoardColumnKind, BoardColumnSwatch> = {
  text: { accent_color: PALETTE.blue, glyph: "Te" },
  status: { accent_color: PALETTE.green, glyph: "St" },
  people: { accent_color: PALETTE.lavender, glyph: "Pp" },
  date: { accent_color: PALETTE.teal, glyph: "Da" },
  tags: { accent_color: PALETTE.plum, glyph: "Dp" },
  dropdown: { accent_color: PALETTE.moss, glyph: "▾" },
  number: { accent_color: PALETTE.amber, glyph: "#", glyph_text_color: PALETTE.charcoal },
  checkbox: { accent_color: PALETTE.teal, glyph: "Ck" },
  timeline: { accent_color: PALETTE.orange, glyph: "Tl" },
  dependency: { accent_color: PALETTE.rust, glyph: "De" },
  label: { accent_color: PALETTE.plum, glyph: "◇" },
  progress: { accent_color: PALETTE.blue, glyph: "%" },
  long_text: { accent_color: PALETTE.amber, glyph: "¶", glyph_text_color: PALETTE.charcoal },
  phone: { accent_color: PALETTE.orange, glyph: "☎", glyph_text_color: PALETTE.charcoal },
  email: { accent_color: PALETTE.orange, glyph: "@" },
  rating: { accent_color: PALETTE.amber, glyph: "★", glyph_text_color: PALETTE.charcoal },
  vote: { accent_color: PALETTE.red, glyph: "♥" },
  link: { accent_color: PALETTE.deep_teal, glyph: "🔗" },
  files: { accent_color: PALETTE.rust, glyph: "📎" },
  time_tracking: { accent_color: PALETTE.blue, glyph: "⏱" },
  auto_number: { accent_color: PALETTE.slate, glyph: "#" },
  formula: { accent_color: PALETTE.lavender, glyph: "ƒ" },
  connect_board: { accent_color: PALETTE.rust, glyph: "⛓" },
  mirror: { accent_color: PALETTE.deep_teal, glyph: "⧉" },
  checklist: { accent_color: PALETTE.green, glyph: "☑" },
  button: { accent_color: PALETTE.blue, glyph: "▶" },
  doc: { accent_color: PALETTE.blue, glyph: "Dc" },
  world_clock: { accent_color: PALETTE.green, glyph: "◷" },
  location: { accent_color: PALETTE.rose, glyph: "⌖" },
  creation_log: { accent_color: PALETTE.lavender, glyph: "Cl" },
  last_updated: { accent_color: PALETTE.rose, glyph: "Lu" },
  item_number: { accent_color: PALETTE.amber, glyph: "1.", glyph_text_color: PALETTE.charcoal },
  week: { accent_color: PALETTE.amber, glyph: "W", glyph_text_color: PALETTE.charcoal },
  country: { accent_color: PALETTE.green, glyph: "⚑" },
  color_picker: { accent_color: PALETTE.teal, glyph: "◐" },
  hour: { accent_color: PALETTE.amber, glyph: "◔", glyph_text_color: PALETTE.charcoal },
  progress_tracking: { accent_color: PALETTE.lavender, glyph: "▰" },
};

/** Which group of the Add-column menu a type belongs to (mirrors Monday's "Essentials"/"Super useful" sections). */
export type ColumnTypeSection = "essentials" | "super_useful";

/** A column type the user can add to a board from the Add-column menu. */
export type AddableColumnType = {
  kind: BoardColumnKind;
  /** Display name in the picker and default header label for the new column. */
  label: string;
  /** One-line description shown in the picker (also used as the search hint). */
  description: string;
  swatch: BoardColumnSwatch;
  /** Sensible starting width for the new column, in pixels. */
  default_width: number;
  section: ColumnTypeSection;
  /** Whether cells of this type let the user pick from a colour-coded option list (status/dropdown). */
  has_options: boolean;
};

/**
 * The ordered list of column types the Add-column menu offers, in the order
 * and grouping of monday.com's own picker. "Dropdown" maps to its own
 * `dropdown` kind — a chip multi-select from the column's fixed option list,
 * with no search box or free-form "create tag" affordance (see
 * `BoardColumn::TYPE_DROPDOWN` on the API side). "Label" maps to the `label`
 * kind — a single-select pill like Status, but rendered as an outline badge
 * instead of a filled one (see `BoardColumn::TYPE_LABEL` on the API side).
 * "Dependency" isn't part of the design this menu was modeled on, but stays
 * listed since it already powers the Gantt view's arrows/auto-reschedule.
 */
export const ADDABLE_COLUMN_TYPES: AddableColumnType[] = [
  {
    kind: "status",
    label: "Status",
    description: "Track progress with colour-coded labels",
    swatch: COLUMN_KIND_SWATCH.status,
    default_width: 160,
    section: "essentials",
    has_options: true,
  },
  {
    kind: "dropdown",
    label: "Dropdown",
    description: "Pick one or more labels from a list",
    swatch: COLUMN_KIND_SWATCH.dropdown,
    default_width: 180,
    section: "essentials",
    has_options: true,
  },
  {
    kind: "text",
    label: "Text",
    description: "Free-form text",
    swatch: COLUMN_KIND_SWATCH.text,
    default_width: 200,
    section: "essentials",
    has_options: false,
  },
  {
    kind: "date",
    label: "Date",
    description: "Pick a calendar date",
    swatch: COLUMN_KIND_SWATCH.date,
    default_width: 150,
    section: "essentials",
    has_options: false,
  },
  {
    kind: "label",
    label: "Label",
    description: "A single outline badge from a colour-coded list",
    swatch: COLUMN_KIND_SWATCH.label,
    default_width: 132,
    section: "essentials",
    has_options: true,
  },
  {
    kind: "progress",
    label: "Progress",
    description: "A manually-set 0-100% value",
    swatch: COLUMN_KIND_SWATCH.progress,
    default_width: 156,
    section: "essentials",
    has_options: false,
  },
  {
    kind: "timeline",
    label: "Timeline",
    description: "A start and end date, drives the Gantt view",
    swatch: COLUMN_KIND_SWATCH.timeline,
    default_width: 190,
    section: "essentials",
    has_options: false,
  },
  {
    kind: "people",
    label: "People",
    description: "Assign board members",
    swatch: COLUMN_KIND_SWATCH.people,
    default_width: 150,
    section: "essentials",
    has_options: false,
  },
  {
    kind: "number",
    label: "Numbers",
    description: "Store numeric values",
    swatch: COLUMN_KIND_SWATCH.number,
    default_width: 130,
    section: "essentials",
    has_options: false,
  },
  {
    kind: "long_text",
    label: "Long text",
    description: "A multi-line note",
    swatch: COLUMN_KIND_SWATCH.long_text,
    default_width: 240,
    section: "essentials",
    has_options: false,
  },
  {
    kind: "phone",
    label: "Phone",
    description: "Store a phone number",
    swatch: COLUMN_KIND_SWATCH.phone,
    default_width: 150,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "email",
    label: "Email",
    description: "Store an email address",
    swatch: COLUMN_KIND_SWATCH.email,
    default_width: 190,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "tags",
    label: "Tags",
    description: "Colour-coded hashtag labels",
    swatch: { accent_color: "#60943f", glyph: "#" },
    default_width: 180,
    section: "super_useful",
    has_options: true,
  },
  {
    kind: "checkbox",
    label: "Checkbox",
    description: "A simple done / not-done toggle",
    swatch: COLUMN_KIND_SWATCH.checkbox,
    default_width: 110,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "dependency",
    label: "Dependency",
    description: "Link items that must finish before this one starts",
    swatch: COLUMN_KIND_SWATCH.dependency,
    default_width: 170,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "rating",
    label: "Rating",
    description: "Rate items on a 5-star scale",
    swatch: COLUMN_KIND_SWATCH.rating,
    default_width: 140,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "vote",
    label: "Vote",
    description: "Let the team vote on items",
    swatch: COLUMN_KIND_SWATCH.vote,
    default_width: 110,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "link",
    label: "Link",
    description: "A clickable URL with its own display text",
    swatch: COLUMN_KIND_SWATCH.link,
    default_width: 200,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "files",
    label: "Files",
    description: "Attach one or more files directly to this cell",
    swatch: COLUMN_KIND_SWATCH.files,
    default_width: 150,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "time_tracking",
    label: "Time Tracking",
    description: "Track time spent with a start/stop timer",
    swatch: COLUMN_KIND_SWATCH.time_tracking,
    default_width: 150,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "auto_number",
    label: "Item ID",
    description: "A read-only sequential number assigned when an item is created",
    swatch: COLUMN_KIND_SWATCH.auto_number,
    default_width: 100,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "doc",
    label: "Doc",
    description: "Document your work and increase collaboration",
    swatch: COLUMN_KIND_SWATCH.doc,
    default_width: 170,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "world_clock",
    label: "World clock",
    description: "Keep track of the time anywhere in the world",
    swatch: COLUMN_KIND_SWATCH.world_clock,
    default_width: 160,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "location",
    label: "Location",
    description: "Store an address and open it on a map",
    swatch: COLUMN_KIND_SWATCH.location,
    default_width: 200,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "creation_log",
    label: "Creation log",
    description: "Add the item's creator and creation date automatically",
    swatch: COLUMN_KIND_SWATCH.creation_log,
    default_width: 180,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "last_updated",
    label: "Last updated",
    description: "Add the person that last updated the item and the date",
    swatch: COLUMN_KIND_SWATCH.last_updated,
    default_width: 180,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "item_number",
    label: "Auto number",
    description: "Number items according to their order in the group",
    swatch: COLUMN_KIND_SWATCH.item_number,
    default_width: 110,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "week",
    label: "Week",
    description: "Select the week on which each item should be completed",
    swatch: COLUMN_KIND_SWATCH.week,
    default_width: 170,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "country",
    label: "Country",
    description: "Choose a country",
    swatch: COLUMN_KIND_SWATCH.country,
    default_width: 170,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "color_picker",
    label: "Color picker",
    description: "Manage a design system using a color palette",
    swatch: COLUMN_KIND_SWATCH.color_picker,
    default_width: 150,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "hour",
    label: "Hour",
    description: "Add times to manage and schedule tasks, shifts and more",
    swatch: COLUMN_KIND_SWATCH.hour,
    default_width: 120,
    section: "super_useful",
    has_options: false,
  },
  {
    kind: "progress_tracking",
    label: "Progress tracking",
    description: "Show progress by combining status columns in a battery",
    swatch: COLUMN_KIND_SWATCH.progress_tracking,
    default_width: 180,
    section: "super_useful",
    has_options: false,
  },
];

/** Human-readable heading for each Add-column menu section, in display order. */
export const COLUMN_TYPE_SECTIONS: { id: ColumnTypeSection; label: string }[] = [
  { id: "essentials", label: "Essentials" },
  { id: "super_useful", label: "Super useful" },
];

/** Default palette for auto-colouring newly created status/dropdown options, cycled by index (Tonk's palette). */
export const COLUMN_OPTION_PALETTE = PALETTE_CYCLE;
