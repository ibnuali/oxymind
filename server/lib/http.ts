import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ZodType } from "zod";
import type { AppContext } from "../env";

export type ApiStatus = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 502 | 503 | 504;

export class ApiError extends Error {
  readonly status: ApiStatus;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    status: ApiStatus,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const MAX_BODY_BYTES = 1_000_000;

export async function parseBody<T>(
  context: Context<AppContext>,
  schema: ZodType<T>,
): Promise<T> {
  const reader = context.req.raw.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (reader)
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY_BYTES) {
          await reader.cancel();
          throw new ApiError(
            413,
            "PAYLOAD_TOO_LARGE",
            "Request body exceeds 1,000,000 UTF-8 bytes",
          );
        }
        chunks.push(value);
      }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "INVALID_BODY", "Request body could not be read");
  } finally {
    reader?.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(
      bytes,
    );
  } catch {
    throw new ApiError(400, "INVALID_BODY", "Request body must use UTF-8");
  }

  let body: unknown;
  try {
    body = text.length === 0 ? {} : JSON.parse(text);
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request body must be valid JSON");
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid request body", {
      issues: result.error.issues,
    });
  }

  return result.data;
}

export function apiErrorResponse(
  context: Context<AppContext>,
  error: unknown,
): Response {
  if (error instanceof ApiError) {
    return context.json(
      {
        ...(error.status === 409
          ? { version: (error.details as { version?: number })?.version }
          : {}),
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      },
      error.status,
    );
  }

  if (error instanceof HTTPException) {
    return context.json(
      {
        error: {
          code: "HTTP_ERROR",
          message: error.message,
        },
      },
      error.status,
    );
  }

  console.error(error);
  return context.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "Unexpected error",
      },
    },
    500,
  );
}
