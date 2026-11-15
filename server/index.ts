import aiRoutes from "./routes/ai";
import folders from "./routes/folders";
import tags from "./routes/tags";
import versionRoutes from "./routes/versions";
import { Hono } from "hono";
import type { AppContext, AppEnv } from "./env";
import { ApiError, apiErrorResponse } from "./lib/http";
import { runMaintenance } from "./lib/maintenance";
import authRoutes from "./routes/auth";
import fileRoutes from "./routes/files";
import mapRoutes from "./routes/maps";
import shareRoutes from "./routes/share";

const app = new Hono<AppContext>();

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function isLocalHost(host: string): boolean {
  return host.startsWith("localhost") || host.startsWith("127.0.0.1");
}

app.use("*", async (context, next) => {
  await next();
  context.header("X-Content-Type-Options", "nosniff");
  context.header("Referrer-Policy", "strict-origin-when-cross-origin");
  context.header("X-Frame-Options", "DENY");
});

app.use("/api/*", async (context, next) => {
  if (!SAFE_METHODS.has(context.req.method)) {
    const origin = context.req.header("origin");
    if (origin) {
      let originHost = "";
      try {
        originHost = new URL(origin).host;
      } catch {
        throw new ApiError(403, "INVALID_ORIGIN", "Invalid request origin");
      }

      const requestHost = new URL(context.req.url).host;
      const sameHost = originHost === requestHost;
      const localPair = isLocalHost(originHost) && isLocalHost(requestHost);

      if (!sameHost && !localPair) {
        throw new ApiError(
          403,
          "INVALID_ORIGIN",
          "Cross-origin requests are not allowed",
        );
      }
    }
  }

  await next();
});

app.get("/api/health", (context) =>
  context.json({ ok: true, service: "oxymind" }),
);

app.route("/api/ai", aiRoutes);
app.route("/api/folders", folders);
app.route("/api/tags", tags);
app.route("/api/auth", authRoutes);
app.route("/api/maps", versionRoutes);
app.route("/api/maps", mapRoutes);
app.route("/api/files", fileRoutes);
app.route("/api/share", shareRoutes);

app.notFound((context) =>
  context.json(
    { error: { code: "NOT_FOUND", message: "Route not found" } },
    404,
  ),
);

app.onError((error, context) => apiErrorResponse(context, error));

export async function scheduled(
  _controller: ScheduledController,
  env: AppEnv,
  context: ExecutionContext,
): Promise<void> {
  context.waitUntil(runMaintenance(env));
}

export default Object.assign(app, { scheduled });
