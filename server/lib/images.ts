export const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

function startsWith(
  bytes: Uint8Array,
  offset: number,
  signature: number[],
): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every(
    (value, index) => bytes[offset + index] === value,
  );
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(
    ...bytes.slice(offset, offset + length),
  );
}

export function matchesImageSignature(
  buffer: ArrayBuffer,
  mime: string,
): boolean {
  const bytes = new Uint8Array(buffer);

  switch (mime) {
    case "image/png":
      return startsWith(bytes, 0, [
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
    case "image/jpeg":
      return startsWith(bytes, 0, [0xff, 0xd8, 0xff]);
    case "image/gif":
      return (
        ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a"
      );
    case "image/webp":
      return (
        ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP"
      );
    default:
      return false;
  }
}
