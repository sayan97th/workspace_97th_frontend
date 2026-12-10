/**
 * A view added to a board's item drawer with "Add view", see
 * `App\Http\Controllers\Board\BoardItemViewController` on the backend.
 * Shared by every item of the board.
 */
export type BoardItemViewKind = "item_card" | "item_description" | "file_gallery" | "info_boxes" | "dependencies" | "automations";

export type BoardItemViewDto = {
  id: number;
  kind: BoardItemViewKind;
  label: string;
  position: number;
  created_by: number | null;
  created_at: string | null;
};
