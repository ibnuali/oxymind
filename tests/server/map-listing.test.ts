import { beforeAll, afterAll, it, expect } from "vitest";
import { worker } from "../helpers/worker";
import { insertMapStatement } from "../../server/lib/maps";
import { createDocFromTemplate } from "../../shared/templates";
let w: Awaited<ReturnType<typeof worker>>;
beforeAll(async () => {
  w = await worker();
  await w.env.DB.batch(
    Array.from({ length: 205 }, (_, i) =>
      insertMapStatement(w.env.DB, {
        id: `m${String(i).padStart(3, "0")}`,
        ownerId: "alice",
        doc: createDocFromTemplate(
          "blank",
          `m${String(i).padStart(3, "0")}`,
          i < 3
            ? "literal %_\\ Test"
            : ["Same title", "same TITLE", "SAME TITLE"][i % 3],
        ),
        now: 100,
      }),
    ),
  );
}, 30000);
afterAll(() => w?.close());
it("reaches 205 maps with tied sorts, strict cursors and metadata-only projection", async () => {
  for (const sort of ["recent", "created", "title"]) {
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const response = await w.request(
        `/maps?filter=all&sort=${sort}&limit=50${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`,
      );
      expect(response.status).toBe(200);
      const page = (await response.json()) as any;
      expect(JSON.stringify(page)).not.toContain('"doc":');
      expect(page.maps.length).toBeLessThanOrEqual(50);
      ids.push(...page.maps.map((m: any) => m.id));
      cursor = page.nextCursor;
      expect(cursor === null || typeof cursor === "string").toBe(true);
    } while (cursor);
    expect(ids).toHaveLength(205);
    expect(new Set(ids).size).toBe(205);
    const expected = Array.from(
      { length: 205 },
      (_, i) => `m${String(i).padStart(3, "0")}`,
    );
    if (sort === "title")
      expected.sort((a, b) => {
        const left = Number(a.slice(1)) < 3 ? "literal" : "same",
          right = Number(b.slice(1)) < 3 ? "literal" : "same";
        return left === right ? (a < b ? -1 : 1) : left < right ? -1 : 1;
      });
    else expected.reverse();
    expect(ids).toEqual(expected);
  }
  const page = (await (await w.request("/maps?filter=all")).json()) as any;
  for (const query of [
    "filter=starred",
    "filter=all&limit=51",
    "filter=all&q=Other",
    "filter=all&sort=title",
    "filter=all&folderId=unfiled",
    "filter=all&tagId=foreign",
  ])
    expect(
      (await w.request(`/maps?${query}&cursor=${page.nextCursor}`)).status,
    ).toBe(400);
  for (const cursor of ["!", "e30", "bnVsbA", "W10"])
    expect((await w.request(`/maps?cursor=${cursor}`)).status).toBe(400);
  for (const limit of ["0", "101", "1.5", "junk", ""])
    expect((await w.request(`/maps?limit=${limit}`)).status).toBe(400);
});
it("combines literal search, folder, AND tags and lifecycle/owner filters", async () => {
  const f = (
    (await (
      await w.request("/folders", "POST", { name: "Project" })
    ).json()) as any
  ).folder;
  const tags = [];
  for (const name of ["One", "Two"])
    tags.push(
      ((await (await w.request("/tags", "POST", { name })).json()) as any).tag,
    );
  await w.env.DB.prepare(
    "UPDATE maps SET folder_id=?,starred=1,share_token=id WHERE id IN (?,?,?)",
  )
    .bind(f.id, "m000", "m001", "m002")
    .run();
  for (const [m, t] of [
    ["m000", tags[0].id],
    ["m000", tags[1].id],
    ["m001", tags[0].id],
  ])
    await w.env.DB.prepare("INSERT INTO map_tags VALUES(?,?)").bind(m, t).run();
  const q = `folderId=${f.id}&tagId=${tags[0].id}&tagId=${tags[1].id}&q=${encodeURIComponent("%_\\")}&sort=title`;
  for (const filter of ["all", "recent", "starred", "shared"]) {
    const page = (await (
      await w.request(`/maps?filter=${filter}&${q}`)
    ).json()) as any;
    expect(page.maps.map((m: any) => m.id)).toEqual(["m000"]);
    expect(page.maps[0].tags).toHaveLength(2);
  }
  expect(
    (
      (await (
        await w.request(`/maps?${q}`, "GET", undefined, "bob")
      ).json()) as any
    ).maps,
  ).toEqual([]);
  expect(
    ((await (await w.request("/maps?q=%25")).json()) as any).maps,
  ).toHaveLength(3);
  expect(
    (
      (await (
        await w.request("/maps?folderId=unfiled&limit=100")
      ).json()) as any
    ).maps.every((m: any) => m.folderId === null),
  ).toBe(true);
});
it("sort mutation follows live data with deterministic subsequent pages", async () => {
  const p = (await (
    await w.request("/maps?filter=all&sort=recent&limit=1")
  ).json()) as any;
  await w.env.DB.prepare("UPDATE maps SET last_opened_at=999 WHERE id=?")
    .bind("m000")
    .run();
  const next = (await (
    await w.request(
      `/maps?filter=all&sort=recent&limit=1&cursor=${p.nextCursor}`,
    )
  ).json()) as any;
  expect(next.maps[0].id).not.toBe(p.maps[0].id);
});
it("trash/recent uses trash time with ID ties and rejects cross-owner or malformed cursor tuples", async () => {
  await w.env.DB.prepare(
    "UPDATE maps SET trashed_at=100 WHERE id IN ('m000','m001','m002')",
  ).run();
  const ids: string[] = [];
  let cursor: string | null = null;
  do {
    const page = (await (
      await w.request(
        `/maps?filter=trash&sort=recent&limit=1${cursor ? "&cursor=" + cursor : ""}`,
      )
    ).json()) as any;
    ids.push(...page.maps.map((m: any) => m.id));
    cursor = page.nextCursor;
  } while (cursor);
  expect(ids).toEqual(["m002", "m001", "m000"]);
  const first = (await (
    await w.request("/maps?filter=all&sort=title&limit=1")
  ).json()) as any;
  expect(
    (
      await w.request(
        `/maps?filter=all&sort=title&limit=1&cursor=${first.nextCursor}`,
        "GET",
        undefined,
        "bob",
      )
    ).status,
  ).toBe(400);
  const decoded = JSON.parse(
    atob(first.nextCursor.replaceAll("-", "+").replaceAll("_", "/")),
  );
  for (const patch of [
    { v: 2 },
    { value: 1 },
    { extra: "forbidden" },
    { id: "" },
    { value: { sql: "DROP TABLE maps" } },
  ]) {
    const forged = btoa(JSON.stringify({ ...decoded, ...patch }))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
    expect(
      (await w.request(`/maps?filter=all&sort=title&limit=1&cursor=${forged}`))
        .status,
    ).toBe(400);
  }
});
