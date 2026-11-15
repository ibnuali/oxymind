CREATE TABLE ai_usage (
 scope TEXT NOT NULL,
 day_utc TEXT NOT NULL,
 attempts INTEGER NOT NULL CHECK (attempts >= 0),
 PRIMARY KEY (scope, day_utc)
);
CREATE TABLE ai_leases (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 request_id TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX ai_usage_day ON ai_usage(day_utc);
CREATE INDEX ai_leases_expiry ON ai_leases(expires_at);
