import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import TiptapImage from "@tiptap/extension-image";
import { inlineUploadService } from "@/services/inline-upload.service";

/**
 * The composer's image node. Adds `upload_id`, set while the file is still
 * uploading: the node shows a local preview right away, at the spot it was
 * pasted, dropped or picked, and is left out of the Markdown until the upload
 * finishes and its `src` becomes the stored URL. Images therefore keep the
 * order and position they were placed in, however long each upload takes.
 */
export const InlineImage = TiptapImage.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      upload_id: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-upload-id"),
        renderHTML: (attributes: { upload_id?: string | null }) =>
          attributes.upload_id ? { "data-upload-id": attributes.upload_id, "data-uploading": "true" } : {},
      },
    };
  },
  renderMarkdown(node, helpers, context) {
    // A local `blob:` preview never reaches the saved body.
    if (node.attrs?.upload_id) return "";
    return this.parent?.(node, helpers, context) ?? "";
  },
});

/** Keeps only image files, in the order they were given. */
export const pickImageFiles = (files: FileList | File[] | null | undefined): File[] =>
  Array.from(files ?? []).filter((file) => file.type.startsWith("image/"));

const createUploadId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `upload-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Where the node of an upload sits now, edits made while it uploads included. */
const findUploadNode = (editor: Editor, upload_id: string): { pos: number; node: ProseMirrorNode } | null => {
  let found: { pos: number; node: ProseMirrorNode } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type.name === InlineImage.name && node.attrs.upload_id === upload_id) {
      found = { pos, node };
      return false;
    }
    return true;
  });
  return found;
};

/** Is any image of the draft still uploading. */
export const hasPendingImageUploads = (editor: Editor | null | undefined): boolean => {
  if (!editor || editor.isDestroyed) return false;
  let is_pending = false;
  editor.state.doc.descendants((node) => {
    if (is_pending) return false;
    if (node.type.name === InlineImage.name && node.attrs.upload_id) is_pending = true;
    return !is_pending;
  });
  return is_pending;
};

/**
 * Puts every image where it was placed (the caret, or `at_pos` for a drop),
 * in the order given, as local previews, then uploads each one and swaps the
 * preview's `src` for the stored URL. A failed upload removes its preview.
 */
export const insertImageUploads = (editor: Editor, files: File[], at_pos?: number): void => {
  if (files.length === 0 || editor.isDestroyed) return;
  const uploads = files.map((file) => ({ file, upload_id: createUploadId(), preview_url: URL.createObjectURL(file) }));
  const content = uploads.map(({ file, upload_id, preview_url }) => ({
    type: InlineImage.name,
    attrs: { src: preview_url, alt: file.name, upload_id },
  }));
  const chain = editor.chain().focus();
  if (typeof at_pos === "number") chain.insertContentAt(at_pos, content);
  else chain.insertContent(content);
  chain.run();

  uploads.forEach(({ file, upload_id, preview_url }) => {
    void inlineUploadService
      .uploadImage(file)
      .then((url) => {
        if (editor.isDestroyed) return;
        const found = findUploadNode(editor, upload_id);
        // Removed (or the draft was cleared) while it uploaded.
        if (!found) return;
        const { tr } = editor.state;
        tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, src: url, upload_id: null });
        // The swap is not an edit of the user's, so undo never brings the preview back.
        tr.setMeta("addToHistory", false);
        editor.view.dispatch(tr);
      })
      .catch(() => {
        if (editor.isDestroyed) return;
        const found = findUploadNode(editor, upload_id);
        if (!found) return;
        const { tr } = editor.state;
        tr.delete(found.pos, found.pos + found.node.nodeSize);
        tr.setMeta("addToHistory", false);
        editor.view.dispatch(tr);
      })
      .finally(() => {
        // Keeps the preview alive until the stored image has had time to paint.
        window.setTimeout(() => URL.revokeObjectURL(preview_url), 4000);
      });
  });
};
