import { Hono } from "hono";
import { z } from "zod";
import { AI_LIMITS, validAiForest, type AiRequest } from "../../shared/ai";
import { jsonByteLength } from "../../shared/validation";
import type { Doc } from "../../shared/doc";
import { findTopic } from "../../shared/tree";
import type { AppContext, AppEnv } from "../env";
import { requireUser } from "../middleware/auth";
import { ApiError, parseBody } from "../lib/http";
import { abortable, type AiProvider } from "../lib/ai/provider";
import { parseAiProposal } from "../lib/ai/proposal";
import {
  aiRemaining,
  releaseAiAttempt,
  reserveAiAttempt,
} from "../lib/ai/usage";
import { AI_MODEL, isAiModel, WorkersAiProvider } from "../lib/ai/workersAi";
export function aiConfigured(env: AppEnv): boolean {
  return env.AI_ENABLED === "true" && !!env.AI && isAiModel(env.AI_MODEL);
}
function parseInput(raw: unknown): AiRequest {
  const invalid = () => {
    throw new ApiError(400, "INVALID_AI_INPUT", "Invalid AI request");
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return invalid();
  const r = raw as Record<string, unknown>;
  if (
    typeof r.prompt !== "string" ||
    !r.prompt.trim() ||
    r.prompt.length > AI_LIMITS.prompt
  )
    return invalid();
  const expected =
    r.mode === "generate"
      ? ["mode", "prompt"]
      : r.mode === "expand"
        ? ["mode", "prompt", "mapId", "sheetId", "topicId", "context"]
        : [];
  if (
    !expected.length ||
    Object.keys(r).length !== expected.length ||
    expected.some((k) => !Object.hasOwn(r, k))
  )
    return invalid();
  if (r.mode === "expand") {
    // Context inherits editor limits, not the smaller AI output limits; byte cap applies before recursion.
    if (jsonByteLength(r.context) > AI_LIMITS.contextBytes)
      throw new ApiError(
        413,
        "AI_CONTEXT_TOO_LARGE",
        "Selected text exceeds 20,000 UTF-8 bytes",
      );
    if (
      ![r.mapId, r.sheetId, r.topicId].every(
        (x) => typeof x === "string" && x.length > 0,
      ) ||
      !validAiForest([r.context], 5000, 64, 20_000, 0)
    )
      return invalid();
  }
  return raw as AiRequest;
}
export function createAiRoutes(
  options: { provider?: (env: AppEnv) => AiProvider; timeoutMs?: number } = {},
) {
  const app = new Hono<AppContext>();
  app.use("*", requireUser);
  app.get("/status", async (c) =>
    c.json({
      enabled: aiConfigured(c.env),
      remainingToday: await aiRemaining(c.env.DB, c.get("user").id, Date.now()),
    }),
  );
  app.post("/proposals", async (c) => {
    if (!aiConfigured(c.env))
      throw new ApiError(
        503,
        "AI_DISABLED",
        "AI is unavailable. You can keep editing normally.",
      );
    const input = parseInput(await parseBody(c, z.unknown()));
    const userId = c.get("user").id;
    if (input.mode === "expand") {
      const map = await c.env.DB.prepare(
        "SELECT doc FROM maps WHERE id=? AND owner_id=? AND trashed_at IS NULL",
      )
        .bind(input.mapId, userId)
        .first<{ doc: string }>();
      const sheet = map
        ? (JSON.parse(map.doc) as Doc).sheets.find(
            (s) => s.id === input.sheetId,
          )
        : undefined;
      if (!sheet || !findTopic(sheet.root, input.topicId))
        throw new ApiError(404, "NOT_FOUND", "Map or topic is unavailable");
    }
    const requestId = crypto.randomUUID(),
      started = Date.now();
    const { remainingToday } = await reserveAiAttempt(
      c.env.DB,
      userId,
      requestId,
      started,
    );
    const controller = new AbortController();
    const cancel = () => controller.abort();
    c.req.raw.signal.addEventListener("abort", cancel, { once: true });
    if (c.req.raw.signal.aborted) cancel();
    const timer = setTimeout(cancel, options.timeoutMs ?? AI_LIMITS.timeoutMs);
    try {
      const provider =
        options.provider?.(c.env) ?? new WorkersAiProvider(c.env.AI!, AI_MODEL);
      const raw = await abortable(
        provider.generate(input, controller.signal),
        controller.signal,
      );
      const proposal = parseAiProposal(raw, input.mode);
      return c.json({ requestId, proposal, remainingToday });
    } catch {
      // Never include provider exceptions, raw bodies, prompts or context in errors/logs.
      throw controller.signal.aborted
        ? new ApiError(
            504,
            "AI_TIMEOUT",
            "AI request ended. Generate again to retry; this attempt was counted.",
          )
        : new ApiError(
            502,
            "AI_PROVIDER_ERROR",
            "AI could not produce a valid proposal. This attempt was counted.",
          );
    } finally {
      clearTimeout(timer);
      c.req.raw.signal.removeEventListener("abort", cancel);
      await releaseAiAttempt(c.env.DB, userId, requestId);
    }
  });
  return app;
}
export default createAiRoutes();
