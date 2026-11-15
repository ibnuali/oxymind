import { produce } from "immer";
import { findTopic } from "@shared/tree";
import {
  aiTopicToTopic,
  validateAiProposal,
  type AiProposal,
} from "@shared/ai";
import { validateDoc } from "@shared/validation";
import type { EditorStoreApi } from "../store";
export type ExpansionTarget = {
  mapId: string;
  sheetId: string;
  topicId: string;
  fingerprint: string;
};
export function captureExpansionTarget(
  store: EditorStoreApi,
  mapId: string,
  topicId: string,
): ExpansionTarget | null {
  const state = store.getState();
  if (state.doc.id !== mapId) return null;
  const sheet = state.doc.sheets.find((s) => s.id === state.activeSheetId),
    topic = sheet && findTopic(sheet.root, topicId);
  return topic
    ? { mapId, sheetId: sheet!.id, topicId, fingerprint: JSON.stringify(topic) }
    : null;
}
export function applyExpansion(
  store: EditorStoreApi,
  target: ExpansionTarget,
  proposal: Extract<AiProposal, { mode: "expand" }>,
): { ok: true } | { ok: false; reason: "STALE_TARGET" | "INVALID_DOCUMENT" } {
  const current = captureExpansionTarget(store, target.mapId, target.topicId);
  if (
    !current ||
    current.sheetId !== target.sheetId ||
    current.fingerprint !== target.fingerprint
  )
    return { ok: false, reason: "STALE_TARGET" };
  try {
    validateAiProposal(proposal, "expand");
    const children = proposal.children.map((t) =>
      aiTopicToTopic(t, (kind) => `${kind}_${crypto.randomUUID()}`),
    );
    const append = (doc: import("@shared/doc").Doc) => {
      findTopic(
        doc.sheets.find((s) => s.id === target.sheetId)!.root,
        target.topicId,
      )!.children.push(...children);
    };
    const candidate = produce(store.getState().doc, append);
    if (!validateDoc(candidate).ok)
      return { ok: false, reason: "INVALID_DOCUMENT" };
    store.getState().apply(append);
    return { ok: true };
  } catch {
    return { ok: false, reason: "INVALID_DOCUMENT" };
  }
}
