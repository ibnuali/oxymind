import { it, expect } from "vitest";
import { Hono } from "hono";
import { z } from "zod";
import { parseBody, apiErrorResponse } from "../../server/lib/http";
import type { AppContext } from "../../server/env";
const app = new Hono<AppContext>();
app.onError((e, c) => apiErrorResponse(c, e));
app.post("/", async (c) =>
  c.json(await parseBody(c, z.object({ text: z.string() }))),
);
it("enforces UTF8 bytes without trusting Content-Length", async () => {
  const r = await app.request("/", {
    method: "POST",
    body: JSON.stringify({ text: "🙂".repeat(250000) }),
  });
  expect(r.status).toBe(413);
});
it("accepts exact body limit, rejects one more", async () => {
  for (const [bytes, status] of [
    [1000000, 200],
    [1000001, 413],
  ]) {
    const r = await app.request("/", {
      method: "POST",
      body: JSON.stringify({ text: "a".repeat(bytes! - 11) }),
    });
    expect(r.status).toBe(status);
  }
});
it("cancels oversized streams before consuming the tail", async () => {
  let pulls = 0,
    cancelled = false;
  const body = new ReadableStream({
    pull(c) {
      pulls++;
      if (pulls > 4) {
        c.close();
        return;
      }
      c.enqueue(new Uint8Array(500001));
    },
    cancel() {
      cancelled = true;
    },
  });
  const req = new Request("http://localhost/", {
    method: "POST",
    body,
    duplex: "half",
  } as RequestInit);
  expect((await app.request(req)).status).toBe(413);
  expect(cancelled).toBe(true);
  expect(pulls).toBeLessThan(5);
});
