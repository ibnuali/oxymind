CREATE TABLE map_versions (
 id TEXT PRIMARY KEY,
 map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
 source_version INTEGER NOT NULL,
 title TEXT NOT NULL,
 doc TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 reason TEXT NOT NULL CHECK (reason IN ('autosave','rename','restore')),
 UNIQUE(map_id, source_version)
);
CREATE INDEX idx_map_versions_recent ON map_versions(map_id, created_at DESC, id);
