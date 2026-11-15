import { describe, expect, it } from "vitest";
import { readTurnstileConfig } from "../../shared/turnstile-config";

describe("Turnstile deployment configuration", () => {
  it.each([
    { TURNSTILE_SITE_KEY: "site-key" },
    { TURNSTILE_SECRET_KEY: "secret-key" },
    { TURNSTILE_SITE_KEY: "site-key", TURNSTILE_SECRET_KEY: "  " },
    { TURNSTILE_SITE_KEY: "  ", TURNSTILE_SECRET_KEY: "secret-key" },
  ])("rejects an incomplete key pair: %o", (env) => {
    expect(() => readTurnstileConfig(env)).toThrow(/TURNSTILE_SITE_KEY.*TURNSTILE_SECRET_KEY/);
  });

  it("allows local development with both keys absent", () => {
    expect(readTurnstileConfig({})).toEqual({ siteKey: undefined, secretKey: undefined });
  });

  it("normalizes a complete pair", () => {
    expect(readTurnstileConfig({
      TURNSTILE_SITE_KEY: " site-key ",
      TURNSTILE_SECRET_KEY: " secret-key ",
    })).toEqual({ siteKey: "site-key", secretKey: "secret-key" });
  });
});
