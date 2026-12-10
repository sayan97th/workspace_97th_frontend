import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import ItemDrawerViewNav, { itemViewPanelId, itemViewTabId, type ItemDrawerViewNavProps } from "@/components/board/drawer/item-views/ItemDrawerViewNav";
import { ITEM_VIEW_DEFINITIONS } from "@/components/board/drawer/item-views/itemViewRegistry";
import type { ResolvedItemView } from "@/components/board/drawer/item-views/itemViewKeys";
import type { DrawerTabId } from "@/components/board/drawer/types";

// The item drawer's tab bar on its own: spacing of the active tab, folding into "All",
// keyboard moves, renaming and removing added views, and "+ Add view".

const { fitting } = vi.hoisted(() => ({ fitting: { count: Number.POSITIVE_INFINITY } }));
vi.mock("@/components/board/drawer/item-views/useFittingTabCount", () => ({ useFittingTabCount: () => fitting.count }));

const record = (id: number, label: string) => ({ id, kind: "item_card" as const, label, position: id, created_by: 1, created_at: null });

const updates: ResolvedItemView = { key: "updates", kind: "updates", label: "Updates" };
const activity_log: ResolvedItemView = { key: "activity_log", kind: "activity_log", label: "Activity Log" };
const files: ResolvedItemView = { key: "files", kind: "files", label: "Files", count: 3 };
const details: ResolvedItemView = { key: "item_view:4", kind: "item_card", label: "Details", record: record(4, "Details") };
const info_boxes: ResolvedItemView = { key: "info_boxes", kind: "info_boxes", label: "Info Boxes" };

const TabsHarness = (props: Partial<ItemDrawerViewNavProps>) => {
  const [active_key, setActiveKey] = React.useState<DrawerTabId>(props.active_key ?? "updates");
  return (
    <ItemDrawerViewNav
      tab_views={[updates, activity_log, files, details]}
      menu_views={[info_boxes]}
      onAddView={vi.fn()}
      onRenameView={vi.fn()}
      onRemoveView={vi.fn()}
      addable_kinds={[]}
      can_manage_views
      getTabMenuItems={(view) => (view.kind === "updates" ? [{ key: "export", label: "Export updates to Excel", icon: null, onClick: vi.fn() }] : [])}
      id_prefix="test"
      {...props}
      active_key={active_key}
      onSelect={(key) => {
        props.onSelect?.(key);
        setActiveKey(key);
      }}
    />
  );
};

const tabNames = () => within(screen.getByRole("tablist")).getAllByRole("tab").map((tab) => tab.getAttribute("title"));
const tabWrap = (name: string) => screen.getByRole("tab", { name: new RegExp(`^${name}`) }).parentElement as HTMLElement;

beforeEach(() => {
  fitting.count = Number.POSITIVE_INFINITY;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("ids", () => {
  it("builds DOM safe tab and panel ids", () => {
    expect(itemViewTabId("drawer", "item_view:4")).toBe("drawer-tab-item_view-4");
    expect(itemViewPanelId("drawer")).toBe("drawer-tabpanel");
  });
});

describe("active tab spacing", () => {
  it("keeps its padding when the active view has no ... menu", () => {
    render(<TabsHarness active_key="activity_log" />);
    expect(tabWrap("Activity Log")).toHaveAttribute("data-active");
    expect(tabWrap("Activity Log")).not.toHaveAttribute("data-has-menu");
    expect(screen.queryByRole("button", { name: "Activity Log options" })).not.toBeInTheDocument();
  });

  it("makes room for the ... menu only on the tab that shows it", () => {
    render(<TabsHarness />);
    expect(tabWrap("Updates")).toHaveAttribute("data-has-menu");
    expect(screen.getByRole("button", { name: "Updates options" })).toBeInTheDocument();
    for (const name of ["Activity Log", "Files", "Details"]) expect(tabWrap(name)).not.toHaveAttribute("data-has-menu");
  });

  it("moves the menu with the selection, so only one tab is ever narrowed", () => {
    render(<TabsHarness />);
    fireEvent.click(screen.getByRole("tab", { name: "Activity Log" }));
    fireEvent.click(screen.getByRole("tab", { name: /^Files/ }));
    expect(document.querySelectorAll("[data-has-menu]")).toHaveLength(0);

    fireEvent.click(screen.getByRole("tab", { name: "Details" }));
    expect(document.querySelectorAll("[data-has-menu]")).toHaveLength(1);
    expect(tabWrap("Details")).toHaveAttribute("data-has-menu");
  });

  it("an added view has no menu for someone who may not change the board", () => {
    render(<TabsHarness active_key="item_view:4" can_manage_views={false} />);
    expect(tabWrap("Details")).not.toHaveAttribute("data-has-menu");
  });
});

describe("tabs", () => {
  it("lists the tabs in order with the count after the label", () => {
    render(<TabsHarness />);
    expect(tabNames()).toEqual(["Updates", "Activity Log", "Files", "Details"]);
    expect(within(screen.getByRole("tab", { name: /^Files/ })).getByText("/ 3")).toHaveClass("item-view-nav__tab-count");
  });

  it("hides a zero count", () => {
    render(<TabsHarness tab_views={[updates, { ...files, count: 0 }]} />);
    expect(screen.getByRole("tab", { name: "Files" }).querySelector(".item-view-nav__tab-count")).toBeNull();
  });

  it("only the active tab is in the Tab order and it points at the panel", () => {
    render(<TabsHarness />);
    const tabs = within(screen.getByRole("tablist")).getAllByRole("tab");
    expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1, -1, -1]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[0]).toHaveAttribute("aria-controls", "test-tabpanel");
    expect(tabs[0]).toHaveAttribute("id", "test-tab-updates");
  });

  it("arrow keys, Home and End move the selection and wrap around", () => {
    const onSelect = vi.fn();
    render(<TabsHarness onSelect={onSelect} />);

    fireEvent.keyDown(screen.getByRole("tab", { name: "Updates" }), { key: "ArrowLeft" });
    expect(onSelect).toHaveBeenLastCalledWith("item_view:4");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Details" }));

    fireEvent.keyDown(screen.getByRole("tab", { name: "Details" }), { key: "ArrowRight" });
    expect(onSelect).toHaveBeenLastCalledWith("updates");

    fireEvent.keyDown(screen.getByRole("tab", { name: "Updates" }), { key: "End" });
    expect(onSelect).toHaveBeenLastCalledWith("item_view:4");

    fireEvent.keyDown(screen.getByRole("tab", { name: "Details" }), { key: "Home" });
    expect(onSelect).toHaveBeenLastCalledWith("updates");

    onSelect.mockClear();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Updates" }), { key: "a" });
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("tabs that do not fit", () => {
  it("fold into All, which counts them", () => {
    fitting.count = 2;
    render(<TabsHarness />);
    expect(tabNames()).toEqual(["Updates", "Activity Log"]);
    // Files, Details and the menu only Info Boxes.
    expect(screen.getByRole("button", { name: /^All/ }).textContent).toContain("3");
  });

  it("the active view always stays on the row, taking the last slot", () => {
    fitting.count = 2;
    render(<TabsHarness active_key="item_view:4" />);
    expect(tabNames()).toEqual(["Updates", "Details"]);
    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
  });

  it("at least one tab always shows", () => {
    fitting.count = 1;
    render(<TabsHarness active_key="files" />);
    expect(tabNames()).toEqual(["Files"]);
  });

  it("All shows no count when every view is on the row", () => {
    render(<TabsHarness menu_views={[]} />);
    expect(screen.getByRole("button", { name: /^All/ }).textContent).toBe("All");
  });
});

describe("All menu", () => {
  it("finds a view by name and opens it on the row", () => {
    render(<TabsHarness />);
    fireEvent.click(screen.getByRole("button", { name: /^All/ }));
    const menu = screen.getByRole("dialog", { name: "All views" });
    fireEvent.change(within(menu).getByRole("textbox", { name: "Search view" }), { target: { value: "INFO" } });
    fireEvent.click(within(menu).getByRole("button", { name: "Info Boxes" }));

    expect(screen.queryByRole("dialog", { name: "All views" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Info Boxes" })).toHaveAttribute("aria-selected", "true");
  });

  it("Enter opens the first match", () => {
    const onSelect = vi.fn();
    render(<TabsHarness onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /^All/ }));
    const search = screen.getByRole("textbox", { name: "Search view" });
    fireEvent.change(search, { target: { value: "act" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith("activity_log");
  });

  it("says when nothing matches", () => {
    render(<TabsHarness />);
    fireEvent.click(screen.getByRole("button", { name: /^All/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Search view" }), { target: { value: "zzz" } });
    expect(screen.getByText("No views match")).toBeInTheDocument();
  });
});

describe("renaming an added view", () => {
  it("double click opens the name field and Enter saves the new name", () => {
    const onRenameView = vi.fn();
    render(<TabsHarness onRenameView={onRenameView} />);
    fireEvent.doubleClick(screen.getByRole("tab", { name: "Details" }));
    const input = screen.getByRole("textbox", { name: "View name" });
    expect(input).toHaveAttribute("maxLength", "80");

    fireEvent.change(input, { target: { value: "Specs" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRenameView).toHaveBeenCalledWith(4, "Specs");
  });

  it("Escape cancels, and an unchanged or empty name saves nothing", () => {
    const onRenameView = vi.fn();
    render(<TabsHarness onRenameView={onRenameView} />);

    fireEvent.doubleClick(screen.getByRole("tab", { name: "Details" }));
    fireEvent.change(screen.getByRole("textbox", { name: "View name" }), { target: { value: "Specs" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "View name" }), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "View name" })).not.toBeInTheDocument();

    fireEvent.doubleClick(screen.getByRole("tab", { name: "Details" }));
    fireEvent.blur(screen.getByRole("textbox", { name: "View name" }));

    fireEvent.doubleClick(screen.getByRole("tab", { name: "Details" }));
    fireEvent.change(screen.getByRole("textbox", { name: "View name" }), { target: { value: "   " } });
    fireEvent.blur(screen.getByRole("textbox", { name: "View name" }));

    expect(onRenameView).not.toHaveBeenCalled();
  });

  it("a built in tab, or a viewer, can not rename", () => {
    const { unmount } = render(<TabsHarness />);
    fireEvent.doubleClick(screen.getByRole("tab", { name: "Activity Log" }));
    expect(screen.queryByRole("textbox", { name: "View name" })).not.toBeInTheDocument();
    unmount();

    render(<TabsHarness can_manage_views={false} />);
    fireEvent.doubleClick(screen.getByRole("tab", { name: "Details" }));
    expect(screen.queryByRole("textbox", { name: "View name" })).not.toBeInTheDocument();
  });
});

describe("the ... menu of an added view", () => {
  it("renames from the menu", () => {
    render(<TabsHarness active_key="item_view:4" />);
    fireEvent.click(screen.getByRole("button", { name: "Details options" }));
    fireEvent.click(screen.getByRole("button", { name: "Rename view" }));
    expect(screen.getByRole("textbox", { name: "View name" })).toHaveValue("Details");
  });

  it("asks before removing, then removes it", async () => {
    const onRemoveView = vi.fn();
    render(<TabsHarness active_key="item_view:4" onRemoveView={onRemoveView} />);
    fireEvent.click(screen.getByRole("button", { name: "Details options" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove view" }));

    const dialog = await screen.findByRole("alertdialog", { name: /Remove view/ });
    expect(onRemoveView).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove view" }));
    });
    expect(onRemoveView).toHaveBeenCalledWith(4);
  });
});

describe("Add view", () => {
  it("is hidden when the viewer may not change the board", () => {
    render(<TabsHarness addable_kinds={[]} />);
    expect(screen.queryByRole("button", { name: "Add item view" })).not.toBeInTheDocument();
  });

  it("lists the kinds and adds the picked one", () => {
    const onAddView = vi.fn();
    const addable = ITEM_VIEW_DEFINITIONS.filter((definition) => definition.kind === "item_card" || definition.kind === "file_gallery") as ItemDrawerViewNavProps["addable_kinds"];
    render(<TabsHarness addable_kinds={addable} onAddView={onAddView} />);

    const add_button = screen.getByRole("button", { name: "Add item view" });
    fireEvent.click(add_button);
    expect(add_button).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: addable[0].label }));
    expect(onAddView).toHaveBeenCalledWith(addable[0].kind);
  });
});
