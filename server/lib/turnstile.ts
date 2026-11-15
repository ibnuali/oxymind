import type { Context } from "hono";
import type { AppContext, AppEnv } from "../env";
import { ApiError } from "./http";
import { clientIp } from "./request";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

interface SiteVerifyResponse {
  success?: boolean;
  "error-codes"?: string[];
}

function secret(env: AppEnv): string | null {
  return env.TURNSTILE_SECRET_KEY?.trim() || null;
}

export function turnstileSiteKey(env: AppEnv): string | null {
  const siteKey = env.TURNSTILE_SITE_KEY?.trim();
  return siteKey && secret(env) ? siteKey : null;
}

export async function verifyTurnstile(
  context: Context<AppContext>,
  token: string | undefined,
): Promise<void> {
  const key = secret(context.env);
  if (!key) return;

  if (!token) {
    throw new ApiError(
      400,
      "CAPTCHA_REQUIRED",
      "Please complete the verification challenge",
    );
  }

  let result: SiteVerifyResponse;
  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({
        secret: key,
        response: token,
        remoteip: clientIp(context),
      }),
    });
    result = (await response.json()) as SiteVerifyResponse;
  } catch {
    throw new ApiError(
      500,
      "CAPTCHA_UNAVAILABLE",
      "The verification service is unavailable. Try again.",
    );
  }

  if (!result.success) {
    throw new ApiError(
      400,
      "CAPTCHA_FAILED",
      "Verification failed. Please try again.",
    );
  }
}
