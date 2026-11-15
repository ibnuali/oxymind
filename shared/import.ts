import { createDoc, createTopic, newId, type Doc, type Topic } from "./doc";
import { validateDoc, type DocumentIssue } from "./validation";
export type ImportWarning = { code: string; message: string; line?: number };
export type ImportPreview = {
  doc: Doc;
  warnings: ImportWarning[];
  topicCount: number;
  sheetCount: number;
};
export class ImportError extends Error {
  constructor(
    message: string,
    readonly issues: DocumentIssue[] = [],
  ) {
    super(message);
    this.name = "ImportError";
  }
}
export function stripImportedImages(input: Doc): {
  doc: Doc;
  removedCount: number;
} {
  const doc = structuredClone(input);
  let removedCount = 0;
  for (const s of doc.sheets) {
    const stack = [s.root];
    while (stack.length) {
      const t = stack.pop()!;
      if (t.image) {
        delete t.image;
        removedCount++;
      }
      stack.push(...t.children);
    }
  }
  return { doc, removedCount };
}
export function remapDocIds(
  input: Doc,
  mapId: string,
  makeId: (kind: string) => string,
): Doc {
  const doc = structuredClone(input);
  doc.id = mapId;
  for (const s of doc.sheets) {
    s.id = makeId("sheet");
    const ids = new Map<string, string>();
    const stack = [s.root];
    while (stack.length) {
      const t = stack.pop()!;
      const id = makeId("topic");
      ids.set(t.id, id);
      t.id = id;
      stack.push(...t.children);
    }
    const ref = (id: string) => {
      const next = ids.get(id);
      if (!next) throw new ImportError("Invalid annotation reference");
      return next;
    };
    s.relationships = s.relationships.map((r) => ({
      ...r,
      id: makeId("relationship"),
      fromTopicId: ref(r.fromTopicId),
      toTopicId: ref(r.toTopicId),
    }));
    s.summaries = s.summaries.map((a) => ({
      ...a,
      id: makeId("summary"),
      parentTopicId: ref(a.parentTopicId),
      childIds: a.childIds.map(ref),
    }));
    s.boundaries = s.boundaries.map((b) => ({
      ...b,
      id: makeId("boundary"),
      topicId: ref(b.topicId),
    }));
  }
  return doc;
}
export function parseImport(
  text: string,
  format: "json" | "markdown",
  filename: string,
): ImportPreview {
  const warnings: ImportWarning[] = [];
  let input: unknown;
  if (format === "json") {
    try {
      input = JSON.parse(text);
    } catch {
      throw new ImportError("File must contain valid JSON", [
        { code: "INVALID_JSON", path: [], message: "Invalid JSON syntax" },
      ]);
    }
  } else {
    const fallback =
      filename.replace(/\.[^.]+$/, "").slice(0, 200) || "Imported map";
    const root = createTopic(fallback);
    const doc = createDoc(fallback, root);
    input = doc;
    const headings: { level: number; topic: Topic }[] = [];
    let bullets: { indent: number; topic: Topic }[] = [];
    let firstHeading = false,
      content = 0,
      fence: string | null = null;
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    const badIndent = (line: number) => {
      throw new ImportError(
        `Line ${line}: use two spaces per indent, without tabs`,
        [
          {
            code: "INVALID_INDENT",
            path: ["line", line],
            message: "Use two spaces per indent, without tabs",
          },
        ],
      );
    };
    lines.forEach((line, index) => {
      const n = index + 1;
      if (!line.trim()) return;
      if (/^\s*(```|~~~)/.test(line)) {
        const marker = line.trim().slice(0, 3);
        if (!fence) fence = marker;
        else if (fence === marker) fence = null;
        warnings.push({
          code: "SKIPPED_SYNTAX",
          line: n,
          message: "Code fences and their contents are skipped",
        });
        return;
      }
      if (fence) return;
      if (line.includes("\t") || /^ */.exec(line)![0].length % 2 !== 0)
        badIndent(n);
      const heading = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
      if (heading) {
        const level = heading[1]!.length,
          value = heading[2]!;
        content++;
        if (!firstHeading) {
          firstHeading = true;
          root.text = value;
          doc.title = value;
          doc.sheets[0]!.title = value;
          headings.push({ level, topic: root });
        } else {
          while (
            headings.length > 1 &&
            headings[headings.length - 1]!.level >= level
          )
            headings.pop();
          const t = createTopic(value);
          (headings[headings.length - 1]?.topic ?? root).children.push(t);
          headings.push({ level, topic: t });
        }
        bullets = [];
        return;
      }
      const bullet = /^( *)([-*+])\s+(.+?)\s*$/.exec(line);
      if (bullet) {
        const indent = bullet[1]!.length / 2;
        content++;
        while (bullets.length && bullets[bullets.length - 1]!.indent >= indent)
          bullets.pop();
        const t = createTopic(bullet[3]!);
        (
          bullets[bullets.length - 1]?.topic ??
          headings[headings.length - 1]?.topic ??
          root
        ).children.push(t);
        bullets.push({ indent, topic: t });
        return;
      }
      warnings.push({
        code: "SKIPPED_SYNTAX",
        line: n,
        message:
          "Only headings and outline bullets are imported; this line was skipped",
      });
    });
    if (!content) throw new ImportError("No headings or outline bullets found");
  }
  const validated = validateDoc(input);
  if (!validated.ok)
    throw new ImportError("Document is invalid", validated.issues);
  const { doc, removedCount } = stripImportedImages(validated.doc);
  if (removedCount)
    warnings.push({
      code: "IMAGES_REMOVED",
      message: `${removedCount} image reference(s) removed. JSON contains keys, not image files.`,
    });
  let topicCount = 0;
  for (const s of doc.sheets) {
    const stack = [s.root];
    while (stack.length) {
      const t = stack.pop()!;
      topicCount++;
      stack.push(...t.children);
    }
  }
  return { doc, warnings, topicCount, sheetCount: doc.sheets.length };
}
