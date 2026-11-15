import { it, expect } from "vitest";
import {
  parseImport,
  remapDocIds,
  stripImportedImages,
  ImportError,
} from "../../shared/import";
import { richDoc } from "../fixtures/documents";
import { validateDoc } from "../../shared/validation";
it("strips images, preserves non-image content and remaps all per-sheet references without mutation", () => {
  const source = richDoc();
  source.sheets[0]!.root.image = {
    key: "maps/source/a.png",
    width: 10,
    height: 20,
  };
  const original = structuredClone(source);
  const p = parseImport(JSON.stringify(source), "json", "map.json");
  expect(p.topicCount).toBe(6);
  expect(p.sheetCount).toBe(2);
  expect(p.warnings[0]!.code).toBe("IMAGES_REMOVED");
  let n = 0;
  const r = remapDocIds(p.doc, "new", (k) => `${k}_${++n}`);
  expect(r.id).toBe("new");
  for (const s of r.sheets) {
    expect(s.relationships[0]!.label).toBe("");
    expect(s.summaries[0]!.text).toBe("Summary");
    expect(s.boundaries[0]!.label).toBe("Boundary");
    expect(s.relationships[0]!.fromTopicId).toBe(s.root.id);
    expect(s.relationships[0]!.toTopicId).toBe(s.root.children[0]!.id);
    expect(s.summaries[0]!.parentTopicId).toBe(s.root.id);
    expect(s.summaries[0]!.childIds).toEqual(s.root.children.map((t) => t.id));
    expect(s.boundaries[0]!.topicId).toBe(s.root.children[0]!.id);
  }
  expect(r.sheets[0]!.root.id).not.toBe(r.sheets[1]!.root.id);
  expect(validateDoc(r).ok).toBe(true);
  expect(source).toEqual(original);
  expect(p.doc).toEqual(stripImportedImages(source).doc);
  const restored = structuredClone(r); // Compare full non-identity payload by assigning the original IDs back.
  for (let i = 0; i < 2; i++) {
    const a = restored.sheets[i]!,
      b = p.doc.sheets[i]!;
    a.id = b.id;
    a.root.id = b.root.id;
    a.root.children.forEach((t, j) => (t.id = b.root.children[j]!.id));
    a.relationships = structuredClone(b.relationships);
    a.summaries = structuredClone(b.summaries);
    a.boundaries = structuredClone(b.boundaries);
  }
  restored.id = p.doc.id;
  expect(restored).toEqual(p.doc);
});
it("parses heading jumps and nested mixed bullets with CRLF and plain inline markup", () => {
  const p = parseImport(
    "# Root\r\n### Branch\r\n- **A**\r\n  * B\r\n+ C\r\n## Next",
    "markdown",
    "x.md",
  );
  const root = p.doc.sheets[0]!.root;
  expect(root.text).toBe("Root");
  expect(root.children.map((t) => t.text)).toEqual(["Branch", "Next"]);
  expect(root.children[0]!.children.map((t) => t.text)).toEqual(["**A**", "C"]);
  expect(root.children[0]!.children[0]!.children[0]!.text).toBe("B");
});
it("uses Unicode filename without heading and warns for skipped syntax/code blocks", () => {
  const p = parseImport(
    "paragraph\n- A\n```\n# Not a heading\n- code\n```\n> quote\n<div>html</div>",
    "markdown",
    "思考.md",
  );
  expect(p.doc.title).toBe("思考");
  expect(p.topicCount).toBe(2);
  expect(p.warnings.length).toBeGreaterThan(0);
});
it.each(["# Root\n   - Bad", "# Root\n\t- Bad", "", "only paragraph"])(
  "rejects malformed/empty outline %s",
  (text) =>
    expect(() => parseImport(text, "markdown", "x.md")).toThrow(ImportError),
);
it("rejects malformed JSON, unknown schema, compact document size and topic count", () => {
  expect(() => parseImport("{", "json", "x.json")).toThrow(ImportError);
  expect(() => parseImport('{"schemaVersion":2}', "json", "x.json")).toThrow(
    ImportError,
  );
  const d = richDoc();
  d.sheets[0]!.root.note = "🙂".repeat(225000);
  expect(() =>
    parseImport(JSON.stringify(d, null, 2), "json", "x.json"),
  ).toThrow(ImportError);
  expect(() =>
    parseImport("# Root\n" + "- A\n".repeat(5000), "markdown", "x.md"),
  ).toThrow(ImportError);
});
