// Executable local API/store/persistence smoke with real Miniflare D1/R2. No browser or live inference.
import "fake-indexeddb/auto";
import { test, expect } from "vitest";
import { worker } from "../helpers/worker";
import { generated, expanded } from "../fixtures/ai";
import { AI_MODEL } from "../../server/lib/ai/workersAi";
import { proposalToDoc } from "../../shared/ai";
import { createEditorStore } from "../../src/features/editor/store";
import {
  captureExpansionTarget,
  applyExpansion,
} from "../../src/features/editor/ai/applyProposal";
import { createDraftRepository } from "../../src/features/editor/persist/draftRepository";
import { createSaveController } from "../../src/features/editor/persist/saveController";
import { buildAutosavePayload } from "../../src/features/editor/persist/autosavePayload";
import { sheetToMarkdown } from "../../src/features/editor/export/exporters";
import { validateDoc } from "../../shared/validation";
test("fake provider generate/create/reload/share/export, expand/offline draft/reconnect/history/undo/reload", async () => {
  const w = await worker();
  let controller: ReturnType<typeof createSaveController> | undefined;
  try {
    w.env.AI_ENABLED = "true";
    w.env.AI_MODEL = AI_MODEL;
    w.env.AI = {
      run: async (_model: unknown, input: any) => ({
        response:
          JSON.parse(input.messages[1].content).mode === "generate"
            ? generated
            : expanded,
      }),
    } as unknown as Ai;
    const p = await w.request("/ai/proposals", "POST", {
      mode: "generate",
      prompt: "Belajar programming",
    });
    expect(p.status).toBe(200);
    const proposal = ((await p.json()) as any).proposal;
    expect(
      (await w.env.DB.prepare("SELECT COUNT(*) n FROM maps").first())?.n,
    ).toBe(0);
    const doc = proposalToDoc(proposal, (k) => `${k}_${crypto.randomUUID()}`);
    const created = await w.request("/maps/import", "POST", { doc });
    expect(created.status).toBe(201);
    const map = ((await created.json()) as any).map;
    const reload = ((await (await w.request(`/maps/${map.id}`)).json()) as any)
      .map;
    expect(reload.doc.title).toBe("Learning / Belajar");
    expect(validateDoc(reload.doc).ok).toBe(true);
    expect(sheetToMarkdown(reload.doc, reload.doc.sheets[0])).toContain(
      "Belajar",
    );
    expect(validateDoc(JSON.parse(JSON.stringify(reload.doc))).ok).toBe(true);
    const shared = await w.request(`/maps/${map.id}/share`, "POST");
    expect(shared.status).toBe(200);
    const token = ((await shared.json()) as any).token;
    expect(
      (await w.request(`/share/${token}`, "GET", undefined, null)).status,
    ).toBe(200);
    await w.env.BUCKET.put(`maps/${map.id}/retained.bin`, "retained");
    const store = createEditorStore(reload.doc),
      root = reload.doc.sheets[0].root;
    const target = captureExpansionTarget(store, map.id, root.id)!;
    const expand = await w.request("/ai/proposals", "POST", {
      mode: "expand",
      prompt: "More practice",
      mapId: map.id,
      sheetId: target.sheetId,
      topicId: target.topicId,
      context: { text: root.text, children: [] },
    });
    expect(expand.status).toBe(200);
    expect(store.getState().doc).toEqual(reload.doc);
    expect(
      applyExpansion(store, target, ((await expand.json()) as any).proposal),
    ).toEqual({ ok: true });
    const applied = store.getState().doc;
    let online = false;
    const repo = createDraftRepository(crypto.randomUUID());
    controller = createSaveController({
      repository: repo,
      key: { userId: "alice", mapId: map.id, tabId: "ai-smoke" },
      initialVersion: 1,
      onState: () => {},
      save: async (doc, base) => {
        if (!online) throw TypeError("offline");
        const r = await w.request(
          `/maps/${map.id}`,
          "PATCH",
          buildAutosavePayload(doc, base),
        );
        const body = (await r.json()) as any;
        if (!r.ok) throw { status: r.status };
        return body;
      },
    });
    controller.changed(applied);
    await controller.flush();
    expect((await repo.list("alice", map.id))[0]?.doc).toEqual(applied);
    online = true;
    controller.retry();
    await controller.flush();
    await controller.settle();
    expect(
      ((await (await w.request(`/maps/${map.id}`)).json()) as any).map.doc,
    ).toEqual(applied);
    const history = (
      (await (await w.request(`/maps/${map.id}/versions`)).json()) as any
    ).versions;
    expect(history).toHaveLength(1);
    store.getState().undo();
    expect(store.getState().doc).toEqual(reload.doc);
    controller.changed(store.getState().doc);
    await controller.flush();
    expect(
      ((await (await w.request(`/maps/${map.id}`)).json()) as any).map.doc,
    ).toEqual(reload.doc);
    expect(
      await (await w.env.BUCKET.get(`maps/${map.id}/retained.bin`))?.text(),
    ).toBe("retained");
    expect(
      (
        await w.request(
          `/maps/${map.id}/versions/${history[0].id}/restore`,
          "POST",
          { baseVersion: 3 },
        )
      ).status,
    ).toBe(200);
  } finally {
    await controller?.dispose();
    await w.close();
  }
}, 30000);
