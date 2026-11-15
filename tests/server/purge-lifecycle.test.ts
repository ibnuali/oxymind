import { it, expect } from "vitest";
import app from "../../server";
import { worker } from "../helpers/worker";
import { richDoc } from "../fixtures/documents";
import { insertMapStatement } from "../../server/lib/maps";
import { runMaintenance } from "../../server/lib/maintenance";

it.each(["maintenance", "explicit"])("real D1 %s commits purge and FK cascades before touching R2", async (mode) => {
  const w = await worker();
  try {
    const id = `lifecycle-${mode}`;
    const key = `maps/${id}/image.png`;
    await insertMapStatement(w.env.DB, { id, ownerId: "alice", doc: richDoc(), now: Date.now() }).run();
    await w.env.BUCKET.put(key, "image");
    await w.env.DB.prepare("INSERT INTO attachments VALUES (?,?,?,?,?,?)")
      .bind("attachment", id, key, "image/png", 5, Date.now()).run();
    await w.env.DB.prepare("UPDATE maps SET trashed_at=? WHERE id=?")
      .bind(Date.now() - 31 * 86400000, id).run();
    await w.env.DB.prepare("INSERT INTO map_versions (id,map_id,doc,title,source_version,reason,created_at) SELECT ?,id,doc,title,version,'autosave',? FROM maps WHERE id=?")
      .bind("version", Date.now(), id).run();
    let restoreStatus: number | undefined;
    let dependents: number | undefined;
    const bucket = new Proxy(w.env.BUCKET, {
      get(target, prop) {
        if (prop === "list") return async (options: R2ListOptions) => {
          if (options.prefix === `maps/${id}/`) {
            restoreStatus = (await w.request(`/maps/${id}/restore`, "POST")).status;
            dependents = (await w.env.DB.prepare("SELECT (SELECT count(*) FROM attachments WHERE map_id=?) + (SELECT count(*) FROM map_versions WHERE map_id=?) AS n")
              .bind(id, id).first<{ n: number }>())!.n;
          }
          return target.list(options);
        };
        const value = Reflect.get(target, prop);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const env = { ...w.env, BUCKET: bucket };
    if (mode === "maintenance") await runMaintenance(env);
    else expect((await app.request(`http://localhost/api/maps/${id}?purge=1`, {
      method: "DELETE", headers: { cookie: "oxymind_session=alice" },
    }, env)).status).toBe(204);
    expect(restoreStatus).toBe(404);
    expect(dependents).toBe(0);
    expect(await w.env.BUCKET.get(key)).toBeNull();
    expect((await w.request(`/maps/${id}`)).status).toBe(404);
  } finally { await w.close(); }
}, 30000);
