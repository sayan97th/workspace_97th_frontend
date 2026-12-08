"use client";
import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Bell, Check, Info, TriangleAlert, Undo2, X, type LucideIcon } from "lucide-react";
import { CloseIcon } from "@/icons/workspace-icons";
import type { ToastItem, ToastVariant } from "./ToastProvider";
import { useSwipeToDismiss } from "./useSwipeToDismiss";
import "./toast.scss";

type ToastProps = {
  toast: ToastItem;
  is_page_hidden: boolean;
  onDismiss: (id: string) => void;
};

type MessageVariant = Exclude<ToastVariant, "notification">;

/** Badge icon and eyebrow label of each feedback variant. */
const VARIANT_META: Record<MessageVariant, { Icon: LucideIcon; label: string }> = {
  info: { Icon: Info, label: "Heads up" },
  success: { Icon: Check, label: "Done" },
  warning: { Icon: TriangleAlert, label: "Warning" },
  error: { Icon: X, label: "Error" },
};

/**
 * Closes the toast after `duration_ms`, unless it is paused. Pausing keeps the
 * time already spent, so hovering a toast never resets or skips its countdown,
 * and `restart_key` (a deduplicated toast raised again) starts it over.
 */
function useAutoDismiss(duration_ms: number, is_paused: boolean, restart_key: number, onExpire: () => void) {
  const expire_ref = useRef(onExpire);
  const remaining_ms_ref = useRef(duration_ms);

  useEffect(() => {
    expire_ref.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    remaining_ms_ref.current = duration_ms;
  }, [restart_key, duration_ms]);

  useEffect(() => {
    if (duration_ms <= 0 || is_paused) return;

    const started_at = Date.now();
    const timer = setTimeout(() => expire_ref.current(), remaining_ms_ref.current);
    return () => {
      clearTimeout(timer);
      remaining_ms_ref.current = Math.max(0, remaining_ms_ref.current - (Date.now() - started_at));
    };
  }, [is_paused, restart_key, duration_ms]);
}

/** "Undo" actions get the undo arrow, every other action is plain text. */
function isUndoAction(action_text: string): boolean {
  return /^undo\b/i.test(action_text.trim());
}

/**
 * The person's avatar, falling back to their initials when the image is
 * missing or fails to load (a blocked third-party request, an expired URL).
 */
const ToastAvatar: React.FC<{ name: string; initials: string; gradient: string; url?: string }> = ({
  name,
  initials,
  gradient,
  url,
}) => {
  const [has_failed, setHasFailed] = useState(false);

  return (
    <span className="app-toast__avatar">
      {url && !has_failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setHasFailed(true)}
          className="app-toast__avatar-image"
        />
      ) : (
        <span className="app-toast__avatar-image" style={{ background: gradient }} role="img" aria-label={name}>
          {initials}
        </span>
      )}
      <span className="app-toast__avatar-badge" aria-hidden="true">
        <Bell size={10} strokeWidth={2.6} />
      </span>
    </span>
  );
};

/**
 * A single toast card. A notification toast is Slack-style: actor avatar, an
 * actor + action sentence, the board it happened on and a "View" button that
 * navigates to where it was generated. The other variants are feedback
 * messages with a gradient badge, a title, an optional description and an
 * optional action. Every card closes with its button, the Escape key or a
 * sideways swipe on touch screens, and shows the time it has left along its
 * bottom edge.
 */
const Toast: React.FC<ToastProps> = ({ toast, is_page_hidden, onDismiss }) => {
  const [is_hovered, setIsHovered] = useState(false);
  const [is_focused, setIsFocused] = useState(false);
  const card_ref = useRef<HTMLDivElement>(null);

  const { id, revision, duration_ms = 0, is_leaving } = toast;
  const is_paused = is_hovered || is_focused || is_page_hidden || is_leaving;

  useAutoDismiss(duration_ms, is_paused, revision, () => onDismiss(id));
  const swipe_handlers = useSwipeToDismiss(card_ref, () => onDismiss(id));

  const handleAction = () => {
    toast.onAction?.();
    onDismiss(id);
  };

  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setIsFocused(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") onDismiss(id);
  };

  const class_name = [
    "app-toast",
    `app-toast--${toast.variant}`,
    is_paused ? "is-paused" : "",
    is_leaving ? "is-leaving" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={card_ref}
      role={toast.variant === "error" ? "alert" : undefined}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={class_name}
      {...swipe_handlers}
    >
      {toast.variant === "notification" ? (
        <>
          <ToastAvatar
            key={toast.avatar_url ?? "initials"}
            name={toast.actor_name}
            initials={toast.actor_initials}
            gradient={toast.avatar_gradient}
            url={toast.avatar_url}
          />

          <div className="app-toast__body">
            <div className="app-toast__eyebrow">
              <span className="app-toast__eyebrow-label">{toast.board_name ? "Update" : "Notification"}</span>
              <span className="app-toast__dot" aria-hidden="true" />
              <span className="app-toast__eyebrow-meta" title={toast.board_name}>
                {toast.board_name ?? "just now"}
              </span>
            </div>
            <div className="app-toast__sentence">
              <strong>{toast.actor_name}</strong>{" "}
              <span className="app-toast__sentence-action">{toast.action_label}</span> {toast.action_target}
            </div>

            {toast.link && (
              <div className="app-toast__actions">
                <button type="button" onClick={handleAction} className="app-toast__action app-toast__action--primary">
                  View
                  <ArrowUpRight size={14} strokeWidth={2.4} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        <MessageContent toast={toast} onAction={handleAction} />
      )}

      <button type="button" onClick={() => onDismiss(id)} className="app-toast__close" aria-label="Dismiss">
        <CloseIcon size={14} />
      </button>

      {duration_ms > 0 && !is_leaving && (
        <span
          key={revision}
          className="app-toast__progress"
          style={{ ["--toast-duration" as string]: `${duration_ms}ms` }}
          aria-hidden="true"
        />
      )}
    </div>
  );
};

type MessageToast = Extract<ToastItem, { variant: MessageVariant }>;

const MessageContent: React.FC<{ toast: MessageToast; onAction: () => void }> = ({ toast, onAction }) => {
  const { Icon, label } = VARIANT_META[toast.variant];
  const is_undo = !!toast.action_text && isUndoAction(toast.action_text);

  return (
    <>
      <span className="app-toast__badge" aria-hidden="true">
        <Icon size={17} strokeWidth={2.6} />
      </span>

      <div className="app-toast__body">
        <div className="app-toast__eyebrow">
          <span className="app-toast__eyebrow-label">{label}</span>
          <span className="app-toast__dot" aria-hidden="true" />
          <span className="app-toast__eyebrow-meta">just now</span>
        </div>
        <div className="app-toast__title">{toast.title}</div>
        {toast.description && <div className="app-toast__description">{toast.description}</div>}

        {toast.onAction && toast.action_text && (
          <div className="app-toast__actions">
            <button type="button" onClick={onAction} className="app-toast__action app-toast__action--primary">
              {is_undo && <Undo2 size={14} strokeWidth={2.4} aria-hidden="true" />}
              {toast.action_text}
            </button>
          </div>
        )}
      </div>
    </>
  );
};

export default Toast;
