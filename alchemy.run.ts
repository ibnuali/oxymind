import * as Alchemy from "alchemy";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { readAiConfig } from "./shared/ai-config";
import { readTurnstileConfig } from "./shared/turnstile-config";

const aiConfig = readAiConfig(process.env);

const useLocalState =
  process.env.ALCHEMY_LOCAL_STATE === "1" ||
  process.env.ALCHEMY_STAGE?.startsWith("dev") === true;

const { siteKey: turnstileSiteKey, secretKey: turnstileSecretKey } =
  readTurnstileConfig(process.env);

export default Alchemy.Stack(
  "Oxymind",
  {
    providers: Cloudflare.providers(),
    state: useLocalState ? Alchemy.localState() : Cloudflare.state(),
  },
  Effect.gen(function* () {
    const db = yield* Cloudflare.D1.Database("OxymindDb", {
      migrations: "./migrations",
      primaryLocationHint: "apac",
    });

    const bucket = yield* Cloudflare.R2.Bucket("OxymindAssets", {
      locationHint: "apac",
    });

    const sessionSecret = yield* Alchemy.makeRandom("SessionSecret");

    const app = yield* Cloudflare.Worker("Oxymind", {
      main: "./server/index.ts",
      domain: {
        name: "oxy.ibnua.li",
        zoneName: "ibnua.li",
      },
      assets: {
        directory: "./dist/client",
        runWorkerFirst: ["/api/*"],
        notFoundHandling: "single-page-application",
      },
      env: {
        AI_ENABLED: aiConfig.enabled ? "true" : "false",
        AI_MODEL: aiConfig.model,
        ...(aiConfig.enabled ? { AI: Cloudflare.Workers.AI() } : {}),
        DB: db,
        BUCKET: bucket,
        SESSION_SECRET: sessionSecret,
        ...(turnstileSiteKey
          ? { TURNSTILE_SITE_KEY: turnstileSiteKey }
          : {}),
        ...(turnstileSecretKey
          ? { TURNSTILE_SECRET_KEY: Redacted.make(turnstileSecretKey) }
          : {}),
      },
      compatibility: { date: "2026-11-01" },
      dev: { port: 1337, strictPort: true },
      crons: ["0 3 * * *"],
    });

    return { url: app.url };
  }),
);
