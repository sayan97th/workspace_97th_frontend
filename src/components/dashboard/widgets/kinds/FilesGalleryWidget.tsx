"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, FileText, LayoutGrid, Link2, List, Search, X } from "lucide-react";
import Tooltip from "@/components/ui/tooltip/Tooltip";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import { buildFiles, isImageFile, type GalleryFile } from "../widgetData";
import { WidgetEmpty, useDataWidgetGate } from "./WidgetState";
import type { WidgetBodyProps } from "./types";

const formatSize = (bytes: number): string => {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const extensionOf = (name: string): string => {
  const parts = name.split(".");
  return parts.length > 1 ? parts.pop()!.slice(0, 4).toUpperCase() : "FILE";
};

const FilePreview: React.FC<{ file: GalleryFile }> = ({ file }) => {
  if (isImageFile(file)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={file.thumb_url || file.url} alt="" loading="lazy" />;
  }
  if (file.kind === "link") return <Link2 size={28} />;
  return (
    <span className="files-widget__ext">
      <FileText size={26} />
      {extensionOf(file.file_name)}
    </span>
  );
};

/**
 * Files Gallery widget, like monday.com's: every file in the Files columns of the connected
 * boards as thumbnails or a list, searchable by file or item name, each one opening in a new
 * tab and downloadable, with a link to the item it belongs to.
 */
const FilesGalleryWidget: React.FC<WidgetBodyProps> = ({ widget, onUpdateSettings }) => {
  const gate = useDataWidgetGate("files_gallery");
  const { data, filter, can_edit } = useDashboardWidgetContext();
  const [query, setQuery] = useState("");
  // Anyone can switch the layout for themselves, editors also save it for everyone.
  const [layout, setLayout] = useState<"grid" | "list">(widget.settings.gallery_layout ?? "grid");
  const switchLayout = (next: "grid" | "list") => {
    setLayout(next);
    if (can_edit) onUpdateSettings({ gallery_layout: next });
  };

  const files = useMemo(() => (data ? buildFiles(data, widget.settings, filter) : []), [data, widget.settings, filter]);
  const lowered = query.trim().toLowerCase();
  const visible = lowered
    ? files.filter((file) => file.file_name.toLowerCase().includes(lowered) || file.item.name.toLowerCase().includes(lowered))
    : files;

  if (gate) return gate;
  if (files.length === 0) {
    return <WidgetEmpty kind="files_gallery" title="No files yet" hint="Files added to a Files column on the connected boards show here." />;
  }

  return (
    <div className="files-widget">
      <div className="files-widget__toolbar">
        <label className="files-widget__search">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search for files" aria-label="Search for files" />
          {query ? (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
              <X size={13} />
            </button>
          ) : (
            <Search size={14} />
          )}
        </label>
        <div className="files-widget__switch" role="group" aria-label="Layout">
          <button
            type="button"
            aria-pressed={layout === "grid"}
            onClick={() => switchLayout("grid")}
            aria-label="Grid"
          >
            <LayoutGrid size={16} />
          </button>
          <button type="button" aria-pressed={layout === "list"} onClick={() => switchLayout("list")} aria-label="List">
            <List size={16} />
          </button>
        </div>
      </div>
      <p className="files-widget__count">
        Showing {visible.length} out of {files.length} files
      </p>

      <div className={`files-widget__items files-widget__items--${layout}`}>
        {visible.map((file) => (
          <article key={`${file.item.board.id}-${file.item.id}-${file.id}`} className="files-widget__file">
            <a href={file.url} target="_blank" rel="noopener noreferrer" className="files-widget__preview" title={file.file_name}>
              <FilePreview file={file} />
            </a>
            <div className="files-widget__meta">
              <a href={file.url} target="_blank" rel="noopener noreferrer" className="files-widget__name" title={file.file_name}>
                {file.file_name}
              </a>
              <Link href={`/boards/${file.item.board.id}/pulses/${file.item.id}`} className="files-widget__item" title={`${file.item.name} | ${file.item.board.label}`}>
                {file.item.name}
              </Link>
              {layout === "list" && <span className="files-widget__size">{formatSize(file.size_bytes)}</span>}
            </div>
            <div className="files-widget__actions">
              {file.kind === "link" ? (
                <Tooltip content="Open link" className="flex">
                  <a href={file.url} target="_blank" rel="noopener noreferrer" aria-label="Open link">
                    <ExternalLink size={14} />
                  </a>
                </Tooltip>
              ) : (
                <Tooltip content="Download" className="flex">
                  <a href={file.url} download={file.file_name} target="_blank" rel="noopener noreferrer" aria-label={`Download ${file.file_name}`}>
                    <Download size={14} />
                  </a>
                </Tooltip>
              )}
            </div>
          </article>
        ))}
        {visible.length === 0 && <p className="files-widget__none">No files match &ldquo;{query.trim()}&rdquo;</p>}
      </div>
    </div>
  );
};

export default FilesGalleryWidget;
