import { beforeAll, afterAll, beforeEach, expect, test, vi } from "vitest";
import { Hono } from "hono";
import { worker } from "../helpers/worker";
import { AI_MODEL } from "../../server/lib/ai/workersAi";
import { createAiRoutes } from "../../server/routes/ai";
import { apiErrorResponse } from "../../server/lib/http";
import type { AppContext } from "../../server/env";
import { generated, expanded, leaf } from "../fixtures/ai";
let w: Awaited<ReturnType<typeof worker>>;
beforeAll(async () => {
  w = await worker();
}, 30000);
afterAll(async () => w?.close());
beforeEach(async () => {
  w.env.AI_ENABLED = "true";
  w.env.AI_MODEL = AI_MODEL;
  w.env.AI = { run: async () => ({ response: generated }) } as unknown as Ai;
  await w.env.DB.batch([
    w.env.DB.prepare("DELETE FROM ai_usage"),
    w.env.DB.prepare("DELETE FROM ai_leases"),
  ]);
});
async function usage() {
  return (await w.env.DB.prepare("SELECT * FROM ai_usage").all()).results;
}
test("authenticated status; disabled/missing/unsupported config does not reserve", async () => {
  expect((await w.request("/ai/status", "GET", undefined, null)).status).toBe(
    401,
  );
  expect(
    (
      await w.request(
        "/ai/proposals",
        "POST",
        { mode: "generate", prompt: "x" },
        null,
      )
    ).status,
  ).toBe(401);
  for (const config of [
    { AI_ENABLED: "false" },
    { AI_MODEL: "" },
    { AI_MODEL: "not-approved" },
    { AI: undefined },
  ]) {
    Object.assign(w.env, config);
    expect(await (await w.request("/ai/status")).json()).toEqual({
      enabled: false,
      remainingToday: 20,
    });
    expect(
      (
        await w.request("/ai/proposals", "POST", {
          mode: "generate",
          prompt: "x",
        })
      ).status,
    ).toBe(503);
  }
  expect(await usage()).toHaveLength(0);
});
test("input/ownership/sheet/topic/context guards happen before inference reservation", async () => {
  const m = ((await (await w.request("/maps", "POST", {})).json()) as any).map;
  const input = {
    mode: "expand",
    prompt: "x",
    mapId: m.id,
    sheetId: m.doc.sheets[0].id,
    topicId: m.doc.sheets[0].root.id,
    context: leaf(),
  };
  for (const [body, owner, status] of [
    [{ mode: "generate", prompt: "" }, "alice", 400],
    [{ mode: "generate", prompt: "x".repeat(4001) }, "alice", 400],
    [{ ...input, context: { ...leaf(), note: "secret" } }, "alice", 400],
    [{ ...input, context: leaf("界".repeat(7000)) }, "alice", 413],
    [input, "bob", 404],
    [{ ...input, mapId: "missing" }, "alice", 404],
    [{ ...input, sheetId: "missing" }, "alice", 404],
    [{ ...input, topicId: "missing" }, "alice", 404],
  ] as const)
    expect((await w.request("/ai/proposals", "POST", body, owner)).status).toBe(
      status,
    );
  expect(await usage()).toHaveLength(0);
  await w.request(`/maps/${m.id}`, "DELETE");
  expect((await w.request("/ai/proposals", "POST", input)).status).toBe(404);
});
test("proposal has no inference writes and accepts local unsaved text only", async () => {
  const m = ((await (await w.request("/maps", "POST", {})).json()) as any).map;
  let received: any;
  w.env.AI = {
    run: async (_model: any, input: any) => {
      received = JSON.parse(input.messages[1].content);
      return { response: expanded };
    },
  } as unknown as Ai;
  const r = await w.request("/ai/proposals", "POST", {
    mode: "expand",
    prompt: "Suggest",
    mapId: m.id,
    sheetId: m.doc.sheets[0].id,
    topicId: m.doc.sheets[0].root.id,
    context: leaf("unsaved local"),
  });
  expect(r.status).toBe(200);
  expect(((await r.json()) as any).remainingToday).toBe(19);
  expect(received).toEqual({
    mode: "expand",
    prompt: "Suggest",
    context: leaf("unsaved local"),
  });
  const after = ((await (await w.request(`/maps/${m.id}`)).json()) as any).map;
  expect(after.doc).toEqual(m.doc);
  expect(after.version).toBe(m.version);
  expect(
    (
      await w.env.DB.prepare(
        "SELECT COUNT(*) n FROM map_versions WHERE map_id=?",
      )
        .bind(m.id)
        .first()
    )?.n,
  ).toBe(0);
});
test("failures count, release lease, and never expose raw provider/prompt via response or logs", async () => {
  const logs = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    for (const raw of [
      { response: "{PRIVATE" },
      { response: { ...generated, secret: "PRIVATE" } },
    ]) {
      w.env.AI = { run: async () => raw } as unknown as Ai;
      const r = await w.request("/ai/proposals", "POST", {
        mode: "generate",
        prompt: "PRIVATE",
      });
      expect(r.status).toBe(502);
      expect(await r.text()).not.toContain("PRIVATE");
    }
    w.env.AI = {
      run: async () => {
        throw Error("PRIVATE");
      },
    } as unknown as Ai;
    expect(
      (
        await w.request("/ai/proposals", "POST", {
          mode: "generate",
          prompt: "PRIVATE",
        })
      ).status,
    ).toBe(502);
    expect(
      ((await (await w.request("/ai/status")).json()) as any).remainingToday,
    ).toBe(17);
    expect(
      (await w.env.DB.prepare("SELECT * FROM ai_leases").all()).results,
    ).toHaveLength(0);
    expect(JSON.stringify(logs.mock.calls)).not.toContain("PRIVATE");
  } finally {
    logs.mockRestore();
  }
});
test("deadline releases lease even for a noncooperative provider, late output never writes", async () => {
  let resolve!: (v: unknown) => void;
  const routes = createAiRoutes({
    provider: () => ({ generate: () => new Promise((r) => (resolve = r)) }),
    timeoutMs: 10,
  });
  const app = new Hono<AppContext>()
    .route("/api/ai", routes)
    .onError((e, c) => apiErrorResponse(c, e));
  const r = await app.request(
    "http://localhost/api/ai/proposals",
    {
      method: "POST",
      headers: {
        cookie: "oxymind_session=alice",
        "content-type": "application/json",
      },
      body: JSON.stringify({ mode: "generate", prompt: "PRIVATE" }),
    },
    w.env,
  );
  expect(r.status).toBe(504);
  expect(
    (await w.env.DB.prepare("SELECT * FROM ai_leases").all()).results,
  ).toHaveLength(0);
  resolve(generated);
  expect(
    ((await (await w.request("/ai/status")).json()) as any).remainingToday,
  ).toBe(19);
});
test("concurrent same-user route calls reject second while first runs, without extra charge", async () => {
  let resolve!: (v: unknown) => void;
  let entered!: () => void;
  const ready = new Promise<void>((r) => (entered = r));
  w.env.AI = {
    run: () => {
      entered();
      return new Promise((r) => (resolve = r));
    },
  } as unknown as Ai;
  const first = w.request("/ai/proposals", "POST", {
    mode: "generate",
    prompt: "x",
  });
  await ready;
  expect(
    (
      await w.request("/ai/proposals", "POST", {
        mode: "generate",
        prompt: "x",
      })
    ).status,
  ).toBe(429);
  resolve({ response: generated });
  expect((await first).status).toBe(200);
  expect(
    ((await (await w.request("/ai/status")).json()) as any).remainingToday,
  ).toBe(19);
});
test("deep hostile context is a controlled input rejection without payload logging or reservation", async () => {
  const { default: app } = await import("../../server");
  const context =
    '{"text":"PRIVATE","children":['.repeat(12000) +
    '{"text":"leaf","children":[]}' +
    "]}".repeat(12000);
  const body =
    '{"mode":"expand","prompt":"PRIVATE","mapId":"x","sheetId":"x","topicId":"x","context":' +
    context +
    "}";
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const r = await app.request(
      "http://localhost/api/ai/proposals",
      {
        method: "POST",
        headers: {
          cookie: "oxymind_session=alice",
          "content-type": "application/json",
        },
        body,
      },
      w.env,
    );
    expect([400, 413]).toContain(r.status);
    expect(await r.text()).not.toContain("PRIVATE");
    expect(errors.mock.calls).toHaveLength(0);
    expect(await usage()).toHaveLength(0);
  } finally {
    errors.mockRestore();
  }
});
