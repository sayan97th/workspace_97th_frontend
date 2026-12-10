import { readFileSync } from "node:fs";
import path from "node:path";
import { compile } from "sass";
import { describe, expect, it } from "vitest";

// jsdom applies no media queries, so the item drawer's spacing and responsive rules are
// checked on the compiled styles. They guard the fixes the client asked for: the active
// tab keeps its spacing, the header sits close to the tabs, and phones get their own tiers.

const drawer_dir = path.resolve(__dirname, "../../../src/components/board/drawer");
const views_css = compile(path.join(drawer_dir, "item-views/item-drawer-views.scss")).css.replace(/\s+/g, " ");
const drawer_css = readFileSync(path.join(drawer_dir, "board-drawer.css"), "utf8").replace(/\s+/g, " ");

/** The body of the first block that opens with `selector {`, inside `scope` when given. */
const ruleBody = (css: string, selector: string, scope?: string): string | null => {
  const source = scope ? mediaBody(css, scope) : css;
  if (source === null) return null;
  // The whole selector of a block: right after a brace or `*/`, never the tail of a selector list.
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|[{}]|\\*/)\\s*${escaped} \\{`).exec(source);
  if (!match) return null;
  const open = match.index + match[0].length - 1;
  return source.slice(open + 1, source.indexOf("}", open)).trim();
};

/** Every block of `@media <query>` joined, braces balanced. */
const mediaBody = (css: string, query: string): string | null => {
  const bodies: string[] = [];
  let from = 0;
  for (;;) {
    const start = css.indexOf(`@media ${query} {`, from);
    if (start === -1) break;
    let depth = 0;
    let index = css.indexOf("{", start);
    const body_start = index + 1;
    for (; index < css.length; index += 1) {
      if (css[index] === "{") depth += 1;
      if (css[index] === "}") depth -= 1;
      if (depth === 0) break;
    }
    bodies.push(css.slice(body_start, index));
    from = index;
  }
  return bodies.length ? bodies.join(" ") : null;
};

const PHONE = "(max-width: 640px)";
const TABLET = "(max-width: 1024px)";

describe("item drawer tab spacing", () => {
  it("only the tab that shows a ... menu gives up its right padding", () => {
    expect(ruleBody(views_css, "[data-has-menu] > .item-view-nav__tab")).toContain("padding-right: 4px");
    expect(views_css).not.toContain("[data-active] > .item-view-nav__tab");
  });

  it("every tab shares one padding and one height", () => {
    const tab_rule = ruleBody(views_css, ".item-view-nav__tab");
    expect(tab_rule).toContain("padding: 0 12px");
    expect(tab_rule).toContain("height: var(--iv-nav-height)");
    expect(tab_rule).toContain("white-space: nowrap");
  });
});

describe("item drawer header", () => {
  it("the compact header pulls the tabs up", () => {
    const compact = ruleBody(drawer_css, ".board-drawer__header[data-compact]");
    expect(compact).toContain("padding-top: 14px");
    expect(compact).toContain("padding-bottom: 6px");
  });

  it("no longer styles the removed color swatch", () => {
    expect(drawer_css).not.toContain("board-drawer__eyebrow-swatch");
  });
});

describe("tablets", () => {
  it("narrows the tabs but keeps the menu tab's spacing rule", () => {
    expect(ruleBody(views_css, ".item-view-nav__tab", TABLET)).toContain("padding: 0 10px");
    expect(ruleBody(views_css, "[data-has-menu] > .item-view-nav__tab", TABLET)).toContain("padding-right: 4px");
  });
});

describe("phones", () => {
  it("compacts the tab row", () => {
    expect(ruleBody(views_css, ".item-view-nav", PHONE)).toContain("padding: 0 8px 0 4px");
    expect(ruleBody(views_css, ".item-view-nav__tab", PHONE)).toContain("font-size: 13.5px");
  });

  it("gives the ..., All and + controls larger touch targets", () => {
    expect(ruleBody(views_css, ".item-view-nav__tab-menu", PHONE)).toContain("height: 28px");
    expect(ruleBody(views_css, ".item-view-nav__all, .item-view-nav__add", PHONE)).toContain("height: 32px");
    expect(ruleBody(views_css, ".item-view-nav__add", PHONE)).toContain("width: 32px");
  });

  it("hides the header divider, since the expand button is hidden too", () => {
    expect(ruleBody(views_css, ".item-drawer__header-divider", PHONE)).toContain("display: none");
    expect(ruleBody(drawer_css, ".board-drawer__icon-button.board-drawer__expand-button", PHONE)).toContain("display: none");
  });

  it("steps the item title down by length and clamps it to 3 lines", () => {
    expect(ruleBody(drawer_css, ".board-drawer__title.text-page-title", PHONE)).toContain("font-size: 20px");
    expect(ruleBody(drawer_css, '.board-drawer__title.text-page-title[data-length="medium"]', PHONE)).toContain("font-size: 17px");
    expect(ruleBody(drawer_css, '.board-drawer__title.text-page-title[data-length="long"]', PHONE)).toContain("font-size: 16px");
    expect(ruleBody(drawer_css, ".board-drawer__title[data-clamped]", PHONE)).toContain("-webkit-line-clamp: 3");
  });

  it("keeps the compact header tighter still", () => {
    expect(ruleBody(drawer_css, ".board-drawer__header[data-compact]", PHONE)).toContain("padding-bottom: 4px");
  });
});
