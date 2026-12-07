import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { layoutInlineImages } from "@/components/board/drawer/markdown/layoutInlineImages";
import { renderRichTextMarkdown } from "@/components/board/drawer/markdown/renderRichTextMarkdown";

const pending_uploads = new Map<string, { resolve: (url: string) => void; reject: (error: Error) => void }>();

vi.mock("@/services/inline-upload.service", () => ({
  inlineUploadService: {
    uploadImage: (file: File) =>
      new Promise<string>((resolve, reject) => {
        pending_uploads.set(file.name, { resolve, reject });
      }),
  },
}));

const { InlineImage, hasPendingImageUploads, insertImageUploads } = await import("@/components/board/drawer/inlineImageUploads");

const renderBody = (markdown: string): HTMLElement => {
  const container = document.createElement("div");
  container.innerHTML = layoutInlineImages(renderRichTextMarkdown(markdown, "t"));
  return container;
};

const blockSummary = (container: HTMLElement): string[] =>
  Array.from(container.children).map((child) =>
    child.classList.contains("rich-text-image-gallery")
      ? `gallery(${Array.from(child.querySelectorAll("img")).map((image) => image.getAttribute("src")).join(",")})`
      : child.querySelector("img")
        ? `img(${child.querySelector("img")?.getAttribute("src")})`
        : `text(${child.textContent})`
  );

describe("layoutInlineImages", () => {
  test("keeps a lone image where it was placed", () => {
    expect(blockSummary(renderBody("Before\n\n![](https://x/a.png)\n\nAfter"))).toEqual(["text(Before)", "img(https://x/a.png)", "text(After)"]);
  });

  test("groups back to back images into a grid at their spot, in order", () => {
    const body = renderBody("Intro\n\n![](https://x/a.png)\n\n![](https://x/b.png)\n\nMiddle\n\n![](https://x/c.png)\n\nOutro");
    expect(blockSummary(body)).toEqual(["text(Intro)", "gallery(https://x/a.png,https://x/b.png)", "text(Middle)", "img(https://x/c.png)", "text(Outro)"]);
  });

  test("sets the column count from the run size", () => {
    const columnsFor = (count: number) =>
      renderBody(Array.from({ length: count }, (_, index) => `![](https://x/${index}.png)`).join("\n\n"))
        .querySelector(".rich-text-image-gallery")
        ?.getAttribute("data-columns");
    expect(columnsFor(2)).toBe("2");
    expect(columnsFor(3)).toBe("3");
    expect(columnsFor(4)).toBe("2");
    expect(columnsFor(7)).toBe("3");
  });

  test("leaves an image inside a sentence alone", () => {
    expect(blockSummary(renderBody("See ![](https://x/a.png) here\n\n![](https://x/b.png)"))).toEqual(["img(https://x/a.png)", "img(https://x/b.png)"]);
  });
});

describe("insertImageUploads", () => {
  let editor: Editor;

  beforeEach(() => {
    pending_uploads.clear();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (file: File) => `blob:${file.name}`, revokeObjectURL: () => {} }));
    editor = new Editor({ extensions: [StarterKit, InlineImage, Markdown], content: "Hello", contentType: "markdown" });
    editor.commands.focus("end");
  });

  afterEach(() => {
    editor.destroy();
  });

  const image = (name: string) => new File(["x"], name, { type: "image/png" });

  test("keeps the placed order however the uploads finish", async () => {
    insertImageUploads(editor, [image("first.png"), image("second.png")]);
    expect(hasPendingImageUploads(editor)).toBe(true);
    // Pending previews are never part of the saved body.
    expect(editor.getMarkdown()).not.toContain("blob:");

    pending_uploads.get("second.png")?.resolve("https://cdn/second.png");
    await Promise.resolve();
    await Promise.resolve();
    pending_uploads.get("first.png")?.resolve("https://cdn/first.png");
    await Promise.resolve();
    await Promise.resolve();

    expect(hasPendingImageUploads(editor)).toBe(false);
    const markdown = editor.getMarkdown();
    expect(markdown.indexOf("Hello")).toBeLessThan(markdown.indexOf("https://cdn/first.png"));
    expect(markdown.indexOf("https://cdn/first.png")).toBeLessThan(markdown.indexOf("https://cdn/second.png"));
  });

  test("drops the preview of a failed upload", async () => {
    insertImageUploads(editor, [image("broken.png")]);
    pending_uploads.get("broken.png")?.reject(new Error("413"));
    await Promise.resolve();
    await Promise.resolve();
    expect(hasPendingImageUploads(editor)).toBe(false);
    expect(editor.getJSON().content?.some((node) => node.type === "image")).toBe(false);
  });
});
