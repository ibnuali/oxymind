import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ZodType } from "zod";
import type { AppContext } from "../env";

export type ApiStatus = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500;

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

const MAX_BODY_BYTES = 1_000_000;

export async function parseBody<T>(
  context: Context<AppContext>,
  schema: ZodType<T>,
): Promise<T> {
  let text: string;
  try {
    text = await context.req.text();
  } catch {
    throw new ApiError(400, "INVALID_BODY", "Request body could not be read");
  }

  if (text.length > MAX_BODY_BYTES) {
    throw new ApiError(
      413,
      "PAYLOAD_TOO_LARGE",
      "Request body must be under 1 MB",
    );
  }

  let body: unknown;
  try {
    body = text.length === 0 ? {} : JSON.parse(text);
  } catch {
    throw new ApiError(
      400,
      "INVALID_JSON",
      "Request body must be valid JSON",
    );
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Invalid request body",
      { issues: result.error.issues },
    );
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
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined
            ? {}
            : { details: error.details }),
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
