import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";

test("station mutations enforce roles, validate writes and revoke sessions after role changes", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "arietis-station-"));
  process.env.DATABASE_URL = pathToFileURL(
    path.join(directory, "test.sqlite"),
  ).href;
  process.env.NODE_ENV = "test";
  process.env.TURSO_AUTH_TOKEN = "";
  process.env.RESEND_API_KEY = "";
  process.env.ADMIN_EMAIL = "";
  process.env.APP_ORIGIN = "";
  delete process.env.VERCEL;
  const bootstrap = createClient({ url: process.env.DATABASE_URL });
  let closeDatabase;
  try {
    const migrations = new URL("../prisma/migrations/", import.meta.url);
    const names = (await readdir(migrations, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    for (const name of names) {
      await bootstrap.executeMultiple(
        await readFile(new URL(name + "/migration.sql", migrations), "utf8"),
      );
    }
    bootstrap.close();
    const database = await import("../server/db.js");
    closeDatabase = database.closeDatabase;
    const db = database.getPrisma();
    const { executeStationMutation: mutate } =
      await import("../server/station-mutations.js");
    const { createSession } = await import("../server/auth.js");
    const [admin, member, user] = await Promise.all(
      ["admin", "member", "user"].map((role) =>
        db.user.create({
          data: {
            id: role,
            name: role,
            email: role + "@example.invalid",
            role,
            password: "unused-in-service-test",
            createdAt: BigInt(Date.now()),
          },
        }),
      ),
    );
    for (const operation of ["series", "video", "project", "role"]) {
      assert.ok((await mutate(null, operation, {})).error);
      assert.ok((await mutate(user, operation, { role: "admin" })).error);
    }
    for (const operation of ["series", "video", "role"]) {
      assert.ok((await mutate(member, operation, {})).error);
    }
    assert.deepEqual(
      await mutate(member, "project", {
        title: "制作项目",
        description: "说明",
        status: "in_progress",
      }),
      { ok: true },
    );
    const project = await db.project.findFirst({
      where: { createdBy: member.id },
    });
    assert.equal(project.title, "制作项目");
    assert.ok(
      (await mutate(member, "project", { id: project.id, progress: 100 }))
        .error,
    );
    assert.deepEqual(
      await mutate(member, "project", {
        id: project.id,
        title: "修改后的项目",
        status: "paused",
      }),
      { ok: true },
    );
    assert.equal(
      (await db.project.findUnique({ where: { id: project.id } })).status,
      "paused",
    );
    assert.ok(
      (
        await mutate(admin, "series", {
          name: "错误封面",
          poster: "javascript:alert(1)",
        })
      ).error,
    );
    assert.deepEqual(
      await mutate(admin, "series", { name: "新系列", tags: ["访谈"] }),
      { ok: true },
    );
    const series = await db.series.findFirst({ where: { name: "新系列" } });
    assert.ok(
      (await mutate(admin, "video", { title: "错误系列", seriesId: "missing" }))
        .error,
    );
    assert.deepEqual(
      await mutate(admin, "video", {
        title: "第一期",
        seriesId: series.id,
        objectKey: "videos/test.mp4",
        tags: [],
      }),
      { ok: true },
    );
    assert.equal(
      (await db.video.findFirst({ where: { title: "第一期" } })).seriesId,
      series.id,
    );
    assert.ok(
      (await mutate(admin, "role", { id: admin.id, role: "user" })).error,
    );
    assert.ok(
      (await mutate(admin, "role", { id: user.id, role: "unknown" })).error,
    );
    await createSession(user);
    assert.equal(await db.session.count({ where: { userId: user.id } }), 1);
    assert.deepEqual(
      await mutate(admin, "role", { id: user.id, role: "member" }),
      { ok: true },
    );
    assert.equal(await db.session.count({ where: { userId: user.id } }), 0);
    assert.equal(
      (await db.user.findUnique({ where: { id: user.id } })).role,
      "member",
    );
  } finally {
    bootstrap.close();
    await closeDatabase?.();
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(tmpdir()));
    assert.ok(path.basename(directory).startsWith("arietis-station-"));
    await rm(directory, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  }
});
