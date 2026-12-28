// Append only. Index + 1 is the schema version stored in PRAGMA user_version.
export const migrations: readonly string[] = [
  `
  CREATE TABLE projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE environments (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL, base_url TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    UNIQUE (project_id, name)
  );
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    environment_id TEXT REFERENCES environments(id) ON DELETE SET NULL,
    state TEXT NOT NULL, label TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX sessions_by_project ON sessions (project_id, created_at);
  CREATE TABLE artifacts (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL, sha256 TEXT NOT NULL, bytes INTEGER NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (session_id, name)
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  `
  ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'recording';
  CREATE TABLE network_requests (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    id TEXT NOT NULL, start_ms REAL NOT NULL, url TEXT NOT NULL, type TEXT NOT NULL,
    status INTEGER, data TEXT NOT NULL,
    PRIMARY KEY (session_id, id)
  );
  CREATE INDEX network_by_time ON network_requests (session_id, start_ms);
  `,
  `
  CREATE TABLE annotations (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    start_ms REAL NOT NULL, end_ms REAL NOT NULL, text TEXT NOT NULL
  );
  CREATE INDEX annotations_by_session ON annotations (session_id, start_ms);
  `,
  `
  CREATE TABLE run_groups (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL, kind TEXT NOT NULL, variable TEXT, created_at TEXT NOT NULL
  );
  CREATE INDEX run_groups_by_project ON run_groups (project_id);
  ALTER TABLE sessions ADD COLUMN release TEXT NOT NULL DEFAULT '';
  ALTER TABLE sessions ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE sessions ADD COLUMN group_id TEXT REFERENCES run_groups(id) ON DELETE SET NULL;
  ALTER TABLE sessions ADD COLUMN variant TEXT;
  ALTER TABLE sessions ADD COLUMN conditions TEXT;
  CREATE TABLE session_metrics (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL, value REAL NOT NULL, unit TEXT NOT NULL, basis TEXT NOT NULL,
    PRIMARY KEY (session_id, name)
  );
  CREATE TABLE budgets (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, data TEXT NOT NULL
  );
  CREATE INDEX budgets_by_project ON budgets (project_id);
  CREATE TABLE scenarios (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL, definition TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX scenarios_by_project ON scenarios (project_id);
  `,
];
