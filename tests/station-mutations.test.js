import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { Readable } from "node:stream";
import { S3Client } from "@aws-sdk/client-s3";
import { requireRole, RolePermissionError } from "../src/lib/roles.js";
import { clearMailEnvironment } from "./mail-env.js";

test("domain services enforce roles without HTTP, validate writes and revoke JWTs after role changes", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "arietis-station-"));
  process.env.DATABASE_URL = pathToFileURL(
    path.join(directory, "test.sqlite"),
  ).href;
  process.env.NODE_ENV = "test";
  process.env.TURSO_AUTH_TOKEN = "";
  clearMailEnvironment();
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
    const database = await import("../src/server/db/client.js");
    closeDatabase = database.closeDatabase;
    const db = database.getPrisma();
    const { createSeries, updateSeries, listSeries } = await import("../src/server/services/series.js");
    const { createVideo, updateVideo, listVideos, playVideo, getVideoPage } = await import("../src/server/services/videos.js");
    const { createProject, updateProject, listProjects, projectPreview } = await import("../src/server/services/projects.js");
    const { changeUserRole, listUsers } = await import("../src/server/services/users.js");
    const [admin, member, user, guest] = await Promise.all(
      ["admin", "member", "user", "guest"].map((role) =>
        db.user.create({
          data: {
            id: role, name: role, email: role + "@example.invalid",
            role, password: "unused-in-service-test", createdAt: BigInt(Date.now()),
          },
        }),
      ),
    );

    // These calls bypass HTTP and Actions: every business entry must authorize itself.
    const mutations = [
      { run: (actor) => createSeries(actor, {}), minimum: "admin" },
      { run: (actor) => updateSeries(actor, "missing", {}), minimum: "admin" },
      { run: (actor) => createVideo(actor, {}), minimum: "admin" },
      { run: (actor) => updateVideo(actor, "missing", {}), minimum: "admin" },
      { run: (actor) => createProject(actor, {}), minimum: "member" },
      { run: (actor) => updateProject(actor, 1, {}), minimum: "member" },
      { run: (actor) => changeUserRole(actor, user.id, { role: "admin" }), minimum: "admin" },
    ];
    for (const { run, minimum } of mutations) {
      await assert.rejects(run(null), { status: 401 });
      for (const denied of [guest, user, ...(minimum === "admin" ? [member] : [])])
        await assert.rejects(run(denied), { status: 403 });
    }
    for (const run of [listSeries, listVideos, listProjects, listUsers]) {
      await assert.rejects(run(null), { status: 401 });
      await assert.rejects(run(guest), { status: 403 });
    }
    for (const [actor, status, message] of [
      [null, 401, "请先登录"],
      [guest, 403, "当前账号没有访问权限"],
    ]) {
      assert.throws(() => requireRole(actor, "user"), (error) =>
        error instanceof RolePermissionError && error.status === status && error.message === message);
      assert.throws(() => requireRole(actor, "user", { raiseOnPermissions: true }), RolePermissionError);
      assert.equal(requireRole(actor, "user", { raiseOnPermissions: false }), false);
      await assert.rejects(listSeries(actor), RolePermissionError);
      await assert.rejects(listSeries(actor, { raiseOnPermissions: true }), RolePermissionError);
    }
    for (const actor of [user, member, admin]) {
      assert.equal(requireRole(actor, "user"), true);
      assert.equal(requireRole(actor, "user", { raiseOnPermissions: false }), true);
    }
    assert.equal(requireRole(user, "member", { raiseOnPermissions: false }), false);
    const queryError = new Error("series query failed");
    const originalSeriesQuery = db.series.findMany;
    let seriesQueryCalls = 0;
    db.series.findMany = async () => {
      seriesQueryCalls++;
      throw queryError;
    };
    try {
      for (const actor of [null, guest])
        assert.deepEqual(await listSeries(actor, { raiseOnPermissions: false }), []);
      assert.equal(seriesQueryCalls, 0);
      await assert.rejects(listSeries(user, { raiseOnPermissions: false }), (error) => error === queryError);
    } finally {
      db.series.findMany = originalSeriesQuery;
    }
    await assert.rejects(listProjects(user), { status: 403 });
    await assert.rejects(listUsers(member), { status: 403 });
    await assert.rejects(playVideo(null, "missing"), { status: 401 });
    await assert.rejects(playVideo(guest, "missing"), { status: 403 });
    await assert.rejects(getVideoPage(null, "missing"), { status: 401 });
    await assert.rejects(getVideoPage(guest, "missing"), { status: 403 });
    await assert.rejects(getVideoPage(user, "missing"), { status: 404 });
    await assert.rejects(getVideoPage(user, ""), { status: 400 });
    assert.deepEqual(await projectPreview(user), []);

    for (const run of [createSeries, createVideo, createProject]) {
      for (const input of [null, [], "not an object"])
        await assert.rejects(run(admin, input), { status: 400 });
    }
    await assert.rejects(updateSeries(admin, null, {}), { status: 400 });
    await assert.rejects(updateVideo(admin, "", {}), { status: 400 });
    await assert.rejects(updateProject(member, "not-an-id", {}), { status: 400 });
    await assert.rejects(changeUserRole(admin, null, { role: "member" }), { status: 400 });

    const project = await createProject(member, {
      title: "制作项目", description: "说明", status: "in_progress",
      createdBy: admin.id, durationMs: 600000,
    });
    assert.equal(project.createdBy, member.id);
    await assert.rejects(updateProject(member, project.id, { progress: 100 }), { status: 400 });
    const updated = await updateProject(member, project.id, {
      title: "修改后的项目", status: "paused",
    });
    assert.equal(updated.title, "修改后的项目");
    assert.equal(updated.description, "说明");
    assert.equal(updated.status, "paused");

    await assert.rejects(createSeries(admin, {
      name: "错误封面", poster: "javascript:alert(1)",
    }), { status: 400 });
    const series = await createSeries(admin, { name: "新系列", tags: ["访谈"] });
    assert.equal(series.name, "新系列");
    assert.deepEqual(series.tags, ["访谈"]);
    for (const actor of [user, member, admin]) {
      for (const options of [undefined, { raiseOnPermissions: false }])
        assert.ok((await listSeries(actor, options)).some((item) => item.id === series.id));
    }
    assert.equal((await updateSeries(admin, series.id, { description: "简介" })).name, "新系列");
    await assert.rejects(createVideo(admin, {
      title: "错误系列", seriesId: "missing",
    }), { status: 400 });
    const video = await createVideo(admin, {
      title: "第一期", seriesId: series.id, objectKey: "videos/test.mp4", tags: [],
    });
    assert.equal(video.seriesId, series.id);
    assert.equal((await updateVideo(admin, video.id, { title: "新标题" })).objectKey, "videos/test.mp4");
    const publicVideo = (await listVideos(user)).find((item) => item.id === video.id);
    assert.equal(Object.hasOwn(publicVideo, "objectKey"), false);
    assert.equal(publicVideo.hasLocalSource, true);

    // The watch page exposes just the current series, in stable playback order.
    const earlier = await createVideo(admin, {
      title: "先行篇", seriesId: series.id, publishedAt: "2020-01-01",
      objectKey: "private/earlier.mp4", subtitleKey: "private/earlier.vtt",
    });
    const standalone = await createVideo(admin, { title: "独立影像" });
    const watch = await getVideoPage(user, video.id);
    assert.equal(watch.video.title, "新标题");
    assert.equal(watch.series.id, series.id);
    assert.equal(watch.series.description, "简介");
    assert.deepEqual(watch.episodes.map((item) => item.id), [earlier.id, video.id]);
    for (const item of [watch.video, ...watch.episodes]) {
      assert.equal(Object.hasOwn(item, "objectKey"), false);
      assert.equal(Object.hasOwn(item, "subtitleKey"), false);
    }
    const adminWatch = await getVideoPage(admin, earlier.id);
    assert.equal(adminWatch.video.objectKey, "private/earlier.mp4");
    assert.equal(adminWatch.video.subtitleKey, "private/earlier.vtt");
    assert.ok(adminWatch.episodes.every((item) => !Object.hasOwn(item, "objectKey")));
    const standaloneWatch = await getVideoPage(user, standalone.id);
    assert.equal(standaloneWatch.series, null);
    assert.deepEqual(standaloneWatch.episodes.map((item) => item.id), [standalone.id]);

    Object.assign(process.env, {
      S3_ENDPOINT: "https://s3.example.com",
      S3_ACCESS_KEY_ID: "test-access-key",
      S3_SECRET_ACCESS_KEY: "test-secret-key",
      S3_BUCKET: "private-test",
    });
    const { preparePosterUpload } = await import("../src/server/services/posters.js");
    const png = Buffer.from("89504e470d0a1a0a00000000", "hex");
    let image = png;
    let imageSize = png.length;
    const uploads = t.mock.method(S3Client.prototype, "send", async (command) => {
      if (command.constructor.name === "HeadObjectCommand")
        return { ContentLength: imageSize, ContentType: "image/png" };
      assert.equal(command.constructor.name, "GetObjectCommand");
      assert.equal(command.input.Range, "bytes=0-11");
      return { Body: Readable.from([image]) };
    });
    const input = { name: "cover.png", type: "image/png", size: png.length };
    await assert.rejects(preparePosterUpload(member, { resource: "video", id: video.id }, input), { status: 403 });
    await assert.rejects(preparePosterUpload(admin, { resource: "series" }, { ...input, size: 3 * 1024 ** 2 }), { status: 400 });
    const cover = await preparePosterUpload(admin, { resource: "video", id: video.id }, input);
    assert.ok(new URL(cover.url).pathname.startsWith("/private-test/covers/"));
    assert.ok(new URL(cover.url).searchParams.get("X-Amz-SignedHeaders").includes("if-none-match"));
    await assert.rejects(updateVideo(member, video.id, {}, cover.ticket), { status: 403 });
    await assert.rejects(updateVideo(admin, video.id, {}, cover.ticket + "x"), { status: 400 });
    await assert.rejects(createSeries(admin, { name: "错误资源" }, cover.ticket), { status: 400 });
    assert.equal(uploads.mock.callCount(), 0);
    imageSize = 1;
    await assert.rejects(updateVideo(admin, video.id, {}, cover.ticket), { status: 400 });
    imageSize = png.length;
    image = Buffer.from("invalid image");
    await assert.rejects(updateVideo(admin, video.id, {}, cover.ticket), { status: 400 });
    assert.equal((await db.video.findUnique({ where: { id: video.id } })).poster, "");
    image = png;
    const updatedVideo = await updateVideo(admin, video.id, {}, cover.ticket);
    assert.equal(new URL(cover.url).pathname, "/private-test" + updatedVideo.poster);
    await assert.rejects(updateVideo(admin, earlier.id, { poster: updatedVideo.poster }), { status: 400 });
    await assert.rejects(updateVideo(admin, earlier.id, {}, cover.ticket), { status: 400 });
    assert.equal((await updateVideo(admin, video.id, { poster: updatedVideo.poster })).poster, updatedVideo.poster);
    assert.equal((await updateVideo(admin, video.id, {}, cover.ticket)).poster, updatedVideo.poster);
    const seriesCover = await preparePosterUpload(admin, { resource: "series" }, input);
    const newSeries = await createSeries(admin, { name: "带封面的系列" }, seriesCover.ticket);
    assert.equal(new URL(seriesCover.url).pathname, "/private-test" + newSeries.poster);
    assert.equal((await updateVideo(admin, video.id, { title: "保留封面" })).poster, updatedVideo.poster);
    assert.equal((await updateSeries(admin, newSeries.id, { poster: "" })).poster, "");

    await assert.rejects(changeUserRole(admin, admin.id, { role: "user" }), { status: 400 });
    await assert.rejects(changeUserRole(admin, user.id, { role: "unknown" }), { status: 400 });
    await assert.rejects(changeUserRole(admin, "missing-user", { role: "member" }), { status: 404 });
    assert.equal(user.authVersion, 0);
    const unchanged = await changeUserRole(admin, user.id, { role: "user" });
    assert.equal(unchanged.role, "user");
    assert.equal((await db.user.findUnique({ where: { id: user.id } })).authVersion, 0);
    const changed = await changeUserRole(admin, user.id, { role: "member" });
    assert.equal(changed.role, "member");
    assert.equal(Object.hasOwn(changed, "authVersion"), false);
    assert.equal((await db.user.findUnique({ where: { id: user.id } })).authVersion, 1);
    await changeUserRole(admin, user.id, { role: "member" });
    assert.equal((await db.user.findUnique({ where: { id: user.id } })).authVersion, 1);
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
