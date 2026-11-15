import { describe, expect, it } from "vitest";
import { matchesImageSignature } from "../../server/lib/images";

function buffer(bytes: number[]): ArrayBuffer {
  const data = new Uint8Array(bytes);
  return data.buffer.slice(
    data.byteOffset,
    data.byteOffset + data.byteLength,
  ) as ArrayBuffer;
}

describe("matchesImageSignature", () => {
  it("accepts a PNG signature", () => {
    expect(
      matchesImageSignature(
        buffer([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]),
        "image/png",
      ),
    ).toBe(true);
  });

  it("accepts JPEG, GIF, and WebP signatures", () => {
    expect(
      matchesImageSignature(buffer([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"),
    ).toBe(true);
    expect(
      matchesImageSignature(buffer([...Buffer.from("GIF89a")]), "image/gif"),
    ).toBe(true);

    const webp = new Uint8Array(16);
    webp.set(Buffer.from("RIFF"), 0);
    webp.set(Buffer.from("WEBP"), 8);
    expect(
      matchesImageSignature(
        webp.buffer.slice(0, webp.byteLength) as ArrayBuffer,
        "image/webp",
      ),
    ).toBe(true);
  });

  it("rejects mismatched and unsupported content", () => {
    expect(
      matchesImageSignature(buffer([0xff, 0xd8, 0xff]), "image/png"),
    ).toBe(false);
    expect(
      matchesImageSignature(buffer([0x89, 0x50, 0x4e, 0x47]), "image/gif"),
    ).toBe(false);
    expect(matchesImageSignature(buffer([1, 2, 3]), "image/svg+xml")).toBe(
      false,
    );
  });
});
