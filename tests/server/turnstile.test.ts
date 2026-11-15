import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../server/env";
import app from "../../server/index";

const baseEnv: AppEnv = {
  DB: {} as D1Database,
  BUCKET: {} as R2Bucket,
  SESSION_SECRET: "test-secret",
};

const captchaEnv: AppEnv = {
  ...baseEnv,
  TURNSTILE_SITE_KEY: "site-key",
  TURNSTILE_SECRET_KEY: "secret-key",
};

describe("GET /api/auth/config", () => {
  it("returns the site key when Turnstile is configured", async () => {
    const response = await app.request("/api/auth/config", undefined, captchaEnv);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      turnstileSiteKey: "site-key",
    });
  });

  it("returns null when Turnstile is not configured", async () => {
    const response = await app.request("/api/auth/config", undefined, baseEnv);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ turnstileSiteKey: null });
  });
});

describe("POST /api/auth/register captcha", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const registration = {
    name: "Ada",
    email: "ada@example.com",
    password: "password123",
  };

  it("requires a token when Turnstile is configured", async () => {
    const response = await app.request(
      "/api/auth/register",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(registration),
      },
      captchaEnv,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "CAPTCHA_REQUIRED" },
    });
  });

  it("rejects a token that siteverify declines", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: false, "error-codes": ["invalid-input-response"] }),
      ),
    );

    const response = await app.request(
      "/api/auth/register",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...registration, turnstileToken: "bad-token" }),
      },
      captchaEnv,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "CAPTCHA_FAILED" },
    });
  });
});

describe("POST /api/auth/login captcha", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const credentials = {
    email: "ada@example.com",
    password: "password123",
  };

  it("requires a token when Turnstile is configured", async () => {
    const response = await app.request(
      "/api/auth/login",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(credentials),
      },
      captchaEnv,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "CAPTCHA_REQUIRED" },
    });
  });

  it("rejects a token that siteverify declines", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] }),
      ),
    );

    const response = await app.request(
      "/api/auth/login",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...credentials, turnstileToken: "used-token" }),
      },
      captchaEnv,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "CAPTCHA_FAILED" },
    });
  });
});
