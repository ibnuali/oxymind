import { validateDoc } from "@shared/validation";
import type { Doc } from "@shared/doc";
import type {
  DraftKey,
  DraftRepository,
  LocalDraft,
} from "../persist/draftRepository";
import type { SaveController } from "../persist/saveController";
export type DirtyDecision = "save" | "keep-copy" | "discard" | "cancel";
export function createRecoveryFlow(d: {
  controller: SaveController;
  repository: DraftRepository;
  key: DraftKey;
  server: { doc: Doc; version: number };
  replace: (doc: Doc) => void;
  copy: (doc: Doc) => Promise<unknown>;
  restore: (
    id: string,
    baseVersion: number,
  ) => Promise<{ doc: Doc; version: number }>;
  getVersion: () => number;
}) {
  const c = d.controller;
  async function adopt(doc: Doc, version: number) {
    d.replace(doc);
    c.resetBase(doc, version);
    await d.repository.remove(d.key);
    c.resume();
  }
  return {
    async start() {
      c.pause();
      await c.settle();
      const drafts = await d.repository.list(d.key.userId, d.key.mapId);
      const different: LocalDraft[] = [];
      for (const draft of drafts) {
        if (JSON.stringify(draft.doc) === JSON.stringify(d.server.doc))
          await d.repository.remove(draft);
        else different.push(draft);
      }
      if (!different.length) c.resume();
      return different;
    },
    async resolveRecovery(
      action: "restore-local" | "save-copy" | "discard",
      draft: LocalDraft,
    ) {
      c.pause();
      await c.settle();
      if (action === "restore-local") {
        if (!validateDoc(draft.doc).ok)
          throw new Error(
            "This local draft needs repair. Download JSON to preserve it.",
          );
        d.replace(draft.doc);
        c.resetBase(draft.doc, draft.baseVersion);
        c.changed(draft.doc);
        await c.settle();
        // Only remove the old tab's copy after the replacement draft has committed locally.
        const own = (await d.repository.list(d.key.userId, d.key.mapId)).find(
          (x) => x.tabId === d.key.tabId,
        );
        if (own && JSON.stringify(own.doc) === JSON.stringify(draft.doc))
          await d.repository.remove(draft);
        c.resume();
        return;
      }
      if (action === "save-copy") await d.copy(draft.doc);
      await d.repository.remove(draft);
    },
    async restoreCheckpoint(id: string, decide: () => Promise<DirtyDecision>) {
      c.pause();
      await c.settle();
      try {
        if (c.isDirty()) {
          const action = await decide();
          if (action === "cancel") {
            c.resume();
            return false;
          }
          if (action === "keep-copy") {
            const drafts = await d.repository.list(d.key.userId, d.key.mapId);
            const own = drafts.find((x) => x.tabId === d.key.tabId);
            if (!own)
              throw new Error(
                "Local storage is unavailable. Download JSON before restoring.",
              );
            await d.copy(own.doc);
          }
          if (action === "save") {
            c.resume();
            await c.flush();
            c.pause();
            await c.settle();
            if (c.isDirty())
              throw new Error(
                "Save did not complete. Resolve the save error before restoring.",
              );
          }
        }
        const map = await d.restore(id, d.getVersion());
        await adopt(map.doc, map.version);
        return true;
      } catch (error) {
        c.resume();
        throw error;
      }
    },
  };
}
