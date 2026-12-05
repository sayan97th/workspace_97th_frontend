"use client";
import React, { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { CheckIcon, CloseIcon, SearchIcon } from "@/icons/workspace-icons";
import { DragHandleIcon } from "@/icons/board-icons";
import NavItemIcon from "@/components/workspace-nav/NavItemIcon";
import { getApiErrorMessage } from "@/lib/api-error";
import { dashboardService } from "@/services/dashboard.service";
import type { DashboardBoardOption, DashboardConnectedBoard } from "@/types/dashboard";

/** How long typing in the search box waits before asking the server. */
const SEARCH_DELAY_MS = 250;

/** Why a board can be missing from "Select boards", matching what `DashboardBoardService` lists. */
const MISSING_BOARD_REASONS = [
  "Private boards show only if you were added to them. Ask the board owner to add you.",
  "Archived and deleted boards are not listed.",
  "Docs and other dashboards can't be connected.",
];

type SelectedBoard = {
  id: number;
  label: string;
  board_type: string | null;
  path: string;
  /** A private board somebody else connected, the viewer cannot see its name but it stays connected. */
  is_locked: boolean;
};

export type ConnectBoardsModalProps = {
  is_open: boolean;
  dashboard_id: number;
  connected: DashboardConnectedBoard[];
  max_boards: number;
  onClose: () => void;
  /** Saves the ordered list of board ids, resolves once the dashboard has the new boards. */
  onSave: (board_ids: number[]) => Promise<void>;
};

const optionPath = (option: DashboardBoardOption): string =>
  [option.workspace.name, ...option.folder_path.map((folder) => folder.label)].join(" > ");

const toSelected = (connected: DashboardConnectedBoard[]): SelectedBoard[] =>
  connected.map((entry) =>
    entry.board
      ? {
          id: entry.id,
          label: entry.board.label,
          board_type: entry.board.board_type,
          path: [entry.board.workspace.name, ...entry.board.breadcrumb.map((crumb) => crumb.label)].join(" > "),
          is_locked: false,
        }
      : { id: entry.id, label: "Private board", board_type: "private", path: "You don't have access", is_locked: true }
  );

/**
 * monday.com's "Connect boards" dialog for a dashboard: every board the viewer can open on
 * the left (searchable, grouped by workspace), the boards the dashboard shows on the right in
 * the order they stack, reorderable by drag and removable. Nothing is saved until "Save".
 */
const ConnectBoardsModal: React.FC<ConnectBoardsModalProps> = ({ is_open, dashboard_id, connected, max_boards, onClose, onSave }) => {
  const title_id = useId();
  const [selected, setSelected] = useState<SelectedBoard[]>(() => toSelected(connected));
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<DashboardBoardOption[] | null>(null);
  const [load_error, setLoadError] = useState(false);
  const [is_saving, setIsSaving] = useState(false);
  const [save_error, setSaveError] = useState<string | null>(null);
  const [dragging_id, setDraggingId] = useState<number | null>(null);
  const [drop_target_id, setDropTargetId] = useState<number | null>(null);
  const [is_help_open, setIsHelpOpen] = useState(false);
  const help_id = useId();

  // Starts from what the dashboard shows each time the dialog opens.
  useEffect(() => {
    if (!is_open) return;
    setSelected(toSelected(connected));
    setQuery("");
    setSaveError(null);
    setIsHelpOpen(false);
  }, [is_open, connected]);

  useEffect(() => {
    if (!is_open) return;
    let cancelled = false;
    setLoadError(false);
    const timeout = window.setTimeout(() => {
      dashboardService
        .getBoardOptions(dashboard_id, query)
        .then((data) => {
          if (!cancelled) setOptions(data);
        })
        .catch(() => {
          if (!cancelled) setLoadError(true);
        });
    }, query ? SEARCH_DELAY_MS : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [is_open, dashboard_id, query]);

  useEffect(() => {
    if (!is_open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !is_saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [is_open, is_saving, onClose]);

  const selected_ids = useMemo(() => new Set(selected.map((board) => board.id)), [selected]);
  const is_full = selected.length >= max_boards;

  // Boards grouped by workspace, in the order the server sorted them (by name).
  const option_groups = useMemo(() => {
    const groups = new Map<number, { name: string; boards: DashboardBoardOption[] }>();
    (options ?? []).forEach((option) => {
      const group = groups.get(option.workspace.id) ?? { name: option.workspace.name, boards: [] };
      group.boards.push(option);
      groups.set(option.workspace.id, group);
    });
    return Array.from(groups.entries())
      .map(([id, group]) => ({ id, ...group }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [options]);

  const toggleOption = (option: DashboardBoardOption) => {
    setSaveError(null);
    if (selected_ids.has(option.id)) {
      setSelected((current) => current.filter((board) => board.id !== option.id));
      return;
    }
    if (is_full) return;
    setSelected((current) => [
      ...current,
      { id: option.id, label: option.label, board_type: option.board_type, path: optionPath(option), is_locked: false },
    ]);
  };

  const removeSelected = (id: number) => setSelected((current) => current.filter((board) => board.id !== id));

  const moveSelected = (from_id: number, to_id: number) => {
    if (from_id === to_id) return;
    setSelected((current) => {
      const from = current.findIndex((board) => board.id === from_id);
      const to = current.findIndex((board) => board.id === to_id);
      if (from < 0 || to < 0) return current;
      const next = current.slice();
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      await onSave(selected.map((board) => board.id));
      onClose();
    } catch (error) {
      setSaveError(getApiErrorMessage(error, "The boards could not be connected. Please try again."));
    } finally {
      setIsSaving(false);
    }
  };

  if (!is_open || typeof document === "undefined") return null;

  return createPortal(
    <div className="connect-boards-overlay board-chrome-theme">
      <div className="connect-boards-backdrop" onClick={is_saving ? undefined : onClose} aria-hidden="true" />
      <div className="connect-boards" role="dialog" aria-modal="true" aria-labelledby={title_id}>
        <div className="connect-boards__header">
          <div className="connect-boards__heading">
            <h2 id={title_id}>Connect boards</h2>
            <p>Your dashboard shows data from the boards you connect.</p>
          </div>
          <button type="button" className="connect-boards__close" onClick={onClose} disabled={is_saving} aria-label="Close">
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="connect-boards__columns">
          <div className="connect-boards__pane">
            <p className="connect-boards__pane-title">Select boards</p>
            <label className="connect-boards__search">
              <SearchIcon size={15} />
              <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search boards" aria-label="Search boards" />
              {query && (
                <button type="button" className="dashboard-search__clear" onClick={() => setQuery("")} aria-label="Clear search">
                  <CloseIcon size={12} />
                </button>
              )}
            </label>
            <div className="connect-boards__list shell-scrollbar" role="listbox" aria-multiselectable="true" aria-label="Boards">
              {!options && !load_error && <p className="connect-boards__empty">Loading boards...</p>}
              {load_error && <p className="connect-boards__empty">The boards could not be loaded.</p>}
              {options && option_groups.length === 0 && <p className="connect-boards__empty">No boards found</p>}
              {option_groups.map((group) => (
                <div key={group.id} role="group" aria-label={group.name}>
                  <p className="connect-boards__group-title">{group.name}</p>
                  {group.boards.map((option) => {
                    const is_checked = selected_ids.has(option.id);
                    const folder_path = option.folder_path.map((folder) => folder.label).join(" > ");
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="option"
                        aria-selected={is_checked}
                        disabled={!is_checked && is_full}
                        className="connect-boards__option"
                        onClick={() => toggleOption(option)}
                      >
                        <span className="connect-boards__check" data-checked={is_checked} aria-hidden="true">
                          {is_checked && <CheckIcon size={11} />}
                        </span>
                        <NavItemIcon source={{ type: "leaf", view_key: null, board_type: option.board_type }} size={16} />
                        <span className="connect-boards__option-text">
                          <span className="connect-boards__option-name">{option.label}</span>
                          {folder_path && <span className="connect-boards__option-path">{folder_path}</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="connect-boards__help">
              <button
                type="button"
                className="connect-boards__help-toggle"
                aria-expanded={is_help_open}
                aria-controls={help_id}
                onClick={() => setIsHelpOpen((current) => !current)}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <circle cx="8" cy="8" r="6.3" stroke="currentColor" strokeWidth="1.3" />
                  <path d="M6.3 6.2 A1.8 1.8 0 1 1 8.6 7.9 C8.1 8.1 8 8.4 8 8.9 V9.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                  <circle cx="8" cy="11.4" r="0.8" fill="currentColor" />
                </svg>
                Can&apos;t find a board?
              </button>
              {is_help_open && (
                <ul id={help_id} className="connect-boards__help-list">
                  {MISSING_BOARD_REASONS.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="connect-boards__pane">
            <p className="connect-boards__pane-title">
              Selected boards
              <small>
                {selected.length}/{max_boards}
              </small>
            </p>
            <div className="connect-boards__list shell-scrollbar" role="list" aria-label="Selected boards">
              {selected.length === 0 && <p className="connect-boards__empty">No boards selected</p>}
              {selected.map((board) => (
                <div
                  key={board.id}
                  role="listitem"
                  draggable={!is_saving}
                  className="connect-boards__selected"
                  data-dragging={dragging_id === board.id}
                  data-drop-target={drop_target_id === board.id && dragging_id !== board.id}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    setDraggingId(board.id);
                  }}
                  onDragOver={(event) => {
                    if (dragging_id === null) return;
                    event.preventDefault();
                    setDropTargetId(board.id);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragging_id !== null) moveSelected(dragging_id, board.id);
                    setDraggingId(null);
                    setDropTargetId(null);
                  }}
                  onDragEnd={() => {
                    setDraggingId(null);
                    setDropTargetId(null);
                  }}
                >
                  <span className="connect-boards__handle" aria-hidden="true">
                    <DragHandleIcon size={10} />
                  </span>
                  <NavItemIcon source={{ type: "leaf", view_key: null, board_type: board.board_type }} size={16} />
                  <span className="connect-boards__option-text">
                    <span className="connect-boards__option-name">{board.label}</span>
                    <span className="connect-boards__option-path">{board.path}</span>
                  </span>
                  <button
                    type="button"
                    className="connect-boards__remove"
                    onClick={() => removeSelected(board.id)}
                    disabled={is_saving}
                    aria-label={`Remove ${board.label}`}
                  >
                    <CloseIcon size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="connect-boards__footer">
          {save_error && (
            <p role="alert" className="connect-boards__error">
              {save_error}
            </p>
          )}
          <button type="button" className="connect-boards__text-button" onClick={onClose} disabled={is_saving}>
            Cancel
          </button>
          <button type="button" className="dashboard-primary-button" onClick={() => void handleSave()} disabled={is_saving}>
            {is_saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConnectBoardsModal;
