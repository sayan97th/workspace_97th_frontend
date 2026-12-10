"use client";
import React, { useMemo, useRef, useState } from "react";
import { ChevronDown, Download, ExternalLink, LayoutGrid, List, Search, Trash2, Upload, X } from "lucide-react";
import ConfirmDeleteDialog from "@/components/ui/modal/ConfirmDeleteDialog";
import AnchoredMenu from "@/components/ui/dropdown/AnchoredMenu";
import { FileIcon } from "@/icons/workspace-icons";
import { FilesTabIcon } from "@/icons/drawer-icons";
import FileGalleryDropzone from "../../file-gallery/FileGalleryDropzone";
import PersonAvatar from "../../PersonAvatar";
import { COMMENT_ATTACHMENT_ACCEPT } from "../drawerAttachments";
import FilesEmptyIllustration from "./FilesEmptyIllustration";
import { collectItemFiles, downloadItemFile, formatFileSize, type ItemFile, type ItemFileSource } from "./itemFiles";
import type { ResolvedItemView } from "./itemViewKeys";
import { useItemDrawer } from "./ItemDrawerContext";

type FilesLayout = "grid" | "list";
type SourceFilter = "all" | ItemFileSource;

const LAYOUT_STORAGE_KEY = "item-drawer-files-layout";
/** Gap between the downloads of "Download all", browsers block a burst of simultaneous downloads. */
const DOWNLOAD_ALL_GAP_MS = 350;

const SOURCE_FILTERS: Array<{ value: SourceFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "update", label: "Updates" },
  { value: "item", label: "Item" },
  { value: "column", label: "Columns" },
];

const readStoredLayout = (): FilesLayout => {
  if (typeof window === "undefined") return "grid";
  return window.localStorage.getItem(LAYOUT_STORAGE_KEY) === "list" ? "list" : "grid";
};

/** The colored file type badge, or the image itself for a picture. */
const FileThumb: React.FC<{ file: ItemFile; size: "card" | "row" }> = ({ file, size }) =>
  file.thumb_url ? (
    <img src={file.thumb_url} alt="" loading="lazy" decoding="async" className={`item-files__thumb-image item-files__thumb-image--${size}`} />
  ) : (
    <span className={`item-files__badge item-files__badge--${size}`} style={{ background: file.tag_color }}>
      {file.is_link ? <ExternalLink size={size === "card" ? 22 : 12} /> : file.tag}
    </span>
  );

/**
 * The item's Files view (and, with `view.kind === "file_gallery"`, the larger
 * File gallery): every file of the item in one place, the ones uploaded on the
 * item, the ones sent with its updates and the ones in its Files columns.
 * Search, a source filter, grid or list layout, download one or all, drag and
 * drop anywhere on the view, and "Add file" (upload on the item, or attach to
 * a new update). Files uploaded here are item files, the same ones the board's
 * Files gallery and the Kanban card list.
 */
const ItemFilesView: React.FC<{ view: ResolvedItemView }> = ({ view }) => {
  const { drawer, openView } = useItemDrawer();
  const is_gallery = view.kind === "file_gallery";
  const [stored_layout, setStoredLayout] = useState<FilesLayout>(readStoredLayout);
  const layout: FilesLayout = is_gallery ? "grid" : stored_layout;
  const [query, setQuery] = useState("");
  const [source_filter, setSourceFilter] = useState<SourceFilter>("all");
  const [pending_delete, setPendingDelete] = useState<ItemFile | null>(null);
  const [is_add_menu_open, setIsAddMenuOpen] = useState(false);
  const [is_downloading_all, setIsDownloadingAll] = useState(false);
  const add_menu_anchor_ref = useRef<HTMLButtonElement>(null);
  const update_input_ref = useRef<HTMLInputElement>(null);

  const files = useMemo(() => collectItemFiles(drawer.all_attachments, drawer.comments, drawer.column_files), [drawer.all_attachments, drawer.comments, drawer.column_files]);
  const source_counts = useMemo(() => {
    const counts: Record<ItemFileSource, number> = { item: 0, update: 0, column: 0 };
    files.forEach((file) => {
      counts[file.source] += 1;
    });
    return counts;
  }, [files]);
  const shown_sources = SOURCE_FILTERS.filter((filter) => filter.value === "all" || source_counts[filter.value] > 0);
  const visible_files = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return files.filter(
      (file) => (source_filter === "all" || file.source === source_filter) && (!needle || file.file_name.toLowerCase().includes(needle) || file.source_label.toLowerCase().includes(needle))
    );
  }, [files, query, source_filter]);
  const downloadable_files = visible_files.filter((file) => file.url && !file.is_link);

  const changeLayout = (next: FilesLayout) => {
    setStoredLayout(next);
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, next);
  };

  const downloadAll = () => {
    if (downloadable_files.length === 0) return;
    setIsDownloadingAll(true);
    downloadable_files.forEach((file, index) => setTimeout(() => downloadItemFile(file), index * DOWNLOAD_ALL_GAP_MS));
    setTimeout(() => setIsDownloadingAll(false), downloadable_files.length * DOWNLOAD_ALL_GAP_MS);
  };

  const attachToUpdate = (picked: FileList | null) => {
    const picked_files = picked ? Array.from(picked) : [];
    if (picked_files.length === 0) return;
    drawer.addComposerAttachments(picked_files);
    openView("updates");
  };

  const renderActions = (file: ItemFile) => (
    <span className="item-files__actions">
      {file.url && (
        <button
          type="button"
          className="item-files__action"
          onClick={() => downloadItemFile(file)}
          aria-label={file.is_link ? `Open ${file.file_name}` : `Download ${file.file_name}`}
          title={file.is_link ? "Open" : "Download"}
        >
          {file.is_link ? <ExternalLink size={15} /> : <Download size={15} />}
        </button>
      )}
      {file.attachment_id && (
        <button type="button" className="item-files__action item-files__action--danger" onClick={() => setPendingDelete(file)} aria-label={`Delete ${file.file_name}`} title="Delete">
          <Trash2 size={15} />
        </button>
      )}
    </span>
  );

  return (
    <FileGalleryDropzone onDropFiles={drawer.postAttachments} disabled={drawer.is_uploading_files} className="board-drawer__panel item-files">
      {({ is_drag_active, open }) => (
        <>
          <div className="item-files__toolbar">
            <div className="item-files__add">
              <button type="button" className="item-files__add-main" onClick={open} disabled={drawer.is_uploading_files}>
                {drawer.is_uploading_files ? "Uploading..." : "Add file"}
              </button>
              <button
                ref={add_menu_anchor_ref}
                type="button"
                className="item-files__add-toggle"
                onClick={() => setIsAddMenuOpen((is_open) => !is_open)}
                aria-label="More ways to add a file"
                aria-haspopup="menu"
                aria-expanded={is_add_menu_open}
              >
                <ChevronDown size={15} />
              </button>
              <AnchoredMenu
                anchor_el={add_menu_anchor_ref.current}
                is_open={is_add_menu_open}
                onClose={() => setIsAddMenuOpen(false)}
                align="start"
                width={220}
                items={[
                  { key: "computer", label: "From computer", icon: <Upload size={14} />, onClick: open },
                  { key: "update", label: "Attach to an update", icon: <FilesTabIcon size={14} />, onClick: () => update_input_ref.current?.click() },
                ]}
              />
              <input
                ref={update_input_ref}
                type="file"
                multiple
                hidden
                accept={COMMENT_ATTACHMENT_ACCEPT}
                onChange={(event) => {
                  attachToUpdate(event.target.files);
                  event.target.value = "";
                }}
              />
            </div>

            <label className="item-files__search">
              <Search size={15} aria-hidden="true" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search for files" aria-label="Search for files" />
              {query && (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="item-files__search-clear">
                  <X size={13} />
                </button>
              )}
            </label>

            <div className="item-files__toolbar-end">
              {!is_gallery && (
                <div className="item-files__layout" role="group" aria-label="Layout">
                  <button type="button" aria-pressed={layout === "grid"} onClick={() => changeLayout("grid")} aria-label="Grid view" title="Grid view">
                    <LayoutGrid size={16} />
                  </button>
                  <button type="button" aria-pressed={layout === "list"} onClick={() => changeLayout("list")} aria-label="List view" title="List view">
                    <List size={16} />
                  </button>
                </div>
              )}
              <button
                type="button"
                className="item-files__icon-button"
                onClick={downloadAll}
                disabled={downloadable_files.length === 0 || is_downloading_all}
                aria-label="Download all files"
                title="Download all"
              >
                <Download size={17} />
              </button>
            </div>
          </div>

          {drawer.files_upload_error && (
            <div role="alert" className="board-drawer__error board-drawer__error--row item-files__error">
              <span className="flex-1">{drawer.files_upload_error}</span>
              <button type="button" onClick={drawer.dismissFilesUploadError} aria-label="Dismiss" className="board-drawer__banner-close">
                <X size={12} />
              </button>
            </div>
          )}

          {files.length === 0 ? (
            <div className="shell-scrollbar board-drawer__scroll item-files__scroll">
              <div className="item-files__empty">
                <FilesEmptyIllustration className="item-files__empty-art" />
                <p className="item-files__empty-title">
                  <strong>Drag &amp; drop</strong> or <strong>add files here</strong>
                </p>
                <p className="item-files__empty-text">Upload, comment and review every file of this item in one place.</p>
                <button type="button" onClick={open} disabled={drawer.is_uploading_files} className="item-files__primary">
                  <Upload size={15} />
                  {drawer.is_uploading_files ? "Uploading..." : "Add file"}
                </button>
              </div>
            </div>
          ) : (
            <div className="shell-scrollbar board-drawer__scroll item-files__scroll">
              {shown_sources.length > 2 && (
                <div className="item-files__sources" role="group" aria-label="Show files from">
                  {shown_sources.map((filter) => (
                    <button key={filter.value} type="button" aria-pressed={source_filter === filter.value} onClick={() => setSourceFilter(filter.value)} className="item-files__source">
                      {filter.label}
                      <span className="item-files__source-count">{filter.value === "all" ? files.length : source_counts[filter.value]}</span>
                    </button>
                  ))}
                </div>
              )}

              {visible_files.length === 0 ? (
                <p className="item-files__no-match">No files match &quot;{query.trim()}&quot;.</p>
              ) : layout === "grid" ? (
                <ul className="item-files__grid" data-gallery={is_gallery || undefined}>
                  {visible_files.map((file) => (
                    <li key={file.key} className="item-files__card">
                      <button type="button" className="item-files__card-preview" onClick={() => downloadItemFile(file)} disabled={!file.url} aria-label={`Open ${file.file_name}`}>
                        <FileThumb file={file} size="card" />
                      </button>
                      <div className="item-files__card-body">
                        <span className="item-files__name" title={file.file_name}>
                          {file.file_name}
                        </span>
                        <span className="item-files__meta">
                          {file.author && <PersonAvatar person={file.author} size={16} />}
                          <span className="item-files__meta-text">{[file.source_label, formatFileSize(file.size_bytes)].filter(Boolean).join(" · ")}</span>
                        </span>
                      </div>
                      {renderActions(file)}
                    </li>
                  ))}
                </ul>
              ) : (
                <ul className="item-files__list">
                  {visible_files.map((file) => (
                    <li key={file.key} className="item-files__row">
                      <FileThumb file={file} size="row" />
                      <span className="item-files__name" title={file.file_name}>
                        {file.file_name}
                      </span>
                      <span className="item-files__row-source">{file.source_label}</span>
                      <span className="item-files__row-meta">{file.added_at ?? formatFileSize(file.size_bytes)}</span>
                      {renderActions(file)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {is_drag_active && (
            <div className="drawer-files__drop">
              <Upload size={30} />
              <p>Drop files to upload</p>
            </div>
          )}

          <ConfirmDeleteDialog
            is_open={pending_delete !== null}
            title="Delete file?"
            targets={pending_delete ? [{ id: pending_delete.key, label: pending_delete.file_name, icon: <FileIcon size={16} />, meta: "File" }] : []}
            is_permanent
            confirm_label="Delete file"
            onClose={() => setPendingDelete(null)}
            onConfirm={() => {
              if (pending_delete?.attachment_id) drawer.deleteAttachment(pending_delete.attachment_id);
              setPendingDelete(null);
            }}
          />
        </>
      )}
    </FileGalleryDropzone>
  );
};

export default ItemFilesView;
