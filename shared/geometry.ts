import type { Sheet, Side } from "./doc";
import type { LayoutNode, LayoutResult } from "./layout";
import { TRUNK_OFFSET } from "./layout";
import { collectIds } from "./tree";

export interface Point {
  x: number;
  y: number;
}

export interface ConnectorBranch {
  childId: string;
  d: string;
  start: Point;
  end: Point;
}

export interface ConnectorGroup {
  key: string;
  parentId: string;
  side: Side;
  depth: number;
  stemD?: string;
  trunkD?: string;
  branches: ConnectorBranch[];
}

export interface SummaryGeometry {
  id: string;
  text: string;
  childIds: string[];
  bracketD: string;
  label: Point;
}

export interface RelationshipGeometry {
  id: string;
  label?: string;
  d: string;
  start: Point;
  end: Point;
  labelPosition: Point;
}

export interface BoundaryGeometry {
  id: string;
  label?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function centerY(node: LayoutNode): number {
  return node.y + node.h / 2;
}

function horizontalAnchor(node: LayoutNode, side: Side): Point {
  return {
    x: side === "right" ? node.x + node.w : node.x,
    y: centerY(node),
  };
}

function branchPath(start: Point, end: Point): string {
  const dx = end.x - start.x;
  const c1 = start.x + dx * 0.45;
  const c2 = end.x - dx * 0.45;
  return `M ${start.x} ${start.y} C ${c1} ${start.y}, ${c2} ${end.y}, ${end.x} ${end.y}`;
}

function verticalBranchPath(start: Point, end: Point): string {
  const dy = end.y - start.y;
  const c1 = start.y + dy * 0.5;
  const c2 = end.y - dy * 0.5;
  return `M ${start.x} ${start.y} C ${start.x} ${c1}, ${end.x} ${c2}, ${end.x} ${end.y}`;
}

interface GroupDraft {
  key: string;
  parent: LayoutNode;
  side: Side;
  children: LayoutNode[];
}

export function buildConnectorGroups(
  layout: LayoutResult,
): ConnectorGroup[] {
  const drafts = new Map<string, GroupDraft>();

  for (const edge of layout.edges) {
    const parent = layout.nodes.get(edge.parentId);
    const child = layout.nodes.get(edge.childId);
    if (!parent || !child) continue;

    const key = `${edge.parentId}:${edge.side}`;
    const existing = drafts.get(key);
    if (existing) {
      existing.children.push(child);
    } else {
      drafts.set(key, {
        key,
        parent,
        side: edge.side,
        children: [child],
      });
    }
  }

  const groups: ConnectorGroup[] = [];

  for (const draft of drafts.values()) {
    const { parent, side, children } = draft;
    const depth = children[0]?.depth ?? parent.depth + 1;

    if (layout.mode === "org") {
      const branches = children.map((child) => {
        const start = {
          x: parent.x + parent.w / 2,
          y: parent.y + parent.h,
        };
        const end = {
          x: child.x + child.w / 2,
          y: child.y,
        };
        return {
          childId: child.id,
          d: verticalBranchPath(start, end),
          start,
          end,
        };
      });

      groups.push({
        key: draft.key,
        parentId: parent.id,
        side,
        depth,
        branches,
      });
      continue;
    }

    if (children.length === 1) {
      const child = children[0];
      if (!child) continue;
      const start = horizontalAnchor(parent, side);
      const end = horizontalAnchor(
        child,
        side === "right" ? "left" : "right",
      );
      groups.push({
        key: draft.key,
        parentId: parent.id,
        side,
        depth,
        branches: [
          {
            childId: child.id,
            d: branchPath(start, end),
            start,
            end,
          },
        ],
      });
      continue;
    }

    const trunkX =
      side === "right"
        ? parent.x + parent.w + TRUNK_OFFSET
        : parent.x - TRUNK_OFFSET;
    const parentAnchor = horizontalAnchor(parent, side);
    const childCenters = children.map(centerY);
    const minY = Math.min(...childCenters);
    const maxY = Math.max(...childCenters);

    const stemD = `M ${parentAnchor.x} ${parentAnchor.y} L ${trunkX} ${parentAnchor.y}`;
    const trunkD = `M ${trunkX} ${minY} L ${trunkX} ${maxY}`;

    const branches = children.map((child) => {
      const start = { x: trunkX, y: centerY(child) };
      const end = horizontalAnchor(
        child,
        side === "right" ? "left" : "right",
      );
      return {
        childId: child.id,
        d: branchPath(start, end),
        start,
        end,
      };
    });

    groups.push({
      key: draft.key,
      parentId: parent.id,
      side,
      depth,
      stemD,
      trunkD,
      branches,
    });
  }

  return groups;
}

export function buildSummaryGeometry(
  sheet: Sheet,
  layout: LayoutResult,
): SummaryGeometry[] {
  const summaries: SummaryGeometry[] = [];

  for (const summary of sheet.summaries) {
    const nodes = summary.childIds
      .map((id) => layout.nodes.get(id))
      .filter((node): node is LayoutNode => node !== undefined);
    if (nodes.length === 0) continue;

    const top = Math.min(...nodes.map((node) => node.y));
    const bottom = Math.max(...nodes.map((node) => node.y + node.h));
    const right = Math.max(...nodes.map((node) => node.x + node.w));
    const x = right + 26;
    const middle = (top + bottom) / 2;

    const bracketD = [
      `M ${x + 14} ${top}`,
      `H ${x + 8}`,
      `Q ${x} ${top} ${x} ${top + 8}`,
      `V ${middle - 8}`,
      `Q ${x} ${middle} ${x + 8} ${middle}`,
      `Q ${x} ${middle} ${x} ${middle + 8}`,
      `V ${bottom - 8}`,
      `Q ${x} ${bottom} ${x + 8} ${bottom}`,
      `H ${x + 14}`,
    ].join(" ");

    summaries.push({
      id: summary.id,
      text: summary.text,
      childIds: summary.childIds,
      bracketD,
      label: { x: x + 18, y: middle },
    });
  }

  return summaries;
}

export function buildBoundaryGeometry(
  sheet: Sheet,
  layout: LayoutResult,
): BoundaryGeometry[] {
  const boundaries: BoundaryGeometry[] = [];

  for (const boundary of sheet.boundaries) {
    const anchor = layout.nodes.get(boundary.topicId);
    if (!anchor) continue;

    const subtreeIds = new Set(collectIds(anchor.topic));
    const nodes = layout.order.filter((node) => subtreeIds.has(node.id));
    if (nodes.length === 0) continue;

    const padding = 18;
    const minX = Math.min(...nodes.map((node) => node.x));
    const minY = Math.min(...nodes.map((node) => node.y));
    const maxX = Math.max(...nodes.map((node) => node.x + node.w));
    const maxY = Math.max(...nodes.map((node) => node.y + node.h));

    boundaries.push({
      id: boundary.id,
      label: boundary.label,
      x: minX - padding,
      y: minY - padding,
      w: maxX - minX + padding * 2,
      h: maxY - minY + padding * 2,
    });
  }

  return boundaries;
}

export function buildRelationshipGeometry(
  sheet: Sheet,
  layout: LayoutResult,
): RelationshipGeometry[] {
  const relationships: RelationshipGeometry[] = [];

  for (const relationship of sheet.relationships) {
    const from = layout.nodes.get(relationship.fromTopicId);
    const to = layout.nodes.get(relationship.toTopicId);
    if (!from || !to) continue;

    const overlapX =
      Math.min(from.x + from.w, to.x + to.w) > Math.max(from.x, to.x);

    if (overlapX) {
      const start = horizontalAnchor(from, "right");
      const end = horizontalAnchor(to, "right");
      const maxX = Math.max(start.x, end.x);
      const offset = Math.max(52, Math.abs(end.y - start.y) * 0.35 + 34);

      relationships.push({
        id: relationship.id,
        label: relationship.label,
        d: `M ${start.x} ${start.y} C ${maxX + offset} ${start.y}, ${maxX + offset} ${end.y}, ${end.x} ${end.y}`,
        start,
        end,
        labelPosition: {
          x: maxX + offset * 0.78,
          y: (start.y + end.y) / 2,
        },
      });
      continue;
    }

    const forward = from.x + from.w / 2 <= to.x + to.w / 2;
    const side: Side = forward ? "right" : "left";
    const start = horizontalAnchor(from, side);
    const end = horizontalAnchor(to, forward ? "left" : "right");
    const lift = 46 + Math.abs(end.x - start.x) * 0.1;
    const middleX = (start.x + end.x) / 2;

    relationships.push({
      id: relationship.id,
      label: relationship.label,
      d: `M ${start.x} ${start.y} C ${middleX} ${start.y - lift}, ${middleX} ${end.y - lift}, ${end.x} ${end.y}`,
      start,
      end,
      labelPosition: {
        x: middleX,
        y: (start.y + end.y) / 2 - lift * 0.72,
      },
    });
  }

  return relationships;
}
