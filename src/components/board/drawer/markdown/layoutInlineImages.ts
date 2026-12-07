/** The grid that holds back to back images of a posted body, styled in `rich-text-markdown.scss`. */
export const IMAGE_GALLERY_CLASS = "rich-text-image-gallery";

/** The most columns a gallery row takes. */
const MAX_GALLERY_COLUMNS = 3;

/** The images of a block made only of images (and line breaks or blank space), or null for any other block. */
const getImageOnlyBlockImages = (element: Element): HTMLImageElement[] | null => {
  if (element.tagName !== "P") return null;
  const images: HTMLImageElement[] = [];
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE && (child.textContent ?? "").trim() === "") continue;
    if (child.nodeType !== Node.ELEMENT_NODE) return null;
    const tag_name = (child as Element).tagName;
    if (tag_name === "BR") continue;
    if (tag_name !== "IMG") return null;
    images.push(child as HTMLImageElement);
  }
  return images.length > 0 ? images : null;
};

/**
 * Lays out the images of a rendered body where the writer placed them, the
 * way monday shows images added to an update. A lone image stays in the text
 * at full width. Two or more images in a row, with nothing written between
 * them, become one grid at that same spot, so text before and after keeps
 * its order. Runs only in the browser, where a `<template>` can parse the HTML.
 */
export const layoutInlineImages = (html: string): string => {
  if (typeof document === "undefined" || !html.includes("<img")) return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  const root = template.content;

  let run: { blocks: Element[]; images: HTMLImageElement[] } = { blocks: [], images: [] };
  const flushRun = () => {
    if (run.images.length >= 2) {
      const gallery = document.createElement("div");
      gallery.className = IMAGE_GALLERY_CLASS;
      gallery.dataset.columns = String(Math.min(run.images.length === 4 ? 2 : run.images.length, MAX_GALLERY_COLUMNS));
      run.images.forEach((image) => gallery.appendChild(image));
      run.blocks[0].replaceWith(gallery);
      run.blocks.slice(1).forEach((block) => block.remove());
    }
    run = { blocks: [], images: [] };
  };

  for (const node of Array.from(root.childNodes)) {
    // Blank text between blocks (the newlines the Markdown renderer leaves) doesn't break a run.
    if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() === "") continue;
    const images = node.nodeType === Node.ELEMENT_NODE ? getImageOnlyBlockImages(node as Element) : null;
    if (images) {
      run.blocks.push(node as Element);
      run.images.push(...images);
      continue;
    }
    flushRun();
  }
  flushRun();

  return template.innerHTML;
};
