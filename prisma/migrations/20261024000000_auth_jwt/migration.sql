-- Existing accounts retain their passwords and roles. Old database sessions
-- intentionally expire when authentication switches to Auth.js JWT cookies.
ALTER TABLE "users" ADD COLUMN "auth_version" INTEGER NOT NULL DEFAULT 0;
DROP TABLE "sessions";
