import {
  fromBase64Url,
  randomBytes,
  timingSafeEqual,
  toBase64Url,
} from "./crypto";

const DEFAULT_ITERATIONS = 100_000;
const MIN_ITERATIONS = 10_000;
const MAX_ITERATIONS = 200_000;
const KEY_LENGTH = 256;

export interface PasswordHash {
  hash: string;
  salt: string;
  iterations: number;
}

async function derive(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    key,
    KEY_LENGTH,
  );

  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<PasswordHash> {
  const salt = randomBytes(16);
  const derived = await derive(password, salt, DEFAULT_ITERATIONS);

  return {
    hash: toBase64Url(derived),
    salt: toBase64Url(salt),
    iterations: DEFAULT_ITERATIONS,
  };
}

export async function verifyPassword(
  password: string,
  salt: string,
  hash: string,
  iterations: number,
): Promise<boolean> {
  try {
    const safeIterations = Math.min(
      MAX_ITERATIONS,
      Math.max(MIN_ITERATIONS, iterations),
    );
    const derived = await derive(
      password,
      fromBase64Url(salt),
      safeIterations,
    );
    return timingSafeEqual(derived, fromBase64Url(hash));
  } catch {
    return false;
  }
}
