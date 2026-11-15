import type { Context } from "hono";
import type { AppContext } from "../env";

export function clientIp(context: Context<AppContext>): string {
  return (
    context.req.header("cf-connecting-ip") ??
    context.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
    "local"
  );
}
