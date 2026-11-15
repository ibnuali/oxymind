import { describe, expect, it } from "vitest";
import {
  fromBase64Url,
  randomToken,
  sha256Base64Url,
  timingSafeEqual,
  toBase64Url,
} from "../../server/lib/crypto";
import { hashPassword, verifyPassword } from "../../server/lib/password";

describe("base64url helpers", () => {
  it("round-trips arbitrary bytes", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 255]);
    expect([...fromBase64Url(toBase64Url(bytes))]).toEqual([...bytes]);
  });

  it("produces url-safe tokens", () => {
    const token = randomToken(32);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token.length).toBeGreaterThan(40);
  });
});

describe("timingSafeEqual", () => {
  it("compares equal and unequal byte arrays", () => {
    const first = new Uint8Array([1, 2, 3]);
    const second = new Uint8Array([1, 2, 3]);
    const third = new Uint8Array([1, 2, 4]);

    expect(timingSafeEqual(first, second)).toBe(true);
    expect(timingSafeEqual(first, third)).toBe(false);
    expect(timingSafeEqual(first, new Uint8Array([1, 2]))).toBe(false);
  });
});

describe("sha256Base64Url", () => {
  it("hashes deterministically", async () => {
    const first = await sha256Base64Url("oxymind");
    const second = await sha256Base64Url("oxymind");
    const other = await sha256Base64Url("oxymind2");

    expect(first).toBe(second);
    expect(first).not.toBe(other);
  });
});

describe("password hashing", () => {
  it("verifies the correct password", async () => {
    const password = "correct horse battery staple";
    const hash = await hashPassword(password);

    expect(hash.iterations).toBeGreaterThanOrEqual(10_000);
    expect(
      await verifyPassword(password, hash.salt, hash.hash, hash.iterations),
    ).toBe(true);
  });

  it("rejects the wrong password and malformed data", async () => {
    const hash = await hashPassword("secret-password");

    expect(
      await verifyPassword("wrong-password", hash.salt, hash.hash, hash.iterations),
    ).toBe(false);
    expect(await verifyPassword("secret-password", "nope", hash.hash, hash.iterations)).toBe(false);
  });

  it("uses a fresh salt every time", async () => {
    const first = await hashPassword("same-password");
    const second = await hashPassword("same-password");

    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
  });
});
