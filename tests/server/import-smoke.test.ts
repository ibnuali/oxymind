import { beforeAll, afterAll, it, expect } from "vitest";
import { worker } from "../helpers/worker";
import { richDoc } from "../fixtures/documents";
import { ImportFlow } from "../../src/features/workspace/importFlow";
import { parseImport } from "../../shared/import";
import { validateDoc } from "../../shared/validation";
import { buildAutosavePayload } from "../../src/features/editor/persist/autosavePayload";
import type { ApiMap } from "../../server/lib/maps";
let w: Awaited<ReturnType<typeof worker>>;
beforeAll(async () => {
  w = await worker();
}, 30000);
afterAll(async () => w?.close());
it("smoke: multi-sheet exported JSON → preview → create → edit → save → export → parse", async () => {
  const original = richDoc();
  original.sheets[0]!.root.image = {
    key: "not-portable",
    width: 50,
    height: 40,
  };
  const exported = JSON.stringify(original, null, 2);
  const flow = new ImportFlow(async (input) => {
    const r = await w.request("/maps/import", "POST", input);
    if (r.status !== 201) throw new Error(await r.text());
    return (await r.json()) as any;
  });
  await flow.select(new File([exported], "multi.json"));
  expect(flow.getSnapshot().preview!.warnings[0]!.code).toBe("IMAGES_REMOVED");
  const result = await flow.submit();
  expect(result).not.toBeNull();
  const id = result!.map.id;
  const { map } = (await (await w.request(`/maps/${id}`)).json()) as any;
  expect(map.doc.sheets.length).toBe(2);
  expect(map.doc.sheets[0].root.note).toBe("Note");
  expect(map.doc.sheets[0].root.style.fill).toBe("#fff");
  for (const sheet of map.doc.sheets) {
    expect(sheet.summaries[0].childIds).toEqual(
      sheet.root.children.map((t: any) => t.id),
    );
    expect(sheet.relationships[0].toTopicId).toBe(sheet.root.children[0].id);
    expect(sheet.boundaries[0].topicId).toBe(sheet.root.children[0].id);
  }
  map.doc.sheets[1].root.children[0].text = "Edited after import";
  expect(
    (await w.request(`/maps/${id}`, "PATCH", buildAutosavePayload(map.doc, 1)))
      .status,
  ).toBe(200);
  const reloaded = (await (await w.request(`/maps/${id}`)).json()) as any;
  const again = parseImport(
    JSON.stringify(reloaded.map.doc, null, 2),
    "json",
    "exported.json",
  );
  expect(again.doc.sheets[1]!.root.children[0]!.text).toBe(
    "Edited after import",
  );
  expect(again.warnings).toHaveLength(0);
  expect(validateDoc(again.doc).ok).toBe(true);
  expect(
    await w.env.DB.prepare("SELECT id FROM maps WHERE id=?")
      .bind(original.id)
      .first(),
  ).toBeNull();
});
it.each([
  { importedTitle: "", savedTitle: "" },
  { importedTitle: " \t ", savedTitle: " \t " },
  { importedTitle: "Before edit", savedTitle: "Renamed after import" },
  { importedTitle: "Before edit", savedTitle: "  Padded title  " },
])(
  "smoke: actual autosave preserves title $savedTitle and derived metadata",
  async ({ importedTitle, savedTitle }) => {
    const original = richDoc();
    original.title = importedTitle;
    original.sheets[0]!.title = "";
    original.sheets[0]!.root.text = "";
    const preview = parseImport(JSON.stringify(original), "json", "title.json");
    const created = await w.request("/maps/import", "POST", { doc: preview.doc });
    expect(created.status).toBe(201);
    const { map } = (await created.json()) as { map: ApiMap };
    expect(map.doc.title).toBe(importedTitle);
    map.doc.title = savedTitle;
    map.doc.sheets[1]!.root.children[0]!.text = "Edited after import";

    // Share the editor's payload path: a hand-written doc-only PATCH missed this bug.
    const saved = await w.request(
      `/maps/${map.id}`,
      "PATCH",
      buildAutosavePayload(map.doc, map.version),
    );
    const acknowledgment = await saved.json();
    expect(saved.status, JSON.stringify(acknowledgment)).toBe(200);
    expect(acknowledgment).toMatchObject({ title: savedTitle, version: 2 });
    const { map: reloaded } = (await (
      await w.request(`/maps/${map.id}`)
    ).json()) as { map: ApiMap };
    expect(reloaded.title).toBe(savedTitle);
    expect(reloaded.version).toBe(2);
    expect(reloaded.doc).toEqual(map.doc);
    const listed = (await (await w.request("/maps?filter=all")).json()) as {
      maps: { id: string; title: string }[];
    };
    expect(listed.maps.find(({ id }) => id === map.id)?.title).toBe(savedTitle);
  },
);
it("smoke: nested Markdown and wrong file/cancel leave existing maps untouched", async () => {
  const before = await w.env.DB.prepare(
    "SELECT count(*) AS n FROM maps",
  ).first<any>();
  let requests = 0;
  const flow = new ImportFlow(async (input) => {
    requests++;
    const r = await w.request("/maps/import", "POST", input);
    return (await r.json()) as any;
  });
  await flow.select(
    new File(["# Root\n## Heading\n- Branch\n  + Leaf"], "outline.md"),
  );
  expect(flow.getSnapshot().preview!.topicCount).toBe(4);
  flow.cancel();
  expect(await flow.submit()).toBeNull();
  expect(requests).toBe(0);
  await flow.select(new File(["zip"], "wrong.xmind"));
  expect(flow.getSnapshot().error).not.toBeNull();
  expect(requests).toBe(0);
  expect(
    (await w.env.DB.prepare("SELECT count(*) AS n FROM maps").first<any>()).n,
  ).toBe(before.n);
  await flow.select(new File(["# Root\n- Branch\n  * Leaf"], "outline.md"));
  const imported = await flow.submit();
  const { map } = (await (
    await w.request(`/maps/${imported!.map.id}`)
  ).json()) as any;
  expect(map.doc.sheets[0].root.children[0].children[0].text).toBe("Leaf");
});
