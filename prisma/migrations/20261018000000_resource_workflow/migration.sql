PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE new_series (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  poster TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO new_series (id,name,description,poster,category,sort_order,tags,created_at,updated_at)
  SELECT id,name,description,poster,category,sort_order,tags,created_at,updated_at FROM series;
DROP TABLE series;
ALTER TABLE new_series RENAME TO series;
CREATE INDEX series_sort_order_idx ON series(sort_order);

CREATE TABLE new_videos (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT NOT NULL,
  episode TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '',
  object_key TEXT NOT NULL DEFAULT '',
  subtitle_key TEXT NOT NULL DEFAULT '',
  poster TEXT NOT NULL DEFAULT '',
  external_url TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  published_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  series_id TEXT,
  FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO new_videos (id,title,episode,duration,object_key,subtitle_key,poster,external_url,tags,published_at,series_id)
SELECT id, COALESCE(json_extract(payload,'$.title'),id),
  COALESCE(json_extract(payload,'$.episode'),''), COALESCE(json_extract(payload,'$.duration'),''),
  COALESCE(json_extract(payload,'$.objectKey'),''), COALESCE(json_extract(payload,'$.subtitleKey'),''),
  COALESCE(json_extract(payload,'$.poster'),''), COALESCE(json_extract(payload,'$.externalUrl'),''),
  CASE WHEN json_type(payload,'$.tags')='array' THEN json_extract(payload,'$.tags') ELSE '[]' END,
  COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(payload,'$.publishedAt')),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  series_id FROM videos;
DROP TABLE videos;
ALTER TABLE new_videos RENAME TO videos;
CREATE INDEX videos_series_id_idx ON videos(series_id);
CREATE INDEX videos_published_at_idx ON videos(published_at);

-- Match Prisma's database foreign-key mode while preserving existing sessions.
CREATE TABLE new_sessions (
  token TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires BIGINT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO new_sessions SELECT token,user_id,expires FROM sessions;
DROP TABLE sessions;
ALTER TABLE new_sessions RENAME TO sessions;
CREATE INDEX sessions_user_id_idx ON sessions(user_id);
CREATE INDEX sessions_expires_idx ON sessions(expires);

ALTER TABLE projects RENAME TO _legacy_projects;
-- Old projects had no creator. Keep that provenance explicit, without
-- attributing them to a real member or making this account able to sign in.
INSERT INTO users (id,email,name,password,role,created_at)
SELECT 'legacy-project-owner','legacy-projects@migration.invalid','历史项目迁移','!disabled-migration-owner','guest',CAST(strftime('%s','now') AS INTEGER)*1000
WHERE EXISTS (SELECT 1 FROM _legacy_projects);

CREATE TABLE projects (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'in_progress',
  created_by TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX idx_projects_status ON projects(status);
CREATE INDEX idx_projects_creator ON projects(created_by);
WITH legacy AS (SELECT *,ROW_NUMBER() OVER (ORDER BY id) AS new_id FROM _legacy_projects)
INSERT INTO projects (id,title,description,status,created_by,created_at,updated_at)
SELECT new_id,COALESCE(json_extract(payload,'$.title'),id) ||
  CASE WHEN COALESCE(json_extract(payload,'$.episode'),'')<>'' THEN ' · ' || json_extract(payload,'$.episode') ELSE '' END,
  json_extract(payload,'$.description'),
  CASE WHEN json_extract(payload,'$.status')='completed' THEN 'completed' ELSE 'in_progress' END,
  'legacy-project-owner',
  COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(payload,'$.updatedAt')),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(payload,'$.updatedAt')),strftime('%Y-%m-%dT%H:%M:%fZ','now'))
FROM legacy;

CREATE TABLE tasks (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('translation','timing','proofreading','encoding')),
  user_id TEXT,
  start_ms BIGINT,
  end_ms BIGINT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','submitted','done')),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (start_ms IS NULL OR end_ms IS NULL OR end_ms>start_ms)
);
CREATE INDEX idx_tasks_project ON tasks(project_id);
CREATE INDEX idx_tasks_user ON tasks(user_id);
CREATE INDEX idx_tasks_project_stage ON tasks(project_id,stage);
CREATE INDEX idx_tasks_project_time ON tasks(project_id,start_ms,end_ms);
CREATE INDEX idx_tasks_project_status ON tasks(project_id,status);

-- The old aggregate stages contain no time ranges or reliable assignees.
-- Migrate four unassigned whole-video tasks, preserving completion states.
WITH legacy AS (SELECT *,ROW_NUMBER() OVER (ORDER BY id) AS new_id FROM _legacy_projects),
  stages(stage,label,ordinal) AS (VALUES ('translation','翻译',0),('timing','时轴',1),('proofreading','校对',2),('encoding','压制',3)),
  expanded AS (
    SELECT legacy.new_id,legacy.payload,stages.*,
      (SELECT json_extract(value,'$.progress') FROM json_each(legacy.payload,'$.stages')
       WHERE json_extract(value,'$.name')=stages.label LIMIT 1) AS old_progress
    FROM legacy CROSS JOIN stages
  )
INSERT INTO tasks (project_id,stage,status,created_at,updated_at)
SELECT new_id,stage,
  CASE WHEN json_extract(payload,'$.status')='completed' OR old_progress>=100 THEN 'done'
       WHEN old_progress>0 THEN 'in_progress'
       WHEN old_progress IS NULL AND ((stage='translation' AND json_extract(payload,'$.status') IN ('timing','reviewing')) OR (stage='timing' AND json_extract(payload,'$.status')='reviewing')) THEN 'done'
       WHEN old_progress IS NULL AND ((stage='translation' AND json_extract(payload,'$.status')='translating') OR (stage='timing' AND json_extract(payload,'$.status')='timing') OR (stage='proofreading' AND json_extract(payload,'$.status')='reviewing')) THEN 'in_progress'
       ELSE 'pending' END,
  COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(payload,'$.updatedAt')),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  COALESCE(strftime('%Y-%m-%dT%H:%M:%fZ',json_extract(payload,'$.updatedAt')),strftime('%Y-%m-%dT%H:%M:%fZ','now'))
FROM expanded ORDER BY new_id,ordinal;

CREATE TABLE task_dependencies (
  task_id INTEGER NOT NULL,
  depends_on_task_id INTEGER NOT NULL,
  PRIMARY KEY (task_id,depends_on_task_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (depends_on_task_id) REFERENCES tasks(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CHECK (task_id<>depends_on_task_id)
);
CREATE INDEX idx_task_dependencies_upstream ON task_dependencies(depends_on_task_id);
INSERT INTO task_dependencies (task_id,depends_on_task_id)
SELECT downstream.id,upstream.id FROM tasks downstream JOIN tasks upstream
  ON downstream.project_id=upstream.project_id AND
  ((downstream.stage='timing' AND upstream.stage='translation') OR
   (downstream.stage='proofreading' AND upstream.stage='timing') OR
   (downstream.stage='encoding' AND upstream.stage='proofreading'));

CREATE TABLE task_files (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  uploaded_by TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version>0),
  original_name TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes>=0),
  mime_type TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX task_files_storage_key_key ON task_files(storage_key);
CREATE UNIQUE INDEX task_files_task_id_version_key ON task_files(task_id,version);
CREATE INDEX idx_task_files_task_created ON task_files(task_id,created_at DESC);
CREATE INDEX idx_task_files_uploader ON task_files(uploaded_by);
DROP TABLE _legacy_projects;

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
