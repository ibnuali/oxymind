import { createDoc, createTopic, type Doc } from "../../shared/doc";
import type { MapSummary, Tag } from "../../shared/workspace";
export const mobileTags: Tag[] = Array.from({ length: 10 }, (_, i) => ({
  id: `tag-${i}`,
  name: String(i).padStart(2, "0") + "t".repeat(58),
}));
export function mobileDoc(count = 50, sheets = 1, depth = 1): Doc {
  const doc = createDoc(
    "M".repeat(200),
    createTopic("Root", { id: "root-0" }),
    { id: "mobile-doc" },
  );
  doc.sheets = Array.from({ length: sheets }, (_, i) => ({
    id: `sheet-${i}`,
    title: `Sheet ${i} ${"s".repeat(160)}`,
    layout: "unbalanced" as const,
    root: createTopic("Root", { id: `root-${i}` }),
    relationships: [],
    summaries: [],
    boundaries: [],
  }));
  let parent = doc.sheets[0]!.root;
  for (let i = 1; i < depth; i++) {
    const node = createTopic("Deep", { id: `deep-${i}` });
    parent.children.push(node);
    parent = node;
  }
  for (let i = sheets + depth - 1; i < count; i++)
    doc.sheets[0]!.root.children.push(
      createTopic(
        i === sheets + depth - 1 ? "Long".repeat(100) : `Topic ${i}`,
        { id: `topic-${i}` },
      ),
    );
  return doc;
}
export function mobileMap(): MapSummary {
  return {
    id: "mobile-doc",
    title: "M".repeat(200),
    starred: false,
    version: 1,
    trashedAt: null,
    createdAt: 1,
    updatedAt: 1,
    lastOpenedAt: null,
    thumbnailUrl: null,
    folderId: null,
    tags: mobileTags,
  };
}
