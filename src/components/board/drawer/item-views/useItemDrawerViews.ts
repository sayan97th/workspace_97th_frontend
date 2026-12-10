"use client";
import { useCallback, useEffect, useState } from "react";
import { getApiErrorMessage } from "@/lib/api-error";
import { boardItemViewsService } from "@/services/board-item-views.service";
import { useToast } from "@/components/ui/toast/ToastProvider";
import type { BoardItemViewDto, BoardItemViewKind } from "@/types/board-item-views";

/** Views already read per board, so opening another item (or the drawer again) shows its tabs at once. */
const views_cache = new Map<number, BoardItemViewDto[]>();

const EMPTY_VIEWS: BoardItemViewDto[] = [];

export type ItemDrawerViewsApi = {
  views: BoardItemViewDto[];
  /** True once the board's views were read, so a missing added view means it was removed, not that it is still loading. */
  is_loaded: boolean;
  addView: (kind: BoardItemViewKind) => Promise<BoardItemViewDto | null>;
  renameView: (view_id: number, label: string) => Promise<void>;
  removeView: (view_id: number) => Promise<void>;
};

/**
 * The views a board added to its item drawer ("Add view"), shared by every item of the
 * board. Read once per board the first time its drawer opens, then kept in step with
 * the viewer's own changes. Changes show at once and roll back when the API refuses them.
 */
export function useItemDrawerViews(board_id: number | undefined, is_enabled: boolean): ItemDrawerViewsApi {
  const toast = useToast();
  const [views_by_board, setViewsByBoard] = useState<Record<number, BoardItemViewDto[]>>(() =>
    board_id !== undefined && views_cache.has(board_id) ? { [board_id]: views_cache.get(board_id)! } : {}
  );

  const setBoardViews = useCallback(
    (updater: (current: BoardItemViewDto[]) => BoardItemViewDto[]) => {
      if (board_id === undefined) return;
      setViewsByBoard((current) => {
        const next = updater(current[board_id] ?? views_cache.get(board_id) ?? EMPTY_VIEWS);
        views_cache.set(board_id, next);
        return { ...current, [board_id]: next };
      });
    },
    [board_id]
  );

  useEffect(() => {
    if (board_id === undefined || !is_enabled) return;
    let is_current = true;
    boardItemViewsService
      .list(board_id)
      .then((views) => {
        if (is_current) setBoardViews(() => views);
      })
      // The built in views still work, the added ones show up on the next opening.
      .catch(() => {});
    return () => {
      is_current = false;
    };
  }, [board_id, is_enabled, setBoardViews]);

  const addView = useCallback(
    async (kind: BoardItemViewKind) => {
      if (board_id === undefined) return null;
      try {
        const created = await boardItemViewsService.create(board_id, kind);
        setBoardViews((current) => [...current, created]);
        return created;
      } catch (error) {
        toast.error(getApiErrorMessage(error, "We couldn't add this view. Please try again."));
        return null;
      }
    },
    [board_id, setBoardViews, toast]
  );

  const renameView = useCallback(
    async (view_id: number, label: string) => {
      if (board_id === undefined) return;
      const trimmed = label.trim();
      const previous = views_cache.get(board_id) ?? EMPTY_VIEWS;
      if (!trimmed || previous.find((view) => view.id === view_id)?.label === trimmed) return;
      setBoardViews((current) => current.map((view) => (view.id === view_id ? { ...view, label: trimmed } : view)));
      try {
        await boardItemViewsService.rename(board_id, view_id, trimmed);
      } catch (error) {
        setBoardViews(() => previous);
        toast.error(getApiErrorMessage(error, "We couldn't rename this view. Please try again."));
      }
    },
    [board_id, setBoardViews, toast]
  );

  const removeView = useCallback(
    async (view_id: number) => {
      if (board_id === undefined) return;
      const previous = views_cache.get(board_id) ?? EMPTY_VIEWS;
      setBoardViews((current) => current.filter((view) => view.id !== view_id));
      try {
        await boardItemViewsService.remove(board_id, view_id);
      } catch (error) {
        setBoardViews(() => previous);
        toast.error(getApiErrorMessage(error, "We couldn't remove this view. Please try again."));
      }
    },
    [board_id, setBoardViews, toast]
  );

  const views = board_id !== undefined ? (views_by_board[board_id] ?? EMPTY_VIEWS) : EMPTY_VIEWS;
  // A board kept in the browser only has no added views to wait for.
  const is_loaded = board_id === undefined || views_by_board[board_id] !== undefined;
  return { views, is_loaded, addView, renameView, removeView };
}
