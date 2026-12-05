"use client";
import React from "react";
import type { DashboardWidgetKind } from "@/types/dashboard";
import { WidgetThumbnail } from "../widgetCatalog";
import { useDashboardWidgetContext } from "../DashboardWidgetContext";

/** Loading shimmer shown while the boards' data arrives. */
export const WidgetLoading: React.FC = () => (
  <div className="widget-state widget-state--loading" aria-label="Loading widget">
    <span />
    <span />
    <span />
  </div>
);

type WidgetEmptyProps = {
  kind: DashboardWidgetKind;
  title: string;
  hint?: string;
  action?: { label: string; onClick: () => void } | null;
};

export const WidgetEmpty: React.FC<WidgetEmptyProps> = ({ kind, title, hint, action }) => (
  <div className="widget-state">
    <span className="widget-state__art">
      <WidgetThumbnail kind={kind} size={44} />
    </span>
    <strong>{title}</strong>
    {hint && <p>{hint}</p>}
    {action && (
      <button type="button" className="widget-state__action" onClick={action.onClick}>
        {action.label}
      </button>
    )}
  </div>
);

/**
 * What a data widget shows before it has something to draw: a shimmer while loading, an
 * error, or "Connect boards" when the dashboard has none. Returns null once data is ready.
 */
export const useDataWidgetGate = (kind: DashboardWidgetKind): React.ReactNode | null => {
  const { data, has_data_error, connected_count, can_edit, openConnectBoards, refreshData } = useDashboardWidgetContext();

  if (connected_count === 0) {
    return (
      <WidgetEmpty
        kind={kind}
        title="No connected boards"
        hint="This widget shows data from the boards you connect to the dashboard."
        action={can_edit ? { label: "Connect boards", onClick: openConnectBoards } : null}
      />
    );
  }
  if (has_data_error && !data) {
    return <WidgetEmpty kind={kind} title="Couldn't load the data" action={{ label: "Try again", onClick: refreshData }} />;
  }
  if (!data) return <WidgetLoading />;
  if (data.boards.length === 0) {
    return <WidgetEmpty kind={kind} title="No boards to show" hint="You don't have access to the connected boards." />;
  }
  return null;
};
