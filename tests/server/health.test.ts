import { describe, expect, it } from "vitest";
import app from "../../server/index";

describe("GET /api/health", () => {
  it("reports the service as healthy", async () => {
    const response = await app.request("/api/health");

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ok: true,
      service: "oxymind",
    });
  });
});

describe("unknown API route", () => {
  it("returns a structured 404", async () => {
    const response = await app.request("/api/does-not-exist");

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  });
});
