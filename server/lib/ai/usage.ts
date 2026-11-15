import { AI_LIMITS } from "../../../shared/ai";
import { ApiError } from "../http";
export const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);
export async function aiRemaining(
  db: D1Database,
  userId: string,
  now: number,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT MIN(20-COALESCE((SELECT attempts FROM ai_usage WHERE scope=? AND day_utc=?),0),200-COALESCE((SELECT attempts FROM ai_usage WHERE scope='global' AND day_utc=?),0)) AS remaining`,
    )
    .bind(`user:${userId}`, utcDay(now), utcDay(now))
    .first<{ remaining: number }>();
  return Math.max(0, row?.remaining ?? 0);
}
export async function reserveAiAttempt(
  db: D1Database,
  userId: string,
  requestId: string,
  now: number,
): Promise<{ remainingToday: number }> {
  const day = utcDay(now),
    scope = `user:${userId}`;
  // D1 batch is transactional and serialized. A failed conditional lease never authorizes either increment.
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO ai_leases (user_id,request_id,expires_at)
   SELECT ?,?,? WHERE
    COALESCE((SELECT attempts FROM ai_usage WHERE scope=? AND day_utc=?),0)<20 AND
    COALESCE((SELECT attempts FROM ai_usage WHERE scope='global' AND day_utc=?),0)<200
   ON CONFLICT(user_id) DO UPDATE SET request_id=excluded.request_id,expires_at=excluded.expires_at
   WHERE ai_leases.expires_at<=?`,
      )
      .bind(userId, requestId, now + AI_LIMITS.leaseMs, scope, day, day, now),
    ...[scope, "global"].map((s) =>
      db
        .prepare(
          `INSERT INTO ai_usage(scope,day_utc,attempts)
   SELECT ?,?,1 WHERE changes()=1 AND EXISTS (SELECT 1 FROM ai_leases WHERE user_id=? AND request_id=?)
   ON CONFLICT(scope,day_utc) DO UPDATE SET attempts=attempts+1`,
        )
        .bind(s, day, userId, requestId),
    ),
    db
      .prepare(
        `SELECT MIN(20-COALESCE((SELECT attempts FROM ai_usage WHERE scope=? AND day_utc=?),0),200-COALESCE((SELECT attempts FROM ai_usage WHERE scope='global' AND day_utc=?),0)) AS remaining`,
      )
      .bind(scope, day, day),
  ]);
  if (results[0]?.meta.changes !== 1)
    throw new ApiError(
      429,
      "AI_QUOTA",
      "AI daily allowance reached or another request is active",
    );
  return {
    remainingToday: Math.max(
      0,
      (results[3]?.results[0] as { remaining: number }).remaining,
    ),
  };
}
export async function releaseAiAttempt(
  db: D1Database,
  userId: string,
  requestId: string,
): Promise<void> {
  await db
    .prepare("DELETE FROM ai_leases WHERE user_id=? AND request_id=?")
    .bind(userId, requestId)
    .run();
}
