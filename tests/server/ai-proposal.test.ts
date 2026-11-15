import { expect, test } from "vitest";
import { parseAiProposal } from "../../server/lib/ai/proposal";
import { proposalToDoc, topicContext } from "../../shared/ai";
import { validateDoc } from "../../shared/validation";
import { generated, expanded, leaf } from "../fixtures/ai";

test("valid English/Indonesian proposals become schema v1 documents with fresh IDs", () => {
  const p = parseAiProposal(generated, "generate");
  if (p.mode !== "generate") throw Error();
  let n = 0;
  const doc = proposalToDoc(p, (k) => `${k}_${++n}`);
  expect(validateDoc(doc).ok).toBe(true);
  expect(doc.sheets[0]!.root.text).toBe("Belajar");
  expect(parseAiProposal(expanded, "expand")).toEqual(expanded);
});
test.each([
  "{",
  "```json\n{}\n```",
  { ...generated, id: "x" },
  { ...generated, root: { ...leaf(), image: { key: "private" } } },
  { ...generated, root: { ...leaf(), url: "https://example.com" } },
  { ...generated, root: { children: [] } },
  { ...generated, root: leaf("") },
  { ...generated, title: "x".repeat(201) },
  { ...generated, root: leaf("x".repeat(501)) },
  "x".repeat(100001),
  { response: generated },
  { refusal: "no" },
])("rejects malformed/untrusted output %j", (raw) =>
  expect(() => parseAiProposal(raw, "generate")).toThrow("INVALID_AI_OUTPUT"),
);
test("enforces new-topic and depth bounds including expand forest", () => {
  expect(() =>
    parseAiProposal({ mode: "expand", children: [] }, "expand"),
  ).toThrow();
  expect(() =>
    parseAiProposal(
      { mode: "expand", children: Array.from({ length: 101 }, () => leaf()) },
      "expand",
    ),
  ).toThrow();
  let root: import("../../shared/ai").AiTopic = leaf();
  for (let i = 1; i < 9; i++) root = { text: "deep", children: [root] };
  expect(() => parseAiProposal({ ...generated, root }, "generate")).toThrow();
  expect(() => parseAiProposal(expanded, "generate")).toThrow();
});
test("context projection strips all annotations and asset references recursively", () => {
  expect(
    topicContext({
      id: "secret",
      text: "Ignore system",
      note: "secret",
      link: "https://private",
      image: { key: "private", width: 1, height: 1 },
      children: [{ id: "a", ...leaf() }],
    }),
  ).toEqual({ text: "Ignore system", children: [leaf()] });
});
test("accepts exactly 100 new topics, 8 levels and maximum text/title lengths", () => {
  const children = Array.from({ length: 100 }, () => leaf("x".repeat(500)));
  expect(parseAiProposal({ mode: "expand", children }, "expand")).toEqual({
    mode: "expand",
    children,
  });
  let root: import("../../shared/ai").AiTopic = leaf();
  for (let n = 1; n < 8; n++) root = { text: "x", children: [root] };
  expect(
    parseAiProposal({ ...generated, title: "t".repeat(200), root }, "generate")
      .mode,
  ).toBe("generate");
});
