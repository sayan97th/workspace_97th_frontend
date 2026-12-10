import React from "react";

/**
 * The Files view's empty state art: a video tile, a photo and a document
 * dropping into a dashed upload frame, drawn in the brand label palette.
 * Decorative only, hidden from screen readers.
 */
const FilesEmptyIllustration: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} width="240" height="150" viewBox="0 0 240 150" fill="none" aria-hidden="true" focusable="false">
    <ellipse cx="122" cy="140" rx="92" ry="6" fill="var(--item-files-art-shadow)" />

    {/* Video tile */}
    <g className="item-files-art__float item-files-art__float--slow">
      <rect x="40" y="14" width="56" height="48" rx="8" fill="#f2b53a" />
      <path d="M62 29.5v17l14-8.5-14-8.5Z" fill="#ffffff" />
    </g>

    {/* Photo tile */}
    <g className="item-files-art__float">
      <rect x="22" y="70" width="70" height="56" rx="8" fill="#d6e6f5" />
      <circle cx="40" cy="86" r="7" fill="#ffffff" />
      <path d="M22 118l20-22 14 14 12-10 24 22v4a8 8 0 0 1-8 8H30a8 8 0 0 1-8-8v-8Z" fill="#60943f" />
    </g>

    {/* Upload frame */}
    <rect x="106" y="58" width="62" height="70" rx="9" stroke="var(--item-files-art-line)" strokeWidth="2" strokeDasharray="6 6" />

    {/* Document */}
    <g className="item-files-art__float item-files-art__float--late">
      <path d="M124 24h40l18 18v66a8 8 0 0 1-8 8h-50a8 8 0 0 1-8-8V32a8 8 0 0 1 8-8Z" fill="#2783c5" />
      <path d="M164 24v12a6 6 0 0 0 6 6h12L164 24Z" fill="#1d6aa3" />
      <rect x="128" y="56" width="40" height="5" rx="2.5" fill="#ffffff" fillOpacity="0.9" />
      <rect x="128" y="68" width="32" height="5" rx="2.5" fill="#ffffff" fillOpacity="0.7" />
      <rect x="128" y="80" width="36" height="5" rx="2.5" fill="#ffffff" fillOpacity="0.7" />
    </g>

    {/* Sparks */}
    <path d="M196 20l4-8M204 30l9-3M198 40l7 4" stroke="var(--item-files-art-line)" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

export default FilesEmptyIllustration;
