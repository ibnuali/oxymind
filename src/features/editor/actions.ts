import type { Draft } from "immer";
import {
  createTopic,
  newId,
  type Doc,
  type LayoutMode,
  type Marker,
  type Sheet,
  type Topic,
  type TopicStyle,
} from "@shared/doc";
import {
  cloneSubtree,
  findLocation,
  findParent,
  findPath,
  findTopic,
  insertChild,
  insertSibling,
  isDescendant,
  moveTopic,
  removeTopic,
  walk,
} from "@shared/tree";
import type { EditorStoreApi } from "./store";

const clipboards = new WeakMap<EditorStoreApi, Topic[]>();

export function activeSheet(doc: Doc, sheetId: string): Sheet | undefined {
  return doc.sheets.find((sheet) => sheet.id === sheetId) ?? doc.sheets[0];
}

function draftSheet(
  draft: Draft<Doc>,
  sheetId: string,
): Draft<Sheet> | undefined {
  return (
    draft.sheets.find((sheet) => sheet.id === sheetId) ?? draft.sheets[0]
  );
}

// Keep annotation references consistent in the same undo transaction as tree edits.
function reconcileAnnotations(sheet: Draft<Sheet>): void {
  const topics = new Map<string, Topic>();
  walk(sheet.root as Topic, (topic) => topics.set(topic.id, topic));
  sheet.relationships = sheet.relationships.filter(
    (relationship) =>
      topics.has(relationship.fromTopicId) && topics.has(relationship.toTopicId),
  );
  sheet.boundaries = sheet.boundaries.filter((boundary) =>
    topics.has(boundary.topicId),
  );
  sheet.summaries = sheet.summaries.filter((summary) => {
    const parent = topics.get(summary.parentTopicId);
    if (!parent) return false;
    const children = new Set(parent.children.map((child) => child.id));
    summary.childIds = [...new Set(summary.childIds)].filter((id) =>
      children.has(id),
    );
    return summary.childIds.length > 0;
  });
}

export function addChild(
  store: EditorStoreApi,
  parentId: string,
): string | undefined {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet || !findTopic(sheet.root, parentId)) return undefined;

  const child = createTopic("");

  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    const parent = findTopic(target.root as Topic, parentId);
    if (!parent) return;

    parent.collapsed = false;
    insertChild(parent, child);
  });

  store.getState().selectOnly(child.id);
  return child.id;
}

export function addSibling(
  store: EditorStoreApi,
  topicId: string,
): string | undefined {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet) return undefined;

  const location = findLocation(sheet.root, topicId);
  if (!location?.parent) return undefined;

  const sibling = createTopic("");

  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    const parent = findParent(target.root as Topic, topicId);
    if (!parent) return;

    insertSibling(target.root as Topic, topicId, sibling);
  });

  store.getState().selectOnly(sibling.id);
  return sibling.id;
}

export function setTopicText(
  store: EditorStoreApi,
  topicId: string,
  text: string,
): void {
  const state = store.getState();
  state.apply(
    (draft) => {
      const target = draftSheet(draft, state.activeSheetId);
      if (!target) return;

      const topic = findTopic(target.root as Topic, topicId);
      if (topic) topic.text = text;
    },
    { coalesce: `text:${topicId}` },
  );
}

export function commitEdit(
  store: EditorStoreApi,
  topicId: string,
  text: string,
): void {
  setTopicText(store, topicId, text);
  store.getState().endEdit();
}

export function deleteSelection(store: EditorStoreApi): void {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet) return;

  const selected = state.selectedIds;
  const keep = selected.filter((id) => {
    if (id === sheet.root.id) return false;
    const path = findPath(sheet.root, id);
    if (!path) return false;
    return path
      .slice(0, -1)
      .every((ancestor) => !selected.includes(ancestor.id));
  });

  if (keep.length === 0) {
    store.getState().select([]);
    return;
  }

  const nextSelection = findParent(sheet.root, keep[0]!)?.id;

  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    for (const id of keep) {
      removeTopic(target.root as Topic, id);
    }
    reconcileAnnotations(target);
  });

  store.getState().select(nextSelection ? [nextSelection] : []);
}

export function toggleCollapsed(store: EditorStoreApi, topicId: string): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    const topic = findTopic(target.root as Topic, topicId);
    if (topic && topic.children.length > 0) {
      topic.collapsed = !topic.collapsed;
    }
  });
}

export function moveTopicTo(
  store: EditorStoreApi,
  topicId: string,
  parentId: string,
  index?: number,
): boolean {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet) return false;

  const source = findTopic(sheet.root, topicId);
  const target = findTopic(sheet.root, parentId);
  if (!source || !target || topicId === sheet.root.id) return false;
  if (topicId === parentId || isDescendant(source, parentId)) return false;

  state.apply((draft) => {
    const sheetDraft = draftSheet(draft, state.activeSheetId);
    if (!sheetDraft) return;

    const parent = findTopic(sheetDraft.root as Topic, parentId);
    if (!parent) return;

    parent.collapsed = false;
    moveTopic(sheetDraft.root as Topic, topicId, parentId, index);
    reconcileAnnotations(sheetDraft);
  });

  store.getState().selectOnly(topicId);
  return true;
}

export function dropTopic(
  store: EditorStoreApi,
  topicId: string,
  targetId: string,
  zone: "before" | "inside" | "after",
): boolean {
  if (zone === "inside") {
    return moveTopicTo(store, topicId, targetId);
  }

  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet) return false;

  const targetLocation = findLocation(sheet.root, targetId);
  const sourceLocation = findLocation(sheet.root, topicId);
  if (!targetLocation?.parent || !sourceLocation) return false;

  let index =
    zone === "before" ? targetLocation.index : targetLocation.index + 1;

  if (
    sourceLocation.parent?.id === targetLocation.parent.id &&
    sourceLocation.index < index
  ) {
    index -= 1;
  }

  return moveTopicTo(store, topicId, targetLocation.parent.id, index);
}

export function outdent(store: EditorStoreApi, topicId: string): boolean {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet) return false;

  const path = findPath(sheet.root, topicId);
  if (!path || path.length < 3) return false;

  const parent = path[path.length - 2]!;
  const grandparent = path[path.length - 3]!;
  const parentIndex = grandparent.children.findIndex(
    (child) => child.id === parent.id,
  );

  return moveTopicTo(store, topicId, grandparent.id, parentIndex + 1);
}

export function indent(store: EditorStoreApi, topicId: string): boolean {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet) return false;

  const path = findPath(sheet.root, topicId);
  if (!path || path.length < 2) return false;

  const parent = path[path.length - 2]!;
  const index = parent.children.findIndex((child) => child.id === topicId);
  if (index <= 0) return false;

  const previous = parent.children[index - 1]!;
  return moveTopicTo(store, topicId, previous.id);
}

export function copySelection(store: EditorStoreApi): void {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet) return;

  const topics = state.selectedIds
    .filter((id) => {
      const path = findPath(sheet.root, id);
      if (!path) return false;
      return path
        .slice(0, -1)
        .every((ancestor) => !state.selectedIds.includes(ancestor.id));
    })
    .map((id) => findTopic(sheet.root, id))
    .filter((topic): topic is Topic => topic !== undefined)
    .map((topic) => structuredClone(topic));

  if (topics.length > 0) {
    clipboards.set(store, topics);
  }
}

export function cutSelection(store: EditorStoreApi): void {
  copySelection(store);
  deleteSelection(store);
}

export function pasteClipboard(store: EditorStoreApi, parentId?: string): string[] {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  const clipped = clipboards.get(store);
  if (!sheet || !clipped?.length) return [];

  const targetId = parentId ?? state.selectedIds[0] ?? sheet.root.id;
  const parent = findTopic(sheet.root, targetId);
  if (!parent) return [];

  const copies = clipped.map((topic) => cloneSubtree(topic, newId));
  const ids = copies.map((topic) => topic.id);

  state.apply((draft) => {
    const sheetDraft = draftSheet(draft, state.activeSheetId);
    if (!sheetDraft) return;

    const parentDraft = findTopic(sheetDraft.root as Topic, targetId);
    if (!parentDraft) return;

    parentDraft.collapsed = false;
    for (const copy of copies) {
      insertChild(parentDraft, copy);
    }
  });

  const lastId = ids[ids.length - 1];
  if (lastId) store.getState().selectOnly(lastId);

  return ids;
}

export function selectAllSiblings(store: EditorStoreApi): void {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet) return;

  const selectedId = state.selectedIds[0] ?? sheet.root.id;
  if (selectedId === sheet.root.id) {
    store.getState().select(sheet.root.children.map((child) => child.id));
    return;
  }

  const parent = findParent(sheet.root, selectedId);
  if (parent) {
    store.getState().select(parent.children.map((child) => child.id));
  }
}

export type NavigationDirection = "left" | "right" | "up" | "down";

export function navigate(
  store: EditorStoreApi,
  direction: NavigationDirection,
): void {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  const selectedId = state.selectedIds[0];
  if (!sheet || !selectedId) return;

  const path = findPath(sheet.root, selectedId);
  if (!path) return;

  const topic = path[path.length - 1]!;

  if (direction === "up" || direction === "down") {
    const parent = path[path.length - 2];
    if (!parent) return;

    const index = parent.children.findIndex((child) => child.id === topic.id);
    const next =
      parent.children[direction === "up" ? index - 1 : index + 1];
    if (next) store.getState().selectOnly(next.id);
    return;
  }

  const isLeftSide =
    sheet.layout === "balanced" &&
    path.length > 1 &&
    path[1]?.side === "left";
  const wantsChild = direction === (isLeftSide ? "left" : "right");

  if (wantsChild) {
    if (topic.collapsed && topic.children.length > 0) {
      toggleCollapsed(store, topic.id);
    }
    const first = topic.children[0];
    if (first) store.getState().selectOnly(first.id);
    return;
  }

  const parent = path[path.length - 2];
  if (parent) store.getState().selectOnly(parent.id);
}

export function setTopicNote(
  store: EditorStoreApi,
  topicId: string,
  note: string,
): void {
  const state = store.getState();
  state.apply(
    (draft) => {
      const target = draftSheet(draft, state.activeSheetId);
      if (!target) return;
      const topic = findTopic(target.root as Topic, topicId);
      if (topic) topic.note = note.trim() ? note : undefined;
    },
    { coalesce: `note:${topicId}` },
  );
}

export function setTopicLink(
  store: EditorStoreApi,
  topicId: string,
  link: string,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;
    const topic = findTopic(target.root as Topic, topicId);
    if (topic) topic.link = link.trim() ? link.trim() : undefined;
  });
}

export function setTopicSticker(
  store: EditorStoreApi,
  topicIds: string[],
  sticker: string | null,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    for (const id of topicIds) {
      const topic = findTopic(target.root as Topic, id);
      if (!topic) continue;

      if (sticker === null) {
        topic.sticker = undefined;
      } else if (topic.sticker === sticker) {
        topic.sticker = undefined;
      } else {
        topic.sticker = sticker;
      }
    }
  });
}

export function toggleMarker(
  store: EditorStoreApi,
  topicIds: string[],
  marker: Marker,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    for (const id of topicIds) {
      const topic = findTopic(target.root as Topic, id);
      if (!topic) continue;

      const markers = topic.markers ?? [];
      const exists = markers.some(
        (candidate) =>
          candidate.group === marker.group &&
          candidate.value === marker.value,
      );
      const next = markers.filter(
        (candidate) => candidate.group !== marker.group,
      );

      if (!exists) next.push(marker);
      topic.markers = next.length > 0 ? next : undefined;
    }
  });
}

export function updateTopicStyle(
  store: EditorStoreApi,
  topicIds: string[],
  patch: Partial<TopicStyle>,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    for (const id of topicIds) {
      const topic = findTopic(target.root as Topic, id);
      if (!topic) continue;

      const next: TopicStyle = { ...topic.style, ...patch };
      for (const key of Object.keys(next) as (keyof TopicStyle)[]) {
        if (next[key] === undefined) delete next[key];
      }
      topic.style = Object.keys(next).length > 0 ? next : undefined;
    }
  });
}

export function resetTopicStyle(
  store: EditorStoreApi,
  topicIds: string[],
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    for (const id of topicIds) {
      const topic = findTopic(target.root as Topic, id);
      if (topic) topic.style = undefined;
    }
  });
}

export function setTopicImage(
  store: EditorStoreApi,
  topicId: string,
  image: Topic["image"] | undefined,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    const topic = findTopic(target.root as Topic, topicId);
    if (topic) topic.image = image;
  });
}

export function setDocTheme(store: EditorStoreApi, themeId: string): void {
  store.getState().apply((draft) => {
    draft.themeId = themeId;
  });
}

export function setSheetLayout(
  store: EditorStoreApi,
  layout: LayoutMode,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (target) target.layout = layout;
  });
}

export function setAllCollapsed(
  store: EditorStoreApi,
  collapsed: boolean,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;

    walk(target.root as Topic, (topic) => {
      if (topic.children.length > 0) {
        topic.collapsed = collapsed || undefined;
      }
    });
  });
}

export function addSheet(store: EditorStoreApi): string {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  const sheetId = newId("sheet");
  const root = createTopic("Central Topic");
  const nowTitle = `Sheet ${state.doc.sheets.length + 1}`;

  state.apply((draft) => {
    draft.sheets.push({
      id: sheetId,
      title: nowTitle,
      layout: sheet?.layout ?? "unbalanced",
      root,
      relationships: [],
      summaries: [],
      boundaries: [],
    });
  });

  store.getState().setActiveSheet(sheetId);
  return sheetId;
}

export function addRelationship(
  store: EditorStoreApi,
  fromTopicId: string,
  toTopicId: string,
): string | undefined {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet || fromTopicId === toTopicId) return undefined;
  if (
    !findTopic(sheet.root, fromTopicId) ||
    !findTopic(sheet.root, toTopicId)
  ) {
    return undefined;
  }

  const existing = sheet.relationships.find(
    (relationship) =>
      relationship.fromTopicId === fromTopicId &&
      relationship.toTopicId === toTopicId,
  );
  if (existing) return existing.id;

  const id = newId("relationship");
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;
    target.relationships.push({
      id,
      fromTopicId,
      toTopicId,
    });
  });
  return id;
}

export function updateRelationshipLabel(
  store: EditorStoreApi,
  relationshipId: string,
  label: string,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    const relationship = target?.relationships.find(
      (candidate) => candidate.id === relationshipId,
    );
    if (relationship) {
      relationship.label = label.trim() ? label.trim() : undefined;
    }
  });
}

export function removeRelationship(
  store: EditorStoreApi,
  relationshipId: string,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;
    target.relationships = target.relationships.filter(
      (relationship) => relationship.id !== relationshipId,
    );
  });
}

export function addSummary(
  store: EditorStoreApi,
  parentTopicId: string,
  childIds: string[],
  text = "Summary",
): string | undefined {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet || !findTopic(sheet.root, parentTopicId)) return undefined;

  const validChildren = childIds.filter(
    (id) => findParent(sheet.root, id)?.id === parentTopicId,
  );
  if (validChildren.length === 0) return undefined;

  const existing = sheet.summaries.find(
    (summary) =>
      summary.parentTopicId === parentTopicId &&
      summary.childIds.length === validChildren.length &&
      summary.childIds.every((id) => validChildren.includes(id)),
  );
  if (existing) return existing.id;

  const id = newId("summary");
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;
    target.summaries.push({
      id,
      parentTopicId,
      childIds: validChildren,
      text,
    });
  });
  return id;
}

export function updateSummaryText(
  store: EditorStoreApi,
  summaryId: string,
  text: string,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    const summary = target?.summaries.find(
      (candidate) => candidate.id === summaryId,
    );
    if (summary) summary.text = text.trim() || "Summary";
  });
}

export function removeSummary(
  store: EditorStoreApi,
  summaryId: string,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;
    target.summaries = target.summaries.filter(
      (summary) => summary.id !== summaryId,
    );
  });
}

export function addBoundary(
  store: EditorStoreApi,
  topicId: string,
  label = "Boundary",
): string | undefined {
  const state = store.getState();
  const sheet = activeSheet(state.doc, state.activeSheetId);
  if (!sheet || !findTopic(sheet.root, topicId)) return undefined;

  const existing = sheet.boundaries.find(
    (boundary) => boundary.topicId === topicId,
  );
  if (existing) return existing.id;

  const id = newId("boundary");
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;
    target.boundaries.push({ id, topicId, label });
  });
  return id;
}

export function updateBoundaryLabel(
  store: EditorStoreApi,
  boundaryId: string,
  label: string,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    const boundary = target?.boundaries.find(
      (candidate) => candidate.id === boundaryId,
    );
    if (boundary) boundary.label = label.trim() ? label.trim() : undefined;
  });
}

export function removeBoundary(
  store: EditorStoreApi,
  boundaryId: string,
): void {
  const state = store.getState();
  state.apply((draft) => {
    const target = draftSheet(draft, state.activeSheetId);
    if (!target) return;
    target.boundaries = target.boundaries.filter(
      (boundary) => boundary.id !== boundaryId,
    );
  });
}
