import type { BoardPersonOption } from "../../toolbar/types";
import { classifyAttachment } from "../drawerAttachments";
import type { DrawerAttachment, DrawerAttachmentMediaKind, DrawerAttachmentTag, DrawerColumnFile, DrawerComment } from "../types";

/** Where a file of the item lives: uploaded on the item, sent with an update, or stored in a Files column. */
export type ItemFileSource = "item" | "update" | "column";

/** One file of the item, whatever its source, as the Files view lists it. */
export type ItemFile = {
  key: string;
  file_name: string;
  tag: DrawerAttachmentTag;
  tag_color: string;
  media_kind: DrawerAttachmentMediaKind;
  url: string | null;
  /** Image shown on the card, a small copy when the API has one. */
  thumb_url: string | null;
  size_bytes: number | null;
  source: ItemFileSource;
  /** "Update", "Item" or the Files column name. */
  source_label: string;
  author: BoardPersonOption | null;
  added_at: string | null;
  /** Set for files uploaded on the item, the only ones the Files view can delete. */
  attachment_id: string | null;
  is_link: boolean;
};

const ITEM_ATTACHMENT_PREFIX = "item-";

const fromAttachment = (attachment: DrawerAttachment, source: ItemFileSource, comment: DrawerComment | null): ItemFile => {
  const media_kind = attachment.media_kind ?? "file";
  return {
    key: `${source}:${attachment.id}`,
    file_name: attachment.file_name,
    tag: attachment.tag,
    tag_color: attachment.tag_color,
    media_kind,
    url: attachment.download_url ?? null,
    thumb_url: media_kind === "image" ? (attachment.download_url ?? attachment.preview_url ?? null) : null,
    size_bytes: attachment.size_bytes ?? null,
    source,
    source_label: source === "update" ? "Update" : "Item",
    author: comment?.author ?? null,
    added_at: comment?.posted_at ?? null,
    attachment_id: source === "item" && attachment.can_delete ? attachment.id : null,
    is_link: false,
  };
};

const fromColumnFile = (file: DrawerColumnFile): ItemFile => {
  const classified = classifyAttachment(file.file_name);
  const is_image = !file.is_link && (file.mime_type.startsWith("image/") || classified.media_kind === "image");
  return {
    key: `column:${file.column_id}:${file.id}`,
    file_name: file.file_name,
    tag: file.is_link ? "FILE" : classified.tag,
    tag_color: classified.tag_color,
    media_kind: is_image ? "image" : file.mime_type.startsWith("video/") ? "video" : "file",
    url: file.url || null,
    thumb_url: is_image ? (file.thumb_url ?? file.url) : null,
    size_bytes: file.size_bytes > 0 ? file.size_bytes : null,
    source: "column",
    source_label: file.column_label,
    author: null,
    added_at: null,
    attachment_id: null,
    is_link: file.is_link,
  };
};

/** Every file of the item, newest uploads first: item uploads, then update files (in update order), then Files columns. */
export function collectItemFiles(item_attachments: DrawerAttachment[], comments: DrawerComment[], column_files: DrawerColumnFile[]): ItemFile[] {
  return [
    ...item_attachments.filter((attachment) => attachment.id.startsWith(ITEM_ATTACHMENT_PREFIX)).map((attachment) => fromAttachment(attachment, "item", null)),
    ...comments.flatMap((comment) => comment.attachments.map((attachment) => fromAttachment(attachment, "update", comment))),
    ...column_files.map(fromColumnFile),
  ];
}

export function formatFileSize(size_bytes: number | null): string {
  if (size_bytes === null) return "";
  if (size_bytes < 1024) return `${size_bytes} B`;
  if (size_bytes < 1024 * 1024) return `${Math.round(size_bytes / 1024)} KB`;
  return `${(size_bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Starts a download of `file` (or opens a link in a new tab). */
export function downloadItemFile(file: ItemFile): void {
  if (!file.url) return;
  const link = document.createElement("a");
  link.href = file.url;
  link.target = "_blank";
  link.rel = "noreferrer";
  if (!file.is_link) link.download = file.file_name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
