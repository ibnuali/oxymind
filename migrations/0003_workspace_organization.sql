CREATE TABLE folders (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 normalized_name TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 UNIQUE(owner_id, normalized_name)
);
CREATE TABLE tags (
 id TEXT PRIMARY KEY,
 owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 normalized_name TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 UNIQUE(owner_id, normalized_name)
);
ALTER TABLE maps ADD COLUMN folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL;
CREATE TABLE map_tags (
 map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
 tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
 PRIMARY KEY(map_id, tag_id)
);
CREATE INDEX maps_owner_folder_trash ON maps(owner_id, folder_id, trashed_at);
CREATE INDEX map_tags_reverse ON map_tags(tag_id, map_id);
