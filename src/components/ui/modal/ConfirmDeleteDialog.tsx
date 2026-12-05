"use client";
import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircleIcon, CheckIcon, CloseIcon, DeleteIcon, LockIcon } from "@/icons/workspace-icons";
import { apiErrorMessage } from "@/services/profile-preferences.service";
import "./confirm-delete-dialog.scss";

/** One record shown in the preview list of the dialog. */
export type ConfirmDeleteTarget = {
  id: string | number;
  label: string;
  /** Small glyph shown in the tile on the left of the row. */
  icon?: React.ReactNode;
  /** Secondary line, for example "Folder · 4 items inside". */
  meta?: React.ReactNode;
};

export type ConfirmDeleteDialogProps = {
  is_open: boolean;
  title: string;
  description?: React.ReactNode;
  /** Records about to be deleted. Long lists collapse into "and N more". */
  targets?: ConfirmDeleteTarget[];
  /** Side effects the user should know about, shown as a short warning list. */
  consequences?: string[];
  /** Reassurance line in the footer area, for example how to restore from Trash. */
  recovery_note?: React.ReactNode;
  /** Marks a delete with no Trash: shows a "can't be undone" note instead of the recovery note. */
  is_permanent?: boolean;
  /** Text shown when `is_permanent` is set. */
  permanent_note?: React.ReactNode;
  /**
   * Typed safety check for high stakes deletes (a workspace, a user). The
   * confirm button stays disabled until the user types this exact text.
   */
  confirm_text?: string;
  confirm_label?: string;
  loading_label?: string;
  cancel_label?: string;
  /** How many targets are listed before the rest collapse into "and N more". */
  max_visible_targets?: number;
  /** Throwing keeps the dialog open and shows the error inline. */
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
};

const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

const RestoreIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2.8 8 A5.2 5.2 0 1 0 4.4 4.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M2.6 2.4 V4.9 H5.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 5.4 V8.2 L9.8 9.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Spinner: React.FC = () => (
  <svg className="confirm-delete__spinner" width={15} height={15} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

/**
 * Destructive confirmation dialog with personality: a pulsing trash badge,
 * a preview of what is about to go, a short warning list, an optional typed
 * safety check and a recovery (Trash) or permanent (no undo) note. Every
 * delete in the app uses it, so they all look and behave the same.
 * Portal rendered, scroll locked, focus trapped (Cancel first), Escape to
 * close, and it can't be dismissed while the request is in flight. On phones
 * it becomes a bottom sheet with full width, thumb sized buttons.
 */
const ConfirmDeleteDialog: React.FC<ConfirmDeleteDialogProps> = (props) => {
  if (!props.is_open || typeof document === "undefined") return null;
  // A fresh body per open resets the submitting state, the error and the entrance animation.
  return createPortal(<ConfirmDeleteDialogBody {...props} />, document.body);
};

const ConfirmDeleteDialogBody: React.FC<ConfirmDeleteDialogProps> = ({
  title,
  description,
  targets = [],
  consequences = [],
  recovery_note,
  is_permanent = false,
  permanent_note = "This can't be undone.",
  confirm_text,
  confirm_label = "Delete",
  loading_label = "Deleting...",
  cancel_label = "Cancel",
  max_visible_targets = 3,
  onConfirm,
  onClose,
}) => {
  const title_id = useId();
  const description_id = useId();
  const card_ref = useRef<HTMLDivElement>(null);
  const cancel_ref = useRef<HTMLButtonElement>(null);
  const type_input_ref = useRef<HTMLInputElement>(null);
  const type_input_id = useId();

  const [is_submitting, setIsSubmitting] = useState(false);
  const [is_shaking, setIsShaking] = useState(false);
  const [error_message, setErrorMessage] = useState<string | null>(null);
  const [typed_text, setTypedText] = useState("");

  const needs_typed_text = Boolean(confirm_text);
  const is_typed_match = !needs_typed_text || typed_text.trim() === confirm_text?.trim();

  // Latest values for the mount only keyboard listener.
  const live_ref = useRef({ onClose, is_submitting });
  useEffect(() => {
    live_ref.current = { onClose, is_submitting };
  }, [onClose, is_submitting]);

  const requestClose = () => {
    if (is_submitting) {
      setIsShaking(true);
      return;
    }
    onClose();
  };

  useEffect(() => {
    const previous_focus = document.activeElement as HTMLElement | null;
    const previous_overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // The typed check takes focus when present, otherwise Cancel (the safe default).
    (type_input_ref.current ?? cancel_ref.current)?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        if (live_ref.current.is_submitting) setIsShaking(true);
        else live_ref.current.onClose();
        return;
      }
      if (event.key !== "Tab" || !card_ref.current) return;

      const focusable_elements = Array.from(card_ref.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable_elements.length === 0) return;
      const first_element = focusable_elements[0];
      const last_element = focusable_elements[focusable_elements.length - 1];

      if (event.shiftKey && document.activeElement === first_element) {
        event.preventDefault();
        last_element.focus();
      } else if (!event.shiftKey && document.activeElement === last_element) {
        event.preventDefault();
        first_element.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.body.style.overflow = previous_overflow;
      previous_focus?.focus?.();
    };
  }, []);

  const handleConfirm = async () => {
    if (is_submitting) return;
    if (!is_typed_match) {
      setIsShaking(true);
      type_input_ref.current?.focus();
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await onConfirm();
      onClose();
    } catch (error) {
      setErrorMessage(apiErrorMessage(error, "Something went wrong. Please try again."));
      setIsShaking(true);
      setIsSubmitting(false);
    }
  };

  const visible_targets = targets.slice(0, max_visible_targets);
  const hidden_count = targets.length - visible_targets.length;

  return (
    <div className="confirm-delete" data-board-menu-flyout>
      <div className="confirm-delete__backdrop" aria-hidden="true" onClick={requestClose} />

      <div
        ref={card_ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={title_id}
        aria-describedby={description ? description_id : undefined}
        aria-busy={is_submitting}
        className={`confirm-delete__card ${is_shaking ? "confirm-delete__card--shake" : ""}`}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) setIsShaking(false);
        }}
      >
        <span className="confirm-delete__grabber" aria-hidden="true" />

        <button type="button" className="confirm-delete__close" onClick={requestClose} disabled={is_submitting} aria-label="Close">
          <CloseIcon size={14} />
        </button>

        <header className="confirm-delete__header">
          <div className="confirm-delete__badge" aria-hidden="true">
            <span className="confirm-delete__halo" />
            <span className="confirm-delete__halo" />
            <span className="confirm-delete__badge-core">
              <DeleteIcon size={26} />
            </span>
          </div>

          <h2 id={title_id} className="confirm-delete__title">
            {title}
          </h2>
          {description && (
            <p id={description_id} className="confirm-delete__description">
              {description}
            </p>
          )}
        </header>

        <div className="confirm-delete__body">
          {visible_targets.length > 0 && (
            <ul className="confirm-delete__targets" aria-label="Items to delete">
              {visible_targets.map((target, index) => (
                <li key={target.id} className="confirm-delete__target" style={{ animationDelay: `${120 + index * 50}ms` }}>
                  <span className="confirm-delete__target-icon" aria-hidden="true">
                    {target.icon ?? <DeleteIcon size={16} />}
                  </span>
                  <span className="confirm-delete__target-text">
                    <span className="confirm-delete__target-name" title={target.label}>
                      {target.label}
                    </span>
                    {target.meta && <span className="confirm-delete__target-meta">{target.meta}</span>}
                  </span>
                </li>
              ))}
              {hidden_count > 0 && <li className="confirm-delete__targets-more">and {hidden_count} more</li>}
            </ul>
          )}

          {consequences.length > 0 && (
            <ul className="confirm-delete__consequences">
              {consequences.map((consequence) => (
                <li key={consequence} className="confirm-delete__consequence">
                  <AlertCircleIcon size={13} />
                  <span>{consequence}</span>
                </li>
              ))}
            </ul>
          )}

          {needs_typed_text && (
            <div className={`confirm-delete__type ${is_typed_match ? "confirm-delete__type--match" : ""}`}>
              <label htmlFor={type_input_id} className="confirm-delete__type-label">
                Type <strong>{confirm_text}</strong> to confirm
              </label>
              <span className="confirm-delete__type-field">
                <input
                  ref={type_input_ref}
                  id={type_input_id}
                  type="text"
                  value={typed_text}
                  onChange={(event) => setTypedText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void handleConfirm();
                    }
                  }}
                  disabled={is_submitting}
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={confirm_text}
                  className="confirm-delete__type-input"
                />
                <span className="confirm-delete__type-check" aria-hidden="true">
                  <CheckIcon size={14} />
                </span>
              </span>
            </div>
          )}

          {error_message && (
            <p className="confirm-delete__error" role="alert">
              <AlertCircleIcon size={14} />
              <span>{error_message}</span>
            </p>
          )}

          {is_permanent ? (
            <p className="confirm-delete__permanent">
              <LockIcon size={13} />
              <span>{permanent_note}</span>
            </p>
          ) : (
            recovery_note && (
              <p className="confirm-delete__recovery">
                <RestoreIcon />
                <span>{recovery_note}</span>
              </p>
            )
          )}
        </div>

        <footer className="confirm-delete__footer">
          <button ref={cancel_ref} type="button" onClick={requestClose} disabled={is_submitting} className="confirm-delete__button confirm-delete__button--cancel">
            {cancel_label}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={is_submitting || !is_typed_match}
            aria-busy={is_submitting}
            className="confirm-delete__button confirm-delete__button--danger"
          >
            {is_submitting ? <Spinner /> : <DeleteIcon size={15} />}
            <span>{is_submitting ? loading_label : confirm_label}</span>
          </button>
        </footer>

        <p className="confirm-delete__hint" aria-hidden="true">
          Press <kbd>Esc</kbd> to cancel
        </p>
      </div>
    </div>
  );
};

export default ConfirmDeleteDialog;
