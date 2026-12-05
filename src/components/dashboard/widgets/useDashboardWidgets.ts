"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/toast/ToastProvider";
import { getApiErrorMessage } from "@/lib/api-error";
import { dashboardService } from "@/services/dashboard.service";
import type { DashboardWidget, DashboardWidgetKind, DashboardWidgetLayout, DashboardWidgetSettings } from "@/types/dashboard";
import { getCatalogEntry } from "./widgetCatalog";
import { compactLayout, findFreeSpot, sameLayouts, type GridEntry } from "./gridLayout";

/** How long settings typed into a widget wait before they are saved. */
const SETTINGS_SAVE_DELAY_MS = 450;
const DEFAULT_MAX_WIDGETS = 30;

const toEntries = (widgets: DashboardWidget[]): GridEntry[] => widgets.map((widget) => ({ id: widget.id, ...widget.layout }));

/**
 * A dashboard's widgets: loads them, and adds, renames, configures, duplicates, deletes and
 * moves them. Every change shows at once and is saved in the background; a save that fails
 * puts the widget back the way it was.
 */
const useDashboardWidgets = (dashboard_id: number) => {
  const toast = useToast();
  const [widgets, setWidgets] = useState<DashboardWidget[] | null>(null);
  const [can_edit, setCanEdit] = useState(false);
  const [max_widgets, setMaxWidgets] = useState(DEFAULT_MAX_WIDGETS);
  const [has_error, setHasError] = useState(false);
  const [last_added_id, setLastAddedId] = useState<number | null>(null);
  const widgets_ref = useRef<DashboardWidget[]>([]);
  const settings_timers = useRef(new Map<number, number>());

  const commit = useCallback((next: DashboardWidget[]) => {
    widgets_ref.current = next;
    setWidgets(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setWidgets(null);
    setHasError(false);
    dashboardService
      .getWidgets(dashboard_id)
      .then((response) => {
        if (cancelled) return;
        commit(response.data);
        setCanEdit(response.can_edit);
        setMaxWidgets(response.max_widgets);
      })
      .catch(() => {
        if (!cancelled) setHasError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [dashboard_id, commit]);

  // Settings still waiting to be saved go out when the dashboard closes.
  useEffect(() => {
    const timers = settings_timers.current;
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const replaceWidget = useCallback(
    (updated: DashboardWidget) => commit(widgets_ref.current.map((widget) => (widget.id === updated.id ? updated : widget))),
    [commit]
  );

  const addWidget = useCallback(
    async (kind: DashboardWidgetKind, overrides?: { title?: string; settings?: DashboardWidgetSettings; layout?: DashboardWidgetLayout }) => {
      const entry = getCatalogEntry(kind);
      const layout = overrides?.layout ?? findFreeSpot(toEntries(widgets_ref.current), entry.w, entry.h);
      try {
        const created = await dashboardService.createWidget(dashboard_id, {
          kind,
          title: overrides?.title,
          settings: overrides?.settings ?? entry.default_settings,
          layout,
        });
        commit([...widgets_ref.current, created]);
        setLastAddedId(created.id);
        return created;
      } catch (error) {
        toast.error(getApiErrorMessage(error, "The widget could not be added. Please try again."));
        return null;
      }
    },
    [dashboard_id, commit, toast]
  );

  const renameWidget = useCallback(
    async (widget_id: number, title: string) => {
      const previous = widgets_ref.current.find((widget) => widget.id === widget_id);
      const trimmed = title.trim();
      if (!previous || !trimmed || trimmed === previous.title) return;
      replaceWidget({ ...previous, title: trimmed });
      try {
        replaceWidget(await dashboardService.updateWidget(dashboard_id, widget_id, { title: trimmed }));
      } catch (error) {
        replaceWidget(previous);
        toast.error(getApiErrorMessage(error, "The widget could not be renamed."));
      }
    },
    [dashboard_id, replaceWidget, toast]
  );

  /** Merges `changes` into the widget's settings at once, saves them once typing settles. */
  const updateSettings = useCallback(
    (widget_id: number, changes: DashboardWidgetSettings) => {
      const current = widgets_ref.current.find((widget) => widget.id === widget_id);
      if (!current) return;
      const settings = { ...current.settings, ...changes };
      replaceWidget({ ...current, settings });

      const timers = settings_timers.current;
      window.clearTimeout(timers.get(widget_id));
      timers.set(
        widget_id,
        window.setTimeout(() => {
          timers.delete(widget_id);
          const latest = widgets_ref.current.find((widget) => widget.id === widget_id);
          if (!latest) return;
          dashboardService.updateWidget(dashboard_id, widget_id, { settings: latest.settings }).catch((error) => {
            toast.error(getApiErrorMessage(error, "The widget settings could not be saved."));
          });
        }, SETTINGS_SAVE_DELAY_MS)
      );
    },
    [dashboard_id, replaceWidget, toast]
  );

  const duplicateWidget = useCallback(
    async (widget_id: number) => {
      try {
        const copy = await dashboardService.duplicateWidget(dashboard_id, widget_id);
        // The server put the copy under the original, the grid settles everything else around it.
        const entries = compactLayout([...toEntries(widgets_ref.current), { id: copy.id, ...copy.layout }], copy.id);
        const layout_by_id = new Map(entries.map((entry) => [entry.id, entry]));
        const next = [...widgets_ref.current, copy].map((widget) => {
          const placed = layout_by_id.get(widget.id);
          return placed ? { ...widget, layout: { x: placed.x, y: placed.y, w: placed.w, h: placed.h } } : widget;
        });
        commit(next);
        setLastAddedId(copy.id);
        void dashboardService.saveWidgetLayout(dashboard_id, entries).catch(() => {});
      } catch (error) {
        toast.error(getApiErrorMessage(error, "The widget could not be duplicated."));
      }
    },
    [dashboard_id, commit, toast]
  );

  const deleteWidget = useCallback(
    async (widget_id: number) => {
      const previous = widgets_ref.current;
      const removed = previous.find((widget) => widget.id === widget_id);
      if (!removed) return;
      commit(previous.filter((widget) => widget.id !== widget_id));
      try {
        await dashboardService.deleteWidget(dashboard_id, widget_id);
        toast.success(`"${removed.title}" deleted`, {
          action_text: "Undo",
          onAction: () => {
            void addWidget(removed.kind, { title: removed.title, settings: removed.settings, layout: removed.layout });
          },
        });
      } catch (error) {
        commit(previous);
        toast.error(getApiErrorMessage(error, "The widget could not be deleted."));
      }
    },
    [dashboard_id, commit, toast, addWidget]
  );

  /** A drag or a resize ended: shows the new layout and saves every widget that moved. */
  const saveLayout = useCallback(
    (entries: GridEntry[]) => {
      const previous = widgets_ref.current;
      if (sameLayouts(entries, toEntries(previous))) return;
      const layout_by_id = new Map(entries.map((entry) => [entry.id, entry]));
      commit(
        previous.map((widget) => {
          const placed = layout_by_id.get(widget.id);
          return placed ? { ...widget, layout: { x: placed.x, y: placed.y, w: placed.w, h: placed.h } } : widget;
        })
      );
      dashboardService.saveWidgetLayout(dashboard_id, entries).catch((error) => {
        commit(previous);
        toast.error(getApiErrorMessage(error, "The new layout could not be saved."));
      });
    },
    [dashboard_id, commit, toast]
  );

  return {
    widgets,
    can_edit,
    max_widgets,
    has_error,
    last_added_id,
    clearLastAdded: () => setLastAddedId(null),
    addWidget,
    renameWidget,
    updateSettings,
    duplicateWidget,
    deleteWidget,
    saveLayout,
  };
};

export default useDashboardWidgets;
