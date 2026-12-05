"use client";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import PersonAvatar from "@/components/board/PersonAvatar";
import { useToast } from "@/components/ui/toast/ToastProvider";
import { CloseIcon, CrownIcon, LockIcon } from "@/icons/workspace-icons";
import { getApiErrorMessage } from "@/lib/api-error";
import { boardOptionsService } from "@/services/board-options.service";
import { dashboardService } from "@/services/dashboard.service";
import type { DashboardMember, DashboardMembersResponse } from "@/types/dashboard";
import type { BoardEditPermission, WorkspaceMember } from "@/types/workspace";
import "./dashboard-share.scss";

/** Teammates the "Choose a teammate" list shows at once. */
const MAX_SUGGESTIONS = 8;

export type DashboardShareModalProps = {
  is_open: boolean;
  onClose: () => void;
  dashboard_id: number;
  /** Members of the dashboard's workspace, the people who can be added. */
  workspace_members: WorkspaceMember[];
  /** Called with every fresh list, e.g. for the header's "Invite / N". */
  onMembersChange?: (members: DashboardMember[]) => void;
};

const toPerson = (person: { id: number; full_name: string; profile_photo_url: string | null }, index: number) => ({
  id: String(person.id),
  name: person.full_name,
  initials: person.full_name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase(),
  avatar_seed: index,
  avatar_url: person.profile_photo_url ?? undefined,
});

const firstName = (full_name: string) => full_name.split(" ")[0] || full_name;

/** monday.com's board glyph, used in the "needs access" list. */
const BoardGlyph: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2" y="3" width="12" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.3" />
    <path d="M6 3 V13" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);

/**
 * Dashboard permissions, like monday.com's "Invite team members & guests": choose teammates to
 * add, crown the ones who own the dashboard (they edit it and manage this list), remove people,
 * and see who still needs access to a connected board to see its content here. Owners can give
 * that access in one click for the boards they manage. Every change saves at once.
 */
const DashboardShareModal: React.FC<DashboardShareModalProps> = ({ is_open, onClose, dashboard_id, workspace_members, onMembersChange }) => {
  const toast = useToast();
  const title_id = useId();
  const input_ref = useRef<HTMLInputElement>(null);
  const picker_ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<DashboardMembersResponse | null>(null);
  const [has_error, setHasError] = useState(false);
  const [query, setQuery] = useState("");
  const [is_picker_open, setIsPickerOpen] = useState(false);
  const [active_index, setActiveIndex] = useState(0);
  const [busy_ids, setBusyIds] = useState<number[]>([]);
  const [edit_permission, setEditPermission] = useState<BoardEditPermission>("everything");

  const applyState = (next: DashboardMembersResponse) => {
    setState(next);
    setEditPermission(next.edit_permission === "view_only" ? "view_only" : "everything");
    onMembersChange?.(next.data);
  };

  useEffect(() => {
    if (!is_open) return;
    let cancelled = false;
    setHasError(false);
    setQuery("");
    dashboardService
      .getMembers(dashboard_id)
      .then((response) => {
        if (!cancelled) applyState(response);
      })
      .catch(() => {
        if (!cancelled) setHasError(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [is_open, dashboard_id]);

  useEffect(() => {
    if (!is_open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (is_picker_open) {
        setIsPickerOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [is_open, is_picker_open, onClose]);

  useEffect(() => {
    if (!is_picker_open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!picker_ref.current?.contains(event.target as Node)) setIsPickerOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [is_picker_open]);

  const members = useMemo(() => state?.data ?? [], [state]);
  const can_manage = state?.can_manage ?? false;
  const member_ids = useMemo(() => new Set(members.map((member) => member.id)), [members]);
  const lowered = query.trim().toLowerCase();
  const suggestions = useMemo(
    () =>
      workspace_members
        .filter((member) => !member_ids.has(member.id))
        .filter((member) => !lowered || member.full_name.toLowerCase().includes(lowered) || member.email.toLowerCase().includes(lowered))
        .slice(0, MAX_SUGGESTIONS),
    [workspace_members, member_ids, lowered]
  );

  const runFor = async (user_id: number, action: () => Promise<DashboardMembersResponse>, fallback: string, success?: string) => {
    setBusyIds((current) => [...current, user_id]);
    try {
      applyState(await action());
      if (success) toast.success(success);
    } catch (error) {
      toast.error(getApiErrorMessage(error, fallback));
    } finally {
      setBusyIds((current) => current.filter((id) => id !== user_id));
    }
  };

  const addMember = (member: WorkspaceMember) => {
    setQuery("");
    setActiveIndex(0);
    input_ref.current?.focus();
    void runFor(member.id, () => dashboardService.addMembers(dashboard_id, [member.id]), "This person could not be added. Please try again.");
  };

  const toggleOwner = (member: DashboardMember) =>
    void runFor(
      member.id,
      () => dashboardService.setMemberOwner(dashboard_id, member.id, !member.is_owner),
      "The owners could not be updated. Please try again."
    );

  const removeMember = (member: DashboardMember) =>
    void runFor(member.id, () => dashboardService.removeMember(dashboard_id, member.id), "This person could not be removed. Please try again.");

  const grantAccess = (member: DashboardMember) =>
    void runFor(
      member.id,
      () => dashboardService.grantBoardAccess(dashboard_id, member.id),
      "Access could not be given. Please try again.",
      `${firstName(member.full_name)} can now see these boards`
    );

  const changeEditPermission = async (next: BoardEditPermission) => {
    const previous = edit_permission;
    setEditPermission(next);
    try {
      await boardOptionsService.updateBoardPermission(dashboard_id, next);
    } catch (error) {
      setEditPermission(previous);
      toast.error(getApiErrorMessage(error, "Dashboard permissions could not be saved. Please try again."));
    }
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!is_picker_open && (event.key === "ArrowDown" || event.key === "Enter")) {
      setIsPickerOpen(true);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter" && suggestions[active_index]) {
      event.preventDefault();
      addMember(suggestions[active_index]);
    }
  };

  if (!is_open || typeof document === "undefined") return null;

  const renderMember = (member: DashboardMember, index: number) => {
    const is_busy = busy_ids.includes(member.id);
    const can_grant = member.missing_boards.some((board) => board.can_grant);
    const crown_label = member.is_built_in_owner ? "Creator" : member.is_owner ? "Owner" : "Make owner";

    return (
      <li key={member.id} className="dashboard-share__member" data-busy={is_busy}>
        <div className="dashboard-share__member-row">
          <PersonAvatar person={toPerson(member, index)} size={32} />
          <span className="dashboard-share__member-name">
            <span className="dashboard-share__name">{member.full_name}</span>
            {member.job_title && <span className="dashboard-share__job">{member.job_title}</span>}
          </span>
          {/* Native titles: a tooltip bubble would be cut by the list's scroll area. */}
          <button
            type="button"
            className="dashboard-share__crown"
            data-owner={member.is_owner}
            aria-pressed={member.is_owner}
            aria-label={crown_label}
            title={crown_label}
            disabled={!can_manage || member.is_built_in_owner || is_busy}
            onClick={() => toggleOwner(member)}
          >
            <CrownIcon size={13} />
          </button>
          <button
            type="button"
            className="dashboard-share__remove"
            aria-label={`Remove ${member.full_name}`}
            title={member.is_built_in_owner ? "The creator can't be removed" : "Remove"}
            disabled={!can_manage || member.is_built_in_owner || is_busy}
            onClick={() => removeMember(member)}
          >
            <CloseIcon size={14} />
          </button>
        </div>

        {member.missing_boards.length > 0 && (
          <div className="dashboard-share__access">
            <p className="dashboard-share__access-title">
              {firstName(member.full_name)} needs access to the following boards in order to view this dashboard content:
            </p>
            <ul className="dashboard-share__boards">
              {member.missing_boards.map((board) => (
                <li key={board.id}>
                  {board.label ? <BoardGlyph /> : <LockIcon size={14} />}
                  <span>{board.label ?? "Private board"}</span>
                </li>
              ))}
            </ul>
            {can_manage && can_grant && (
              <button type="button" className="dashboard-share__grant" disabled={is_busy} onClick={() => grantAccess(member)}>
                Give access
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  return createPortal(
    <div className="dashboard-share-overlay board-chrome-theme">
      <div className="dashboard-share-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="dashboard-share" role="dialog" aria-modal="true" aria-labelledby={title_id}>
        <button type="button" className="dashboard-share__close" onClick={onClose} aria-label="Close">
          <CloseIcon size={18} />
        </button>
        <h2 id={title_id} className="dashboard-share__title">
          Invite team members &amp; guests
        </h2>

        {can_manage && (
          <div ref={picker_ref} className="dashboard-share__picker">
            <input
              ref={input_ref}
              className="dashboard-share__input"
              value={query}
              placeholder="Choose a teammate"
              aria-label="Choose a teammate"
              aria-expanded={is_picker_open}
              aria-autocomplete="list"
              role="combobox"
              onFocus={() => setIsPickerOpen(true)}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
                setIsPickerOpen(true);
              }}
              onKeyDown={handleInputKeyDown}
            />
            {is_picker_open && (
              <ul className="dashboard-share__suggestions" role="listbox">
                {suggestions.length === 0 ? (
                  <li className="dashboard-share__suggestion-empty">{lowered ? "No teammates match" : "Everyone is already here"}</li>
                ) : (
                  suggestions.map((member, index) => (
                    <li key={member.id} role="option" aria-selected={index === active_index}>
                      <button
                        type="button"
                        className="dashboard-share__suggestion"
                        data-active={index === active_index}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => addMember(member)}
                      >
                        <PersonAvatar person={toPerson(member, index)} size={28} />
                        <span className="dashboard-share__name">{member.full_name}</span>
                        <span className="dashboard-share__job">{member.job_title || member.email}</span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
        )}

        <div className="dashboard-share__body shell-scrollbar">
          {has_error ? (
            <p className="dashboard-share__note">We couldn&apos;t load the people on this dashboard.</p>
          ) : !state ? (
            <div className="dashboard-share__skeleton" aria-hidden="true">
              <span />
              <span />
            </div>
          ) : (
            <ul className="dashboard-share__members">{members.map(renderMember)}</ul>
          )}
        </div>

        {state && (
          <div className="dashboard-share__footer">
            <span className="dashboard-share__footer-label">Members can</span>
            <div className="dashboard-share__segmented" role="radiogroup" aria-label="What members can do">
              {(
                [
                  { id: "everything", label: "Edit" },
                  { id: "view_only", label: "View only" },
                ] as { id: BoardEditPermission; label: string }[]
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={edit_permission === option.id}
                  disabled={!can_manage}
                  onClick={() => edit_permission !== option.id && void changeEditPermission(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {!can_manage && <span className="dashboard-share__note">Only owners can change this</span>}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default DashboardShareModal;
