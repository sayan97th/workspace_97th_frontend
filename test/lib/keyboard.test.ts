import { afterEach, describe, expect, test } from "vitest";
import { hasTextSelection, isCoveredByModalLayer, isInsideFloatingLayer, isTypingTarget } from "@/lib/keyboard";

// The guards that keep page-wide shortcuts (the board table's Cmd/Ctrl+C, arrows, Enter) away from
// highlighted text, typing and the drawers and dialogs that cover the table.

const selectContentsOf = (element: Element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
};

const byId = (id: string): HTMLElement => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`No element #${id}`);
  return element;
};

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = "";
});

describe("hasTextSelection", () => {
  test("is false with nothing highlighted", () => {
    document.body.innerHTML = '<p id="update">Copy this update</p>';
    expect(hasTextSelection()).toBe(false);
  });

  test("is true with update text highlighted", () => {
    document.body.innerHTML = '<p id="update">Copy this update</p>';
    selectContentsOf(byId("update"));
    expect(hasTextSelection()).toBe(true);
  });

  test("ignores a selection made only of white space", () => {
    document.body.innerHTML = '<p id="blank">   </p>';
    selectContentsOf(byId("blank"));
    expect(hasTextSelection()).toBe(false);
  });

  test("is false again once the selection collapses", () => {
    document.body.innerHTML = '<p id="update">Copy this update</p>';
    selectContentsOf(byId("update"));
    window.getSelection()!.collapseToStart();
    expect(hasTextSelection()).toBe(false);
  });
});

describe("isTypingTarget", () => {
  test("inputs, text areas, selects and editors count as typing", () => {
    document.body.innerHTML = '<input id="i" /><textarea id="t"></textarea><select id="s"></select><div id="e" contenteditable="true"></div>';
    for (const id of ["i", "t", "s"]) expect(isTypingTarget(byId(id))).toBe(true);
    // jsdom has no `isContentEditable`, so it is set by hand here.
    Object.defineProperty(byId("e"), "isContentEditable", { value: true });
    expect(isTypingTarget(byId("e"))).toBe(true);
  });

  test("plain elements and non elements do not", () => {
    document.body.innerHTML = '<p id="p">Text</p>';
    expect(isTypingTarget(byId("p"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(window)).toBe(false);
  });
});

describe("isCoveredByModalLayer", () => {
  test("nothing covers the table without an open modal", () => {
    document.body.innerHTML = '<div id="cell"></div>';
    expect(isCoveredByModalLayer(byId("cell"))).toBe(false);
    expect(isCoveredByModalLayer(null)).toBe(false);
  });

  test("an open item drawer covers the table", () => {
    document.body.innerHTML = '<div id="cell"></div><div role="dialog" aria-modal="true"><h2>Item</h2></div>';
    expect(isCoveredByModalLayer(byId("cell"))).toBe(true);
  });

  test("with no anchor any open modal counts", () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
    expect(isCoveredByModalLayer(null)).toBe(true);
  });

  test("a closed drawer kept mounted under aria-hidden covers nothing", () => {
    document.body.innerHTML = '<div id="cell"></div><div aria-hidden="true"><aside role="dialog" aria-modal="true"></aside></div>';
    expect(isCoveredByModalLayer(byId("cell"))).toBe(false);
  });

  test("a board opened inside an overlay dialog is not covered by that dialog", () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true"><div id="cell"></div></div>';
    expect(isCoveredByModalLayer(byId("cell"))).toBe(false);
  });

  test("a drawer opened on top of a board overlay covers it", () => {
    document.body.innerHTML = `
      <div role="dialog" aria-modal="true"><div id="cell"></div></div>
      <div role="dialog" aria-modal="true"><p>Drawer</p></div>`;
    expect(isCoveredByModalLayer(byId("cell"))).toBe(true);
  });
});

describe("isInsideFloatingLayer", () => {
  test("a key press inside a dialog, menu or listbox counts", () => {
    document.body.innerHTML = `
      <div role="dialog"><button id="in_dialog"></button></div>
      <div role="menu"><button id="in_menu"></button></div>
      <ul role="listbox"><li id="in_list"></li></ul>`;
    for (const id of ["in_dialog", "in_menu", "in_list"]) expect(isInsideFloatingLayer(byId(id))).toBe(true);
  });

  test("a key press on the page does not", () => {
    document.body.innerHTML = '<button id="page"></button>';
    expect(isInsideFloatingLayer(byId("page"))).toBe(false);
    expect(isInsideFloatingLayer(null)).toBe(false);
  });

  test("a layer that holds the anchor (a board overlay) does not count", () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true"><div id="cell"></div><button id="row_button"></button></div>';
    expect(isInsideFloatingLayer(byId("row_button"), byId("cell"))).toBe(false);
  });

  test("the drawer title on top of the table counts", () => {
    document.body.innerHTML = '<div id="cell"></div><div role="dialog" aria-modal="true"><h2 id="title">Item</h2></div>';
    expect(isInsideFloatingLayer(byId("title"), byId("cell"))).toBe(true);
  });
});
