export async function first<T>(
  db: D1Database,
  sql: string,
  ...bindings: unknown[]
): Promise<T | null> {
  const row = await db.prepare(sql).bind(...bindings).first<T>();
  return row ?? null;
}

export async function all<T>(
  db: D1Database,
  sql: string,
  ...bindings: unknown[]
): Promise<T[]> {
  const result = await db.prepare(sql).bind(...bindings).all<T>();
  return result.results ?? [];
}

export function run(
  db: D1Database,
  sql: string,
  ...bindings: unknown[]
): Promise<D1Result> {
  return db.prepare(sql).bind(...bindings).run();
}
