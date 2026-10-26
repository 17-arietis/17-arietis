PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE _project_participation_sequence AS SELECT name,seq FROM sqlite_sequence WHERE name IN ('projects','tasks');

CREATE TABLE new_projects (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  duration_ms BIGINT CHECK (duration_ms IS NULL OR (duration_ms > 0 AND duration_ms <= 9007199254740991)),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','paused','completed','cancelled')),
  created_by TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO new_projects (id,title,description,status,created_by,created_at,updated_at)
  SELECT id,title,description,status,created_by,created_at,updated_at FROM projects;
DROP TABLE projects;
ALTER TABLE new_projects RENAME TO projects;
CREATE INDEX idx_projects_status ON projects(status);
CREATE INDEX idx_projects_creator ON projects(created_by);

CREATE TABLE new_tasks (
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
  CHECK ((start_ms IS NULL AND end_ms IS NULL) OR
    (start_ms IS NOT NULL AND end_ms IS NOT NULL AND start_ms >= 0 AND end_ms > start_ms AND end_ms <= 9007199254740991))
);
INSERT INTO new_tasks SELECT id,project_id,stage,user_id,start_ms,end_ms,status,created_at,updated_at FROM tasks;
DROP TABLE tasks;
ALTER TABLE new_tasks RENAME TO tasks;
UPDATE sqlite_sequence SET seq = MAX(seq, COALESCE((SELECT seq FROM _project_participation_sequence s WHERE s.name=sqlite_sequence.name),0)) WHERE name IN ('projects','tasks');
DROP TABLE _project_participation_sequence;
CREATE INDEX idx_tasks_project ON tasks(project_id);
CREATE INDEX idx_tasks_user ON tasks(user_id);
CREATE INDEX idx_tasks_project_stage ON tasks(project_id,stage);
CREATE INDEX idx_tasks_project_time ON tasks(project_id,start_ms,end_ms);
CREATE INDEX idx_tasks_project_status ON tasks(project_id,status);
CREATE INDEX idx_tasks_user_project_status ON tasks(user_id,project_id,status);
CREATE INDEX idx_tasks_project_stage_time ON tasks(project_id,stage,start_ms,end_ms);

-- Serialize overlapping claims at the database boundary, including direct writes.
-- Unknown legacy ranges remain intact and must be configured before participation.
CREATE TRIGGER tasks_range_insert BEFORE INSERT ON tasks
WHEN NEW.start_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'task_range_conflict') WHERE EXISTS (
    SELECT 1 FROM tasks t WHERE t.project_id=NEW.project_id AND t.stage=NEW.stage
      AND t.start_ms < NEW.end_ms AND t.end_ms > NEW.start_ms
  );
  SELECT RAISE(ABORT,'task_range_out_of_bounds') WHERE EXISTS (
    SELECT 1 FROM projects p WHERE p.id=NEW.project_id AND p.duration_ms IS NOT NULL
      AND (NEW.end_ms > p.duration_ms OR (NEW.stage='encoding' AND (NEW.start_ms<>0 OR NEW.end_ms<>p.duration_ms)))
  );
END;
CREATE TRIGGER tasks_range_update BEFORE UPDATE OF project_id,stage,start_ms,end_ms ON tasks
WHEN NEW.start_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'task_range_conflict') WHERE EXISTS (
    SELECT 1 FROM tasks t WHERE t.id<>NEW.id AND t.project_id=NEW.project_id AND t.stage=NEW.stage
      AND t.start_ms < NEW.end_ms AND t.end_ms > NEW.start_ms
  );
  SELECT RAISE(ABORT,'task_range_out_of_bounds') WHERE EXISTS (
    SELECT 1 FROM projects p WHERE p.id=NEW.project_id AND p.duration_ms IS NOT NULL
      AND (NEW.end_ms > p.duration_ms OR (NEW.stage='encoding' AND (NEW.start_ms<>0 OR NEW.end_ms<>p.duration_ms)))
  );
END;
CREATE TRIGGER projects_duration_update BEFORE UPDATE OF duration_ms ON projects
WHEN NEW.duration_ms IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'project_duration_conflict') WHERE EXISTS (
    SELECT 1 FROM tasks t WHERE t.project_id=NEW.id AND t.start_ms IS NOT NULL
      AND ((t.stage<>'encoding' AND t.end_ms > NEW.duration_ms) OR
        (t.stage='encoding' AND t.status<>'pending' AND (t.start_ms<>0 OR t.end_ms<>NEW.duration_ms)))
  );
END;

CREATE TRIGGER projects_resize_pending_encoding AFTER UPDATE OF duration_ms ON projects
WHEN NEW.duration_ms IS NOT NULL AND (OLD.duration_ms IS NULL OR NEW.duration_ms<>OLD.duration_ms)
BEGIN
  UPDATE tasks SET start_ms=0,end_ms=NEW.duration_ms,updated_at=CURRENT_TIMESTAMP
    WHERE project_id=NEW.id AND stage='encoding' AND status='pending' AND start_ms IS NOT NULL;
END;

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
