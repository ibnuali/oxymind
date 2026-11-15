import { describe, it, expect } from "vitest";
import { validateDoc, jsonByteLength } from "../../shared/validation";
import { richDoc, deepDoc } from "../fixtures/documents";
import { createDocFromTemplate, TEMPLATE_IDS } from "../../shared/templates";
import { createTopic } from "../../shared/doc";
describe("strict document validation", () => {
  it("accepts templates and all editor fields with per-sheet IDs", () => {
    for (const id of TEMPLATE_IDS)
      expect(validateDoc(createDocFromTemplate(id, "map")).ok).toBe(true);
    expect(validateDoc(richDoc()).ok).toBe(true);
  });
  it.each([
    "duplicate",
    "cross-sheet",
    "summary",
    "url",
    "schema",
    "image",
    "unknown",
    "nonfinite",
  ])("rejects %s", (kind) => {
    const d = richDoc(),
      s = d.sheets[0]!;
    if (kind === "duplicate") s.root.children[0]!.id = "root";
    if (kind === "cross-sheet") {
      d.sheets[1]!.root.id = "other";
      s.relationships[0]!.toTopicId = "other";
    }
    if (kind === "summary") s.summaries[0]!.childIds = ["root"];
    if (kind === "url") s.root.link = "javascript:alert(1)";
    if (kind === "schema") (d as any).schemaVersion = 2;
    if (kind === "image") s.root.image = { key: "image", width: -1, height: 2 };
    if (kind === "unknown") (s.root as any).extra = true;
    if (kind === "nonfinite") s.root.style!.fontSize = Infinity;
    expect(validateDoc(d).ok).toBe(false);
  });
  it("accepts exact depth/topic/sheet bounds and rejects one more", () => {
    expect(validateDoc(deepDoc(64)).ok).toBe(true);
    expect(validateDoc(deepDoc(65)).ok).toBe(false);
    const d = deepDoc(1);
    d.sheets[0]!.root.children = Array.from({ length: 4999 }, (_, i) =>
      createTopic("", { id: `c${i}` }),
    );
    expect(validateDoc(d).ok).toBe(true);
    d.sheets[0]!.root.children.push(createTopic(""));
    expect(validateDoc(d).ok).toBe(false);
    const e = deepDoc(1);
    e.sheets = Array.from({ length: 50 }, (_, i) => ({
      ...structuredClone(e.sheets[0]!),
      id: `s${i}`,
    }));
    expect(validateDoc(e).ok).toBe(true);
    e.sheets.push({ ...e.sheets[0]!, id: "extra" });
    expect(validateDoc(e).ok).toBe(false);
  });
  it("measures UTF8 and accepts exactly 900000 compact bytes", () => {
    expect(jsonByteLength({ text: "🙂" })).toBe(15);
    const d = deepDoc(1);
    d.sheets[0]!.root.note = "";
    d.sheets[0]!.root.note = "a".repeat(900000 - jsonByteLength(d));
    expect(validateDoc(d).ok).toBe(true);
    d.sheets[0]!.root.note += "a";
    expect(validateDoc(d).ok).toBe(false);
  });
  it("rejects cycles without recursion overflow", () => {
    const d = deepDoc(1);
    d.sheets[0]!.root.children.push(d.sheets[0]!.root);
    expect(validateDoc(d).ok).toBe(false);
  });
});

it.each(["sheet", "relationship", "summary", "boundary"])(
  "rejects duplicate %s IDs in their scope",
  (kind) => {
    const d = richDoc(),
      s = d.sheets[0]!;
    if (kind === "sheet") d.sheets[1]!.id = s.id;
    if (kind === "relationship")
      s.relationships.push({ ...s.relationships[0]! });
    if (kind === "summary") s.summaries.push({ ...s.summaries[0]! });
    if (kind === "boundary") s.boundaries.push({ ...s.boundaries[0]! });
    const r = validateDoc(d);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues.some((i) => i.code === "DUPLICATE_ID")).toBe(true);
  },
);
it("rejects duplicated summary children and unknown annotation fields", () => {
  const d = richDoc();
  d.sheets[0]!.summaries[0]!.childIds = ["a", "a"];
  expect(validateDoc(d).ok).toBe(false);
  const e = richDoc();
  (e.sheets[0]!.boundaries[0] as any).foreign = true;
  expect(validateDoc(e).ok).toBe(false);
});
