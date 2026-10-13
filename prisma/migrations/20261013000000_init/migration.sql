-- Baseline also accepts the pre-Prisma SQLite tables without rewriting data.
-- CreateTable
CREATE TABLE IF NOT EXISTS "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "sessions" (
    "token" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "expires" BIGINT NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "challenges" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires" BIGINT NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "videos" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "payload" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "projects" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "payload" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "limits" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hits" INTEGER NOT NULL,
    "expires" BIGINT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "sessions_expires_idx" ON "sessions"("expires");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "challenges_email_idx" ON "challenges"("email");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "challenges_expires_idx" ON "challenges"("expires");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "limits_expires_idx" ON "limits"("expires");
