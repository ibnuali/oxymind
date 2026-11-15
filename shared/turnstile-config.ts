export function readTurnstileConfig(env: {
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}): { siteKey: string | undefined; secretKey: string | undefined } {
  const siteKey = env.TURNSTILE_SITE_KEY?.trim() || undefined;
  const secretKey = env.TURNSTILE_SECRET_KEY?.trim() || undefined;
  if (Boolean(siteKey) !== Boolean(secretKey)) {
    throw new Error(
      "TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must both be set or both be empty.",
    );
  }
  return { siteKey, secretKey };
}
