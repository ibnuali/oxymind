import type { LayoutMode, Sheet, Side, Topic } from "./doc";

export const H_GAP = 48;
export const V_GAP = 10;
export const ORG_V_GAP = 28;
export const TRUNK_OFFSET = 14;
export const PADDING = 80;

export const ROOT_MAX_WIDTH = 360;
export const LEVEL1_MAX_WIDTH = 280;
export const PLAIN_MAX_WIDTH = 340;

export interface Size {
  w: number;
  h: number;
}

export interface LayoutNode {
  id: string;
  topic: Topic;
  parentId: string | undefined;
  depth: number;
  side: Side;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutEdge {
  parentId: string;
  childId: string;
  side: Side;
  depth: number;
}

export interface LayoutResult {
  rootId: string;
  mode: LayoutMode;
  nodes: Map<string, LayoutNode>;
  order: LayoutNode[];
  edges: LayoutEdge[];
  bounds: { x: number; y: number; w: number; h: number };
}

const ROOT_CHAR_WIDTH = 11.4;
const LEVEL1_CHAR_WIDTH = 7.3;
const PLAIN_CHAR_WIDTH = 6.8;

const ROOT_LINE_HEIGHT = 28;
const LEVEL1_LINE_HEIGHT = 20;
const PLAIN_LINE_HEIGHT = 19;

const ROOT_PAD_X = 14;
const ROOT_PAD_Y = 10;
const LEVEL1_PAD_X = 14;
const LEVEL1_PAD_Y = 8;
const PLAIN_PAD_X = 4;
const PLAIN_PAD_Y = 2;

function visibleChildren(topic: Topic): Topic[] {
  return topic.collapsed ? [] : topic.children;
}

export function estimateTopicSize(topic: Topic, depth: number): Size {
  const maxWidth =
    depth === 0
      ? ROOT_MAX_WIDTH
      : depth === 1
        ? LEVEL1_MAX_WIDTH
        : PLAIN_MAX_WIDTH;
  const charWidth =
    depth === 0
      ? ROOT_CHAR_WIDTH
      : depth === 1
        ? LEVEL1_CHAR_WIDTH
        : PLAIN_CHAR_WIDTH;
  const padX =
    depth === 0 ? ROOT_PAD_X : depth === 1 ? LEVEL1_PAD_X : PLAIN_PAD_X;
  const padY =
    depth === 0 ? ROOT_PAD_Y : depth === 1 ? LEVEL1_PAD_Y : PLAIN_PAD_Y;
  const lineHeight =
    depth === 0
      ? ROOT_LINE_HEIGHT
      : depth === 1
        ? LEVEL1_LINE_HEIGHT
        : PLAIN_LINE_HEIGHT;

  const iconWidth = topic.icon ? 22 : 0;
  const markerWidth = (topic.markers?.length ?? 0) * 18;
  const textWidth = markerWidth + iconWidth + topic.text.length * charWidth;
  const width = Math.min(maxWidth, Math.max(24, textWidth + padX * 2));

  const available = Math.max(40, maxWidth - padX * 2 - iconWidth - markerWidth);
  const lines = Math.max(1, Math.ceil((topic.text.length * charWidth) / available));
  let height = lines * lineHeight + padY * 2;

  if (depth === 0 && topic.note) height += 24;
  if (topic.note && depth > 0) height += 0;

  const minimumWidth = depth === 0 ? 180 : depth === 1 ? 64 : 24;
  const minimumHeight = depth === 0 ? 64 : depth === 1 ? 34 : 24;

  return {
    w: Math.max(minimumWidth, width),
    h: Math.max(minimumHeight, height),
  };
}

interface Workspace {
  sizes: ReadonlyMap<string, Size>;
  nodes: Map<string, LayoutNode>;
  order: LayoutNode[];
}

function sizeOf(workspace: Workspace, topic: Topic, depth: number): Size {
  return workspace.sizes.get(topic.id) ?? estimateTopicSize(topic, depth);
}

function blockHeight(
  workspace: Workspace,
  topic: Topic,
  depth: number,
): number {
  const size = sizeOf(workspace, topic, depth);
  const children = visibleChildren(topic);
  if (children.length === 0) return size.h;

  let total = 0;
  for (const child of children) {
    total += blockHeight(workspace, child, depth + 1);
  }
  total += V_GAP * (children.length - 1);

  return Math.max(size.h, total);
}

function groupHeight(
  workspace: Workspace,
  children: Topic[],
  depth: number,
): number {
  if (children.length === 0) return 0;
  let total = 0;
  for (const child of children) {
    total += blockHeight(workspace, child, depth);
  }
  return total + V_GAP * (children.length - 1);
}

function addNode(
  workspace: Workspace,
  topic: Topic,
  parentId: string | undefined,
  depth: number,
  side: Side,
  x: number,
  y: number,
  size: Size,
): LayoutNode {
  const node: LayoutNode = {
    id: topic.id,
    topic,
    parentId,
    depth,
    side,
    x,
    y,
    w: size.w,
    h: size.h,
  };
  workspace.nodes.set(topic.id, node);
  workspace.order.push(node);
  return node;
}

function placeSubtree(
  workspace: Workspace,
  topic: Topic,
  depth: number,
  side: Side,
  x: number,
  top: number,
  parentId?: string,
): void {
  const size = sizeOf(workspace, topic, depth);
  const height = blockHeight(workspace, topic, depth);
  const y = top + (height - size.h) / 2;

  addNode(workspace, topic, parentId, depth, side, x, y, size);

  const children = visibleChildren(topic);
  if (children.length === 0) return;

  const heights = children.map((child) =>
    blockHeight(workspace, child, depth + 1),
  );
  const totalHeight =
    heights.reduce((sum, value) => sum + value, 0) + V_GAP * (children.length - 1);

  let cursor = top + (height - totalHeight) / 2;

  children.forEach((child, index) => {
    const childSize = sizeOf(workspace, child, depth + 1);
    const childX =
      side === "right" ? x + size.w + H_GAP : x - H_GAP - childSize.w;
    placeSubtree(workspace, child, depth + 1, side, childX, cursor, topic.id);
    cursor += (heights[index] ?? 0) + V_GAP;
  });
}

function blockWidth(
  workspace: Workspace,
  topic: Topic,
  depth: number,
): number {
  const size = sizeOf(workspace, topic, depth);
  const children = visibleChildren(topic);
  if (children.length === 0) return size.w;

  let total = 0;
  for (const child of children) {
    total += blockWidth(workspace, child, depth + 1);
  }
  total += H_GAP * (children.length - 1);

  return Math.max(size.w, total);
}

function placeOrg(
  workspace: Workspace,
  topic: Topic,
  depth: number,
  left: number,
  top: number,
  parentId?: string,
): void {
  const width = blockWidth(workspace, topic, depth);
  const size = sizeOf(workspace, topic, depth);
  const x = left + (width - size.w) / 2;

  addNode(workspace, topic, parentId, depth, "right", x, top, size);

  const children = visibleChildren(topic);
  if (children.length === 0) return;

  const widths = children.map((child) => blockWidth(workspace, child, depth + 1));
  const totalWidth =
    widths.reduce((sum, value) => sum + value, 0) + H_GAP * (children.length - 1);

  let cursor = left + (width - totalWidth) / 2;

  children.forEach((child, index) => {
    placeOrg(
      workspace,
      child,
      depth + 1,
      cursor,
      top + size.h + ORG_V_GAP,
      topic.id,
    );
    cursor += (widths[index] ?? 0) + H_GAP;
  });
}

function splitRootChildren(
  workspace: Workspace,
  root: Topic,
): { left: Topic[]; right: Topic[] } {
  const left: Topic[] = [];
  const right: Topic[] = [];

  for (const child of visibleChildren(root)) {
    if (child.side === "left") {
      left.push(child);
      continue;
    }
    if (child.side === "right") {
      right.push(child);
      continue;
    }

    const leftHeight = groupHeight(workspace, left, 1);
    const rightHeight = groupHeight(workspace, right, 1);
    if (leftHeight <= rightHeight) {
      left.push(child);
    } else {
      right.push(child);
    }
  }

  return { left, right };
}

function placeGroup(
  workspace: Workspace,
  parent: LayoutNode,
  children: Topic[],
  side: Side,
  top: number,
): void {
  let cursor = top;
  for (const child of children) {
    const size = sizeOf(workspace, child, 1);
    const x =
      side === "right"
        ? parent.x + parent.w + H_GAP
        : parent.x - H_GAP - size.w;
    placeSubtree(workspace, child, 1, side, x, cursor, parent.id);
    cursor += blockHeight(workspace, child, 1) + V_GAP;
  }
}

function normalize(
  workspace: Workspace,
): LayoutResult["bounds"] {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const node of workspace.order) {
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + node.w);
    maxY = Math.max(maxY, node.y + node.h);
  }

  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, w: PADDING * 2, h: PADDING * 2 };
  }

  const dx = PADDING - minX;
  const dy = PADDING - minY;

  for (const node of workspace.order) {
    node.x += dx;
    node.y += dy;
  }

  return {
    x: 0,
    y: 0,
    w: maxX - minX + PADDING * 2,
    h: maxY - minY + PADDING * 2,
  };
}

function buildEdges(workspace: Workspace): LayoutEdge[] {
  const edges: LayoutEdge[] = [];
  for (const node of workspace.order) {
    if (!node.parentId) continue;
    edges.push({
      parentId: node.parentId,
      childId: node.id,
      side: node.side,
      depth: node.depth,
    });
  }
  return edges;
}

export function computeLayout(
  sheet: Sheet,
  sizes: ReadonlyMap<string, Size>,
  mode: LayoutMode = sheet.layout,
): LayoutResult {
  const workspace: Workspace = {
    sizes,
    nodes: new Map(),
    order: [],
  };

  const root = sheet.root;
  const rootSize = sizeOf(workspace, root, 0);

  if (mode === "org") {
    placeOrg(workspace, root, 0, 0, 0);
  } else if (mode === "balanced") {
    const { left, right } = splitRootChildren(workspace, root);

    const leftHeight = groupHeight(workspace, left, 1);
    const rightHeight = groupHeight(workspace, right, 1);
    const block = Math.max(rootSize.h, leftHeight, rightHeight);

    const rootNode = addNode(
      workspace,
      root,
      undefined,
      0,
      "right",
      0,
      (block - rootSize.h) / 2,
      rootSize,
    );

    placeGroup(
      workspace,
      rootNode,
      left,
      "left",
      (block - leftHeight) / 2,
    );
    placeGroup(
      workspace,
      rootNode,
      right,
      "right",
      (block - rightHeight) / 2,
    );
  } else {
    placeSubtree(workspace, root, 0, "right", 0, 0);
  }

  const bounds = normalize(workspace);

  return {
    rootId: root.id,
    mode,
    nodes: workspace.nodes,
    order: workspace.order,
    edges: buildEdges(workspace),
    bounds,
  };
}
