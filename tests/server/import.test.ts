import { beforeAll, afterAll, it, expect } from "vitest";
import { worker } from "../helpers/worker";
import { richDoc } from "../fixtures/documents";
import { validateDoc } from "../../shared/validation";
let w: Awaited<ReturnType<typeof worker>>;
beforeAll(async () => {
  w = await worker();
}, 30000);
afterAll(async () => w?.close());
it("creates a new version-one private map with all identities remapped and images stripped", async () => {
  const d = richDoc();
  d.sheets[0]!.root.image = { key: "untrusted", width: 1, height: 1 };
  const r = await w.request("/maps/import", "POST", { doc: d });
  expect(r.status).toBe(201);
  const { map, warnings } = (await r.json()) as any;
  expect(map.id).not.toBe(d.id);
  expect(map.doc.sheets[0].id).not.toBe(d.sheets[0]!.id);
  expect(map.version).toBe(1);
  expect(map.shareToken).toBeNull();
  expect(warnings[0].code).toBe("IMAGES_REMOVED");
  expect(map.doc.sheets[0].root.image).toBeUndefined();
  expect(validateDoc(map.doc).ok).toBe(true);
  expect(
    (await w.request(`/maps/${map.id}`, "GET", undefined, "bob")).status,
  ).toBe(404);
  expect(
    (
      await w.request(`/maps/${map.id}`, "PATCH", {
        doc: map.doc,
        baseVersion: 1,
      })
    ).status,
  ).toBe(200);
});
it("rejects anonymous, malformed and oversized imports without inserting maps", async () => {
  const before = await w.env.DB.prepare(
    "SELECT count(*) AS n FROM maps",
  ).first<any>();
  expect(
    (await w.request("/maps/import", "POST", { doc: richDoc() }, null)).status,
  ).toBe(401);
  const d = richDoc();
  d.sheets[0]!.root.children[0]!.id = "root";
  const invalid = await w.request("/maps/import", "POST", { doc: d });
  expect(invalid.status).toBe(400);
  expect(((await invalid.json()) as any).error.code).toBe("INVALID_DOCUMENT");
  const big = richDoc();
  big.sheets[0]!.root.note = "a".repeat(900001);
  expect((await w.request("/maps/import", "POST", { doc: big })).status).toBe(
    413,
  );
  expect(
    (await w.env.DB.prepare("SELECT count(*) AS n FROM maps").first<any>()).n,
  ).toBe(before.n);
});
it("rejects image keys from another map on PATCH", async () => {
  const r = await w.request("/maps", "POST", {});
  const { map } = (await r.json()) as any;
  map.doc.sheets[0].root.image = {
    key: "maps/other/private.png",
    width: 1,
    height: 1,
  };
  expect(
    (
      await w.request(`/maps/${map.id}`, "PATCH", {
        doc: map.doc,
        baseVersion: 1,
      })
    ).status,
  ).toBe(400);
});
it("accepts exact UTF8 compact document limit on PATCH and rejects one byte more", async () => {
  const { map } = (await (await w.request("/maps", "POST", {})).json()) as any;
  map.doc.sheets[0].root.note = "";
  const overhead = new TextEncoder().encode(JSON.stringify(map.doc)).length;
  map.doc.sheets[0].root.note = "a".repeat(900000 - overhead);
  expect(
    (
      await w.request(`/maps/${map.id}`, "PATCH", {
        doc: map.doc,
        baseVersion: 1,
      })
    ).status,
  ).toBe(200);
  map.doc.sheets[0].root.note += "a";
  expect(
    (
      await w.request(`/maps/${map.id}`, "PATCH", {
        doc: map.doc,
        baseVersion: 2,
      })
    ).status,
  ).toBe(413);
  const latest = (await (await w.request(`/maps/${map.id}`)).json()) as any;
  expect(latest.map.version).toBe(2);
});
it("does not rewrite an invalid legacy document through rename", async () => {
  const { map } = (await (await w.request("/maps", "POST", {})).json()) as any;
  map.doc.sheets[0].root.children = [{ ...map.doc.sheets[0].root }];
  await w.env.DB.prepare("UPDATE maps SET doc=? WHERE id=?")
    .bind(JSON.stringify(map.doc), map.id)
    .run();
  const response = await w.request(`/maps/${map.id}`, "PATCH", {
    title: "Rename",
    baseVersion: 1,
  });
  expect(response.status).toBe(400);
  expect(((await response.json()) as any).error.code).toBe("INVALID_DOCUMENT");
  expect(
    (
      await w.env.DB.prepare("SELECT version FROM maps WHERE id=?")
        .bind(map.id)
        .first<any>()
    ).version,
  ).toBe(1);
});
