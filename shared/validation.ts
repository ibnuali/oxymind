import { z } from "zod";
import type { Doc, Topic } from "./doc";
export const MAX_DOC_BYTES = 900_000,
  MAX_TOPICS = 5000,
  MAX_DEPTH = 64,
  MAX_SHEETS = 50;
export type DocumentIssue = {
  code: string;
  path: (string | number)[];
  message: string;
};
export function jsonByteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}
const id = z.string().min(1);
const url = z.string().refine((s) => {
  try {
    return ["http:", "https:"].includes(new URL(s).protocol);
  } catch {
    return false;
  }
}, "Use an HTTP(S) URL");
const style = z.strictObject({
  fill: z.string().optional(),
  border: z.string().optional(),
  text: z.string().optional(),
  shape: z.enum(["rounded", "plain", "underline", "capsule"]).optional(),
  borderStyle: z.enum(["solid", "dashed"]).optional(),
  bold: z.boolean().optional(),
  fontSize: z.number().optional(),
});
const topic: z.ZodType<Topic> = z.lazy(() =>
  z.strictObject({
    id,
    text: z.string(),
    note: z.string().optional(),
    link: url.optional(),
    icon: z
      .enum(["brand", "sparkles", "note", "image", "task", "marker", "share"])
      .optional(),
    sticker: z.string().optional(),
    markers: z
      .array(
        z.strictObject({
          group: z.enum([
            "tag",
            "priority",
            "task",
            "flag",
            "star",
            "people",
            "symbol",
          ]),
          value: z.string(),
        }),
      )
      .optional(),
    image: z
      .strictObject({
        key: id,
        width: z.number().positive(),
        height: z.number().positive(),
        displayWidth: z.number().positive().optional(),
      })
      .optional(),
    style: style.optional(),
    collapsed: z.boolean().optional(),
    side: z.enum(["left", "right"]).optional(),
    children: z.array(topic),
  }),
);
const schema = z.strictObject({
  schemaVersion: z.literal(1),
  id,
  title: z.string().max(200),
  themeId: z.string().min(1).max(50),
  sheets: z
    .array(
      z.strictObject({
        id,
        title: z.string().max(200),
        layout: z.enum(["unbalanced", "balanced", "org"]),
        root: topic,
        relationships: z.array(
          z.strictObject({
            id,
            fromTopicId: id,
            toTopicId: id,
            label: z.string().optional(),
          }),
        ),
        summaries: z.array(
          z.strictObject({
            id,
            parentTopicId: id,
            childIds: z.array(id).min(1),
            text: z.string(),
          }),
        ),
        boundaries: z.array(
          z.strictObject({ id, topicId: id, label: z.string().optional() }),
        ),
      }),
    )
    .min(1)
    .max(MAX_SHEETS),
});
export function validateDoc(
  input: unknown,
): { ok: true; doc: Doc } | { ok: false; issues: DocumentIssue[] } {
  const issues: DocumentIssue[] = [];
  const issue = (code: string, path: (string | number)[], message: string) =>
    issues.push({ code, path, message });
  // Avoid recursive schema parsing/stringification until runtime cycles and tree bounds are checked.
  const active = new Set<object>();
  const seen = new Set<object>();
  const stack: { v: unknown; exit?: boolean }[] = [{ v: input }];
  while (stack.length) {
    const { v, exit } = stack.pop()!;
    if (!v || typeof v !== "object") continue;
    if (exit) {
      active.delete(v);
      continue;
    }
    if (active.has(v))
      return {
        ok: false,
        issues: [
          { code: "CYCLE", path: [], message: "Document contains a cycle" },
        ],
      };
    if (seen.has(v)) continue;
    seen.add(v);
    active.add(v);
    stack.push({ v, exit: true });
    for (const x of Object.values(v)) stack.push({ v: x });
  }
  const raw = input as { sheets?: { root?: unknown }[] } | null;
  let count = 0;
  if (Array.isArray(raw?.sheets))
    for (let i = 0; i < raw.sheets.length; i++) {
      const nodes: { v: unknown; depth: number }[] = [
        { v: raw.sheets[i]?.root, depth: 1 },
      ];
      while (nodes.length) {
        const { v, depth } = nodes.pop()!;
        if (++count > MAX_TOPICS || depth > MAX_DEPTH)
          return {
            ok: false,
            issues: [
              {
                code: depth > MAX_DEPTH ? "MAX_DEPTH" : "MAX_TOPICS",
                path: ["sheets", i, "root"],
                message: `Documents support at most ${MAX_TOPICS} topics and ${MAX_DEPTH} levels`,
              },
            ],
          };
        if (
          v &&
          typeof v === "object" &&
          "children" in v &&
          Array.isArray(v.children)
        )
          for (const c of v.children) nodes.push({ v: c, depth: depth + 1 });
      }
    }
  const result = schema.safeParse(input);
  if (!result.success)
    return {
      ok: false,
      issues: result.error.issues.map((i) => ({
        code: i.code,
        path: i.path as (string | number)[],
        message: i.message,
      })),
    };
  const doc = result.data;
  if (jsonByteLength(doc) > MAX_DOC_BYTES)
    issue(
      "DOCUMENT_TOO_LARGE",
      [],
      `Document exceeds ${MAX_DOC_BYTES} UTF-8 bytes`,
    );
  const sheets = new Set<string>();
  doc.sheets.forEach((s, i) => {
    const path = ["sheets", i];
    if (sheets.has(s.id))
      issue("DUPLICATE_ID", [...path, "id"], "Sheet IDs must be unique");
    sheets.add(s.id);
    const nodes = new Map<string, Topic>();
    const pending = [s.root];
    while (pending.length) {
      const t = pending.pop()!;
      if (nodes.has(t.id))
        issue(
          "DUPLICATE_ID",
          [...path, "root"],
          "Topic IDs must be unique within a sheet",
        );
      nodes.set(t.id, t);
      pending.push(...t.children);
    }
    for (const kind of ["relationships", "summaries", "boundaries"] as const) {
      const ids = new Set<string>();
      s[kind].forEach((a, j) => {
        if (ids.has(a.id))
          issue(
            "DUPLICATE_ID",
            [...path, kind, j, "id"],
            "Annotation IDs must be unique",
          );
        ids.add(a.id);
      });
    }
    const ref = (value: string, p: (string | number)[]) => {
      if (!nodes.has(value))
        issue("INVALID_REFERENCE", p, "Topic must belong to this sheet");
    };
    s.relationships.forEach((r, j) => {
      ref(r.fromTopicId, [...path, "relationships", j, "fromTopicId"]);
      ref(r.toTopicId, [...path, "relationships", j, "toTopicId"]);
    });
    s.boundaries.forEach((b, j) =>
      ref(b.topicId, [...path, "boundaries", j, "topicId"]),
    );
    s.summaries.forEach((a, j) => {
      const p = [...path, "summaries", j];
      ref(a.parentTopicId, [...p, "parentTopicId"]);
      const children = new Set(
        nodes.get(a.parentTopicId)?.children.map((c) => c.id),
      );
      if (
        new Set(a.childIds).size !== a.childIds.length ||
        a.childIds.some((c) => !children.has(c))
      )
        issue(
          "INVALID_SUMMARY",
          [...p, "childIds"],
          "Summary topics must be distinct direct children of its parent",
        );
    });
  });
  return issues.length ? { ok: false, issues } : { ok: true, doc };
}
