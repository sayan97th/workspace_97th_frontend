"use client";
import React, { useEffect, useState } from "react";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";
import type { WidgetBodyProps } from "./types";

const URL_PATTERN = /(https?:\/\/[^\s]+)/g;

/** Plain text with its links made clickable, nothing else is interpreted. */
const renderWithLinks = (content: string) =>
  content.split(URL_PATTERN).map((part, index) =>
    index % 2 === 1 ? (
      <a key={index} href={part} target="_blank" rel="noopener noreferrer">
        {part}
      </a>
    ) : (
      <React.Fragment key={index}>{part}</React.Fragment>
    )
  );

/**
 * Text widget: a note for everyone who opens the dashboard (goals, instructions, links).
 * Editors type right in the card while the dashboard is in Edit mode, it saves as they type.
 */
const TextWidget: React.FC<WidgetBodyProps> = ({ widget, onUpdateSettings }) => {
  const { can_edit, is_editing } = useDashboardWidgetContext();
  const content = widget.settings.content ?? "";
  const [draft, setDraft] = useState(content);

  useEffect(() => setDraft(content), [content]);

  const background = widget.settings.background ?? "#ffffff";
  const style = { "--text-widget-bg": background } as React.CSSProperties;

  if (can_edit && is_editing) {
    return (
      <div className="text-widget" style={style}>
        <textarea
          value={draft}
          placeholder="Write a note for your team..."
          aria-label="Text"
          maxLength={10000}
          onChange={(event) => {
            setDraft(event.target.value);
            onUpdateSettings({ content: event.target.value });
          }}
        />
      </div>
    );
  }

  return (
    <div className="text-widget" style={style}>
      {content.trim() ? <p>{renderWithLinks(content)}</p> : <p className="text-widget__placeholder">Nothing written yet</p>}
    </div>
  );
};

export default TextWidget;
