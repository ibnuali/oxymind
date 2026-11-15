import { Hono } from "hono";
import type { AppContext, AuthUser } from "../env";
import { ApiError, parseBody } from "../lib/http";
import { newId } from "../lib/ids";
import { insertMapStatement } from "../lib/maps";
import { hashPassword, verifyPassword } from "../lib/password";
import {
  applySessionCookie,
  createSession,
  destroySession,
  prepareSession,
} from "../lib/session";
import { loginSchema, registerSchema } from "../lib/validate";
import { createDocFromTemplate } from "../../shared/templates";
import { first, run } from "../lib/db";
import { sha256Base64Url } from "../lib/crypto";
import { clientIp } from "../lib/request";
import { turnstileSiteKey, verifyTurnstile } from "../lib/turnstile";
import { requireUser } from "../middleware/auth";

const MAX_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
  created_at: number;
}

function publicUser(user: {
  id: string;
  email: string;
  name: string;
  created_at: number;
}): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.created_at,
  };
}

const auth = new Hono<AppContext>();

auth.get("/config", (context) => {
  return context.json({
    turnstileSiteKey: turnstileSiteKey(context.env),
  });
});

auth.post("/register", async (context) => {
  const data = await parseBody(context, registerSchema);
  await verifyTurnstile(context, data.turnstileToken);

  const email = data.email.trim().toLowerCase();
  const name = data.name.trim();

  const existing = await first<{ id: string }>(
    context.env.DB,
    "SELECT id FROM users WHERE email = ?",
    email,
  );

  if (existing) {
    throw new ApiError(
      409,
      "EMAIL_TAKEN",
      "An account with that email already exists",
    );
  }

  const password = await hashPassword(data.password);
  const now = Date.now();
  const userId = newId("user");
  const mapId = newId("map");
  const doc = createDocFromTemplate("welcome", mapId);
  const session = await prepareSession(context, userId);

  const userStatement = context.env.DB.prepare(
    `INSERT INTO users (
      id, email, name, password_hash, password_salt, password_iterations, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    userId,
    email,
    name,
    password.hash,
    password.salt,
    password.iterations,
    now,
  );

  try {
    await context.env.DB.batch([
      userStatement,
      insertMapStatement(context.env.DB, {
        id: mapId,
        ownerId: userId,
        doc,
        now,
      }),
      session.statement,
    ]);
  } catch (error) {
    if (String(error).includes("UNIQUE")) {
      throw new ApiError(
        409,
        "EMAIL_TAKEN",
        "An account with that email already exists",
      );
    }
    throw error;
  }

  applySessionCookie(context, session.token, session.expiresAt);

  return context.json(
    { user: publicUser({ id: userId, email, name, created_at: now }) },
    201,
  );
});

auth.post("/login", async (context) => {
  const data = await parseBody(context, loginSchema);
  await verifyTurnstile(context, data.turnstileToken);

  const email = data.email.trim().toLowerCase();
  const identifier = await sha256Base64Url(
    `${email}|${clientIp(context)}`,
  );
  const since = Date.now() - ATTEMPT_WINDOW_MS;

  const attempts = await first<{ count: number }>(
    context.env.DB,
    `SELECT COUNT(*) AS count FROM login_attempts
     WHERE identifier = ? AND created_at > ?`,
    identifier,
    since,
  );

  if ((attempts?.count ?? 0) >= MAX_ATTEMPTS) {
    throw new ApiError(
      429,
      "TOO_MANY_ATTEMPTS",
      "Too many sign-in attempts. Try again in a few minutes.",
    );
  }

  const user = await first<UserRow>(
    context.env.DB,
    "SELECT * FROM users WHERE email = ?",
    email,
  );

  const valid =
    user !== null &&
    (await verifyPassword(
      data.password,
      user.password_salt,
      user.password_hash,
      user.password_iterations,
    ));

  if (!user || !valid) {
    await context.env.DB.batch([
      context.env.DB.prepare(
        "INSERT INTO login_attempts (identifier, created_at) VALUES (?, ?)",
      ).bind(identifier, Date.now()),
      context.env.DB.prepare(
        "DELETE FROM login_attempts WHERE created_at < ?",
      ).bind(Date.now() - 24 * 60 * 60 * 1000),
    ]);

    throw new ApiError(
      401,
      "INVALID_CREDENTIALS",
      "Email or password is incorrect",
    );
  }

  await run(
    context.env.DB,
    "DELETE FROM login_attempts WHERE identifier = ?",
    identifier,
  );
  await createSession(context, user.id);

  return context.json({ user: publicUser(user) });
});

auth.post("/logout", async (context) => {
  await destroySession(context);
  return context.body(null, 204);
});

auth.get("/me", requireUser, (context) => {
  return context.json({ user: context.get("user") });
});

export default auth;
