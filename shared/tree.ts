import type { Topic } from "./doc";

export interface TopicLocation {
  topic: Topic;
  parent: Topic | undefined;
  index: number;
}

export function walk(
  topic: Topic,
  visit: (topic: Topic, depth: number, parent?: Topic) => void,
  depth = 0,
  parent?: Topic,
): void {
  visit(topic, depth, parent);
  for (const child of topic.children) {
    walk(child, visit, depth + 1, topic);
  }
}

export function findTopic(root: Topic, id: string): Topic | undefined {
  let found: Topic | undefined;
  walk(root, (topic) => {
    if (!found && topic.id === id) {
      found = topic;
    }
  });
  return found;
}

export function findLocation(
  root: Topic,
  id: string,
  parent?: Topic,
  index = -1,
): TopicLocation | undefined {
  if (root.id === id) {
    return { topic: root, parent, index };
  }

  for (let i = 0; i < root.children.length; i += 1) {
    const child = root.children[i];
    if (!child) continue;
    const location = findLocation(child, id, root, i);
    if (location) return location;
  }

  return undefined;
}

export function findParent(root: Topic, id: string): Topic | undefined {
  return findLocation(root, id)?.parent;
}

export function findPath(root: Topic, id: string): Topic[] | undefined {
  if (root.id === id) return [root];

  for (const child of root.children) {
    const path = findPath(child, id);
    if (path) return [root, ...path];
  }

  return undefined;
}

export function collectIds(topic: Topic): string[] {
  const ids: string[] = [];
  walk(topic, (current) => ids.push(current.id));
  return ids;
}

export function insertChild(
  parent: Topic,
  child: Topic,
  index = parent.children.length,
): void {
  const clamped = Math.max(0, Math.min(index, parent.children.length));
  parent.children.splice(clamped, 0, child);
}

export function insertSibling(
  root: Topic,
  targetId: string,
  sibling: Topic,
): TopicLocation | undefined {
  const location = findLocation(root, targetId);
  if (!location?.parent) return undefined;

  location.parent.children.splice(location.index + 1, 0, sibling);
  return { topic: sibling, parent: location.parent, index: location.index + 1 };
}

export function removeTopic(root: Topic, id: string): Topic | undefined {
  const location = findLocation(root, id);
  if (!location?.parent) return undefined;

  const [removed] = location.parent.children.splice(location.index, 1);
  return removed;
}

export function isDescendant(ancestor: Topic, id: string): boolean {
  return ancestor.id !== id && findTopic(ancestor, id) !== undefined;
}

export function moveTopic(
  root: Topic,
  id: string,
  newParentId: string,
  index?: number,
): boolean {
  if (id === root.id || id === newParentId) return false;

  const source = findTopic(root, id);
  const target = findTopic(root, newParentId);
  if (!source || !target) return false;
  if (isDescendant(source, newParentId)) return false;

  const location = findLocation(root, id);
  if (!location?.parent) return false;

  location.parent.children.splice(location.index, 1);
  insertChild(target, source, index ?? target.children.length);
  return true;
}

export function cloneSubtree(
  topic: Topic,
  createId: (prefix: string) => string,
): Topic {
  return {
    ...topic,
    id: createId("topic"),
    style: topic.style ? { ...topic.style } : undefined,
    markers: topic.markers?.map((marker) => ({ ...marker })),
    image: topic.image ? { ...topic.image } : undefined,
    children: topic.children.map((child) => cloneSubtree(child, createId)),
  };
}
