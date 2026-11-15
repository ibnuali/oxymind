import { createDoc, type Doc, type Topic } from "./doc";
import { jsonByteLength, validateDoc } from "./validation";
export const AI_LIMITS = {
  prompt: 4000,
  topics: 100,
  depth: 8,
  contextBytes: 20_000,
  outputBytes: 100_000,
  timeoutMs: 30_000,
  leaseMs: 60_000,
} as const;
export interface AiTopic {
  text: string;
  children: AiTopic[];
}
export type AiRequest =
  | { mode: "generate"; prompt: string }
  | {
      mode: "expand";
      prompt: string;
      mapId: string;
      sheetId: string;
      topicId: string;
      context: AiTopic;
    };
export type AiProposal =
  | { mode: "generate"; title: string; root: AiTopic }
  | { mode: "expand"; children: AiTopic[] };
export type AiResult = {
  requestId: string;
  proposal: AiProposal;
  remainingToday: number;
};
export type AiStatus = { enabled: boolean; remainingToday: number };
export function topicContext(topic: Topic | AiTopic): AiTopic {
  return { text: topic.text, children: topic.children.map(topicContext) };
}
export function aiTopicToTopic(
  topic: AiTopic,
  makeId: (kind: string) => string,
): Topic {
  return {
    id: makeId("topic"),
    text: topic.text,
    children: topic.children.map((t) => aiTopicToTopic(t, makeId)),
  };
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function keys(value: Record<string, unknown>, expected: string[]) {
  return (
    Object.keys(value).length === expected.length &&
    expected.every((k) => Object.hasOwn(value, k))
  );
}
// Iterative checks bound recursion before conversion/schema parsing, including cyclic runtime input.
export function validAiForest(
  forest: unknown,
  maxNodes: number,
  maxDepth: number,
  maxText: number,
  minText = 1,
): forest is AiTopic[] {
  if (!Array.isArray(forest)) return false;
  const stack = forest.map((v) => ({ v, depth: 1 }));
  const seen = new Set<object>();
  let count = 0;
  while (stack.length) {
    const { v, depth } = stack.pop()!;
    if (
      ++count > maxNodes ||
      depth > maxDepth ||
      !object(v) ||
      seen.has(v) ||
      !keys(v, ["text", "children"]) ||
      typeof v.text !== "string" ||
      v.text.length < minText ||
      v.text.length > maxText ||
      !Array.isArray(v.children)
    )
      return false;
    seen.add(v);
    for (const c of v.children) stack.push({ v: c, depth: depth + 1 });
  }
  return true;
}
export function validateAiProposal(
  raw: unknown,
  mode: AiRequest["mode"],
): AiProposal {
  const invalid = () => {
    throw Error("INVALID_AI_OUTPUT");
  };
  if (!object(raw) || raw.mode !== mode) return invalid();
  if (mode === "generate") {
    if (
      !keys(raw, ["mode", "title", "root"]) ||
      typeof raw.title !== "string" ||
      raw.title.length < 1 ||
      raw.title.length > 200 ||
      !validAiForest([raw.root], 100, 8, 500)
    )
      return invalid();
  } else if (
    !keys(raw, ["mode", "children"]) ||
    !validAiForest(raw.children, 100, 8, 500) ||
    !raw.children.length
  )
    return invalid();
  if (jsonByteLength(raw) > AI_LIMITS.outputBytes) return invalid();
  return raw as AiProposal;
}
export function proposalToDoc(
  proposal: Extract<AiProposal, { mode: "generate" }>,
  makeId: (kind: string) => string,
): Doc {
  const p = validateAiProposal(proposal, "generate") as typeof proposal;
  const doc = createDoc(p.title, aiTopicToTopic(p.root, makeId), {
    id: makeId("doc"),
  });
  doc.sheets[0]!.id = makeId("sheet");
  const result = validateDoc(doc);
  if (!result.ok) throw Error("INVALID_AI_OUTPUT");
  return result.doc;
}
