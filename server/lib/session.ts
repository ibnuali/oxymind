import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppContext, AuthUser } from "../env";
import { randomToken, sha256Base64Url } from "./crypto";
import { newId } from "./ids";

export const SESSION_COOKIE = "oxymind_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function isSecure(context: Context<AppContext>): boolean {
  return new URL(context.req.url).protocol === "https:";
}

export interface PreparedSession {
  token: string;
  expiresAt: number;
  statement: D1PreparedStatement;
}

export async function prepareSession(
  context: Context<AppContext>,
  userId: string,
): Promise<PreparedSession> {
  const token = randomToken(32);
  const tokenHash = await sha256Base64Url(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  const statement = context.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, user_agent, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).bind(
    newId("session"),
    userId,
    tokenHash,
    (context.req.header("user-agent") ?? "").slice(0, 300) || null,
    now,
    expiresAt,
  );

  return { token, expiresAt, statement };
}

export function applySessionCookie(
  context: Context<AppContext>,
  token: string,
  expiresAt: number,
): void {
  setCookie(context, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)),
    secure: isSecure(context),
  });
}

export async function createSession(
  context: Context<AppContext>,
  userId: string,
): Promise<void> {
  const prepared = await prepareSession(context, userId);
  await prepared.statement.run();
  applySessionCookie(context, prepared.token, prepared.expiresAt);
}

export async function getSessionUser(
  context: Context<AppContext>,
): Promise<AuthUser | null> {
  const token = getCookie(context, SESSION_COOKIE);
  if (!token) return null;

  const tokenHash = await sha256Base64Url(token);
  const row = await context.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.created_at AS createdAt
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(tokenHash, Date.now())
    .first<AuthUser>();

  return row ?? null;
}

export async function destroySession(
  context: Context<AppContext>,
): Promise<void> {
  const token = getCookie(context, SESSION_COOKIE);
  if (token) {
    const tokenHash = await sha256Base64Url(token);
    await context.env.DB.prepare(
      "DELETE FROM sessions WHERE token_hash = ?",
    )
      .bind(tokenHash)
      .run();
  }

  clearSessionCookie(context);
}

export function clearSessionCookie(context: Context<AppContext>): void {
  deleteCookie(context, SESSION_COOKIE, { path: "/" });
}
