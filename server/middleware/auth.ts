import type { MiddlewareHandler } from "hono";
import type { AppContext } from "../env";
import { ApiError } from "../lib/http";
import { getSessionUser } from "../lib/session";

export const requireUser: MiddlewareHandler<AppContext> = async (
  context,
  next,
) => {
  const user = await getSessionUser(context);
  if (!user) {
    throw new ApiError(401, "UNAUTHORIZED", "Sign in to continue");
  }

  context.set("user", user);
  await next();
};
