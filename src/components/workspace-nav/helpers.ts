import type { Workspace, WorkspaceNavNode } from "@/types/workspace";
import type { BrowseWorkspace, WorkspaceMembership } from "@/data/workspace-browse-data";
import { buildWorkspaceManagePath } from "@/components/workspace-manage/tab-routing";

/** Base segment for id-routed boards. */
export const BOARD_ROUTE_BASE = "/boards";

/**
 * Build the id-route URL for a leaf, e.g. buildBoardPath(1698256655)
 *   -> "/boards/1698256655"
 */
export const buildBoardPath = (item_id: number): string => `${BOARD_ROUTE_BASE}/${item_id}`;

/**
 * The href a leaf navigates to: an explicit `href` (used by special static
 * pages like Workspace Home) takes precedence; the "Manage Workspace" leaf
 * goes to its dedicated, tab-addressable `/workspaces/{workspace_id}/...`
 * route; every other generic, database-backed board (including Client Hub)
 * resolves to the id-routed board path.
 */
export const getLeafHref = (node: WorkspaceNavNode): string => {
  if (node.href) return node.href;
  if (node.view_key === "workspace_manage") return buildWorkspaceManagePath(node.workspace_id);
  return buildBoardPath(node.id);
};

/**
 * The Manage Workspace URL for the workspace a navigation tree belongs to: the
 * "Manage Workspace" leaf's own href when the tree has one, otherwise built
 * from any node's workspace id. Null for an empty tree (still loading).
 */
export const findWorkspaceManagePath = (tree: WorkspaceNavNode[]): string | null => {
  const findManageNode = (nodes: WorkspaceNavNode[]): WorkspaceNavNode | null => {
    for (const node of nodes) {
      if (node.view_key === "workspace_manage") return node;
      if (node.type === "group") {
        const found = findManageNode(node.children);
        if (found) return found;
      }
    }
    return null;
  };
  const manage_node = findManageNode(tree);
  if (manage_node) return getLeafHref(manage_node);
  return tree[0] ? buildWorkspaceManagePath(tree[0].workspace_id) : null;
};

/** Where a node sits in the tree: its parent id, its sibling list, and its index within it. */
export type NavNodeLocation = {
  node: WorkspaceNavNode;
  siblings: WorkspaceNavNode[];
  index: number;
  parent_id: number | null;
};

/** Recursively find a node by id, along with its sibling list and position — used for reordering (drag-and-drop, "Move up"/"Move down"). */
export const locateNavNode = (tree: WorkspaceNavNode[], node_id: number): NavNodeLocation | null => {
  const search = (nodes: WorkspaceNavNode[], parent_id: number | null): NavNodeLocation | null => {
    const index = nodes.findIndex((node) => node.id === node_id);
    if (index !== -1) return { node: nodes[index], siblings: nodes, index, parent_id };

    for (const node of nodes) {
      if (node.type === "group") {
        const found = search(node.children, node.id);
        if (found) return found;
      }
    }
    return null;
  };
  return search(tree, null);
};

/** Collect the ids of every group (folder) node so they can start expanded. */
export const collectGroupIds = (nodes: WorkspaceNavNode[]): string[] => {
  const ids: string[] = [];
  const walk = (list: WorkspaceNavNode[]) => {
    for (const node of list) {
      if (node.type === "group") {
        ids.push(String(node.id));
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return ids;
};

/** Map an API workspace to the shape the switcher / browse modal already expect. */
export const mapWorkspaceToBrowse = (workspace: Workspace): BrowseWorkspace => ({
  id: workspace.slug,
  name: workspace.name,
  mono: workspace.mono,
  color: workspace.color,
  avatar_url: workspace.avatar_thumbnail_url ?? workspace.avatar_url,
  is_home: workspace.is_home,
  is_priority: workspace.is_priority,
  product: workspace.product,
  privacy: workspace.privacy,
  role: workspace.role ?? undefined,
  memberships: workspace.memberships as WorkspaceMembership[],
});

/** How many folders and non folder items live anywhere inside a folder, used by the delete dialog. */
export const countNavContents = (node: WorkspaceNavNode): { folders: number; items: number } => {
  const counts = { folders: 0, items: 0 };
  const walk = (list: WorkspaceNavNode[]) => {
    for (const child of list) {
      if (child.type === "group") {
        counts.folders += 1;
        walk(child.children);
      } else {
        counts.items += 1;
      }
    }
  };
  walk(node.children);
  return counts;
};
