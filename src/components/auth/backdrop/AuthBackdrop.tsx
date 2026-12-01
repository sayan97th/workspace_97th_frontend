import React from "react";
import { AUTH_WORDMARK_PATH, AUTH_WORDMARK_VIEW_BOX } from "./auth-backdrop-wordmark";
import "./auth-backdrop.scss";

/**
 * Full screen brand stage behind every auth page: brand red with the "blueprint" wordmark
 * across the bottom, the same picture the sign in intro video ends on. A server component
 * with pure CSS layout, so it is in the first paint and never shifts.
 */
export default function AuthBackdrop() {
  return (
    <div className="auth-backdrop" aria-hidden="true">
      <svg
        className="auth-backdrop__wordmark"
        viewBox={AUTH_WORDMARK_VIEW_BOX}
        preserveAspectRatio="xMidYMid meet"
        focusable="false"
      >
        <path d={AUTH_WORDMARK_PATH} />
      </svg>
    </div>
  );
}
