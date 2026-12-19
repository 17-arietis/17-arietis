import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { NextRequest } from "next/server.js";
import { clearMailEnvironment } from "./mail-env.js";
const directory = await mkdtemp(path.join(tmpdir(), "arietis-test-"));
process.env.DATABASE_URL = pathToFileURL(
  path.join(directory, "test.sqlite"),
).href;
process.env.NODE_ENV = "test";
process.env.TURSO_AUTH_TOKEN = "";
delete process.env.VERCEL;
clearMailEnvironment();
process.env.ADMIN_EMAIL = "";
process.env.APP_ORIGIN = "";
process.env.AUTH_SECRET = "test-only-auth-secret-with-at-least-32-characters";
delete process.env.AUTH_URL;
delete process.env.NEXTAUTH_URL;
const bootstrap = createClient({ url: process.env.DATABASE_URL });
const migrations = new URL("../prisma/migrations/", import.meta.url);
for (const entry of (await readdir(migrations, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .sort((a, b) => a.name.localeCompare(b.name))) {
  await bootstrap.executeMultiple(
    await readFile(new URL(`${entry.name}/migration.sql`, migrations), "utf8"),
  );
}
bootstrap.close();
const { routeRequest } = await import("./route-request.js");
const { client } = await import("./auth-client.js");
const base = "http://127.0.0.1:3000";
test("email registration, sessions and server-side role boundaries", async () => {
  const anonymous = client();
  assert.equal((await anonymous("/api/videos")).status, 401);
  assert.equal((await anonymous("/api/projects")).status, 401);
  const registration = {
    name: "测试用户",
    email: "test@example.com",
    password: "LongPassword123",
    role: "admin",
  };
  assert.equal(
    (await anonymous("/api/auth/register", registration)).status,
    403,
  );
  assert.equal(
    (await anonymous("/api/gate/unlock", { starId: "wrong" })).status,
    400,
  );
  assert.equal(
    (await anonymous("/api/gate/unlock", { starId: "17-ari" })).status,
    200,
  );
  assert.equal(
    (
      await anonymous("/api/auth/register", {
        ...registration,
        password: "short",
      })
    ).status,
    400,
  );
  const challenge = await anonymous("/api/auth/register", registration);
  assert.equal(challenge.status, 200);
  assert.match(challenge.data.developmentCode, /^\d{6}$/);
  const verified = await anonymous.signIn("verification", {
    challengeId: challenge.data.challengeId,
    code: challenge.data.developmentCode,
  });
  assert.equal(verified.status, 200);
  assert.equal(verified.data.user.role, "user");
  assert.equal(anonymous.cookies().arietis_gate, "");
  assert.equal(
    (
      await anonymous.signIn("verification", {
        challengeId: challenge.data.challengeId,
        code: challenge.data.developmentCode,
      })
    ).code,
    "invalid_code",
  );
  assert.equal((await anonymous("/api/videos")).status, 200);
  assert.equal((await anonymous("/api/projects")).status, 403);
  assert.equal((await anonymous("/api/users")).status, 403);
  assert.equal((await anonymous("/api/videos", { title: "越权" })).status, 403);
  await anonymous.signOut();
  assert.equal((await anonymous("/api/videos")).status, 401);
  assert.equal(
    (
      await anonymous.signIn("credentials", {
        email: registration.email,
        password: "wrong",
      })
    ).code,
    "invalid_credentials",
  );
  assert.equal((await anonymous.signIn("credentials", registration)).status, 200);
  const member = client();
  await member.signIn("demo", { role: "member" });
  assert.equal((await member("/api/projects")).status, 200);
  assert.equal((await member("/api/users")).status, 403);
  assert.equal(
    (
      await member(
        `/api/projects/${(await member("/api/projects")).data.projects[0].id}`,
        { progress: 110 },
        "PATCH",
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await member(
        `/api/projects/${(await member("/api/projects")).data.projects[0].id}`,
        { status: "paused" },
        "PATCH",
      )
    ).status,
    200,
  );
  const admin = client();
  await admin.signIn("demo", { role: "admin" });
  assert.equal((await admin("/api/users")).status, 200);
  assert.equal(
    (await admin("/api/users/demo-admin", { role: "user" }, "PATCH")).status,
    400,
  );
  assert.equal(
    (await admin("/api/users/demo-member", { role: "user" }, "PATCH")).status,
    200,
  );
  assert.equal((await member("/api/projects")).status, 401);
  assert.equal((await admin("/api/videos/demo-1/play")).status, 409);
  assert.equal(
    (
      await admin("/api/videos", {
        title: "资源",
        objectKey: "video/one.mp4",
        poster: "javascript:alert(1)",
      })
    ).status,
    400,
  );
  const video = await admin("/api/videos", {
    title: "资源",
    objectKey: "video/one.mp4",
  });
  assert.equal(video.status, 201);
  process.env.S3_ENDPOINT = "https://s3.example.com";
  process.env.S3_ACCESS_KEY_ID = "test-access-key";
  process.env.S3_SECRET_ACCESS_KEY = "test-secret-key";
  process.env.S3_BUCKET = "private-test";
  const play = await admin(`/api/videos/${video.data.video.id}/play`);
  assert.equal(play.status, 200);
  const signed = new URL(play.data.url);
  assert.equal(
    signed.hostname,
    "s3.example.com",
  );
  assert.equal(signed.searchParams.get("X-Amz-Expires"), "14400");
  assert.ok(signed.searchParams.get("X-Amz-Signature"));
  assert.ok(signed.pathname.endsWith("/video/one.mp4"));

  const { GET: getCover } = await import("../src/app/covers/[filename]/route.js");
  const filename = "a".repeat(64) + ".png";
  const coverParams = { params: Promise.resolve({ filename }) };
  const coverUrl = base + "/covers/" + filename;
  assert.equal((await getCover(new NextRequest(coverUrl), coverParams)).status, 401);

  const cookie = Object.entries(admin.cookies())
    .map(([key, value]) => `${key}=${value}`)
    .join("; ");
  const cover = await getCover(new NextRequest(coverUrl, {
    headers: { cookie, host: new URL(base).host, "x-forwarded-proto": "http" },
  }), coverParams);
  assert.equal(cover.status, 307);
  assert.equal(cover.headers.get("Cache-Control"), "no-store");
  const coverLocation = new URL(cover.headers.get("Location"));
  assert.equal(coverLocation.hostname, "s3.example.com");
  assert.ok(coverLocation.pathname.endsWith("/covers/" + filename));
  assert.ok(coverLocation.searchParams.get("X-Amz-Signature"));

  delete process.env.S3_ENDPOINT;
  delete process.env.S3_ACCESS_KEY_ID;
  delete process.env.S3_SECRET_ACCESS_KEY;
  delete process.env.S3_BUCKET;
  assert.equal(
    (await anonymous("/api/videos")).data.videos.some((v) =>
      Object.hasOwn(v, "objectKey"),
    ),
    false,
  );
  assert.equal(
    (
      await admin("/api/users/demo-member", { role: "admin" }, "PATCH", {
        Origin: "https://evil.example",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await admin("/api/users/demo-member", { role: "admin" }, "PATCH", {
        "Sec-Fetch-Site": "cross-site",
      })
    ).status,
    403,
  );
  await admin(
    "/api/users/" + verified.data.user.id,
    { role: "guest" },
    "PATCH",
  );
  assert.equal((await anonymous("/api/videos")).status, 401);
  assert.equal((await anonymous.signIn("credentials", registration)).code, "account_disabled");
});
test("Resend SDK uses server configuration and cleans up rejected verification emails", async (t) => {
  const { getPrisma } = await import("../src/server/db/client.js");
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.MAIL_FROM = "17 Arietis <verify@example.invalid>";
  t.after(clearMailEnvironment);
  let rejected = false,
    lastEmail,
    calls = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(
      new Headers(options.headers).get("Authorization"),
      "Bearer re_test_key",
    );
    assert.ok(options.signal instanceof AbortSignal);
    calls++;
    lastEmail = JSON.parse(options.body);
    return Response.json(
      rejected
        ? { name: "validation_error", message: "Sender domain not verified" }
        : { id: "test-email-id" },
      { status: rejected ? 403 : 200 },
    );
  });
  const visitor = client();
  await visitor("/api/gate/unlock", { starId: "17-ari" });
  const registration = {
    name: "邮件测试",
    email: "mail-test@example.com",
    password: "LongPassword123",
  };
  const challenge = await visitor("/api/auth/register", registration);
  assert.equal(challenge.status, 200);
  assert.equal(Object.hasOwn(challenge.data, "developmentCode"), false);
  assert.equal(lastEmail.from, process.env.MAIL_FROM);
  assert.deepEqual(lastEmail.to, [registration.email]);
  const code = lastEmail.text.match(/\d{6}/)[0];
  assert.ok(lastEmail.html.includes(code));
  assert.equal(
    (
      await visitor.signIn("verification", {
        challengeId: challenge.data.challengeId,
        code,
      })
    ).status,
    200,
  );
  const retry = client();
  await retry("/api/gate/unlock", { starId: "17-ari" });
  rejected = true;
  const failure = await retry("/api/auth/register", {
    ...registration,
    email: "mail-rejected@example.com",
  });
  assert.equal(failure.status, 503);
  assert.equal(Object.hasOwn(failure.data, "developmentCode"), false);
  assert.equal(
    await getPrisma().challenge.count({
      where: { email: "mail-rejected@example.com" },
    }),
    0,
  );
  delete process.env.MAIL_FROM;
  const before = calls;
  assert.equal(
    (
      await retry("/api/auth/register", {
        ...registration,
        email: "mail-missing-from@example.com",
      })
    ).status,
    503,
  );
  assert.equal(calls, before);
  assert.equal(
    await getPrisma().challenge.count({
      where: { email: "mail-missing-from@example.com" },
    }),
    0,
  );
});

test("SMTP registration uses the selected adapter and clears rejected challenges", async (t) => {
  const { getPrisma } = await import("../src/server/db/client.js");
  const { default: nodemailer } = await import("nodemailer");
  Object.assign(process.env, {
    MAIL_PROVIDER: "smtp",
    MAIL_FROM: "17 Arietis <verify@example.invalid>",
    RESEND_API_KEY: "re_unused_key",
    SMTP_HOST: "smtp.example.invalid",
    SMTP_PORT: "587",
    SMTP_TLS_MODE: "starttls",
    SMTP_USER: "verify@example.invalid",
    SMTP_PASS: "smtp-app-password",
  });
  t.after(clearMailEnvironment);
  const resend = t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected Resend request"));
  let lastEmail;
  const transport = t.mock.method(nodemailer, "createTransport", (options) => {
    assert.equal(options.host, "smtp.example.invalid");
    assert.equal(options.port, 587);
    assert.equal(options.secure, false);
    assert.equal(options.requireTLS, true);
    assert.deepEqual(options.auth, { user: "verify@example.invalid", pass: "smtp-app-password" });
    return {
      async sendMail(message) {
        lastEmail = message;
        return { accepted: message.to.includes("smtp-rejected@example.com") ? [] : message.to };
      },
    };
  });
  const visitor = client();
  await visitor("/api/gate/unlock", { starId: "17-ari" });
  const registration = {
    name: "SMTP 测试",
    email: "smtp-mail@example.com",
    password: "LongPassword123",
  };
  const challenge = await visitor("/api/auth/register", registration);
  assert.equal(challenge.status, 200);
  assert.equal(Object.hasOwn(challenge.data, "developmentCode"), false);
  assert.equal(lastEmail.from, process.env.MAIL_FROM);
  assert.deepEqual(lastEmail.to, [registration.email]);
  const code = lastEmail.text.match(/\d{6}/)[0];
  assert.ok(lastEmail.html.includes(code));
  const verified = await visitor.signIn("verification", { challengeId: challenge.data.challengeId, code });
  assert.equal(verified.status, 200);

  const retry = client();
  await retry("/api/gate/unlock", { starId: "17-ari" });
  const email = "smtp-rejected@example.com";
  const failure = await retry("/api/auth/register", { ...registration, email });
  assert.equal(failure.status, 503);
  assert.equal(Object.hasOwn(failure.data, "developmentCode"), false);
  assert.equal(await getPrisma().challenge.count({ where: { email } }), 0);
  assert.equal(transport.mock.callCount(), 2);
  assert.equal(resend.mock.callCount(), 0);
});

test("flattened video columns and reduced series metadata round-trip with private paths protected", async () => {
  const { getPrisma } = await import("../src/server/db/client.js");
  const visitor = client(),
    user = client(),
    admin = client();
  assert.equal((await visitor("/api/series")).status, 401);
  await user.signIn("demo", { role: "user" });
  await admin.signIn("demo", { role: "admin" });
  assert.equal((await user("/api/series", { name: "越权" })).status, 403);
  const metadata = {
    name: "每周广播",
    description: "数据库系列简介",
    poster: "https://assets.example.invalid/radio.webp",
    category: "广播",
    sortOrder: -10,
    tags: ["谈话", "日语"],
  };
  const created = await admin("/api/series", metadata);
  assert.equal(created.status, 201);
  const id = created.data.series.id;
  for (const key of ["subtitle", "cadence", "featured", "status"]) {
    assert.equal(Object.hasOwn(created.data.series, key), false);
    assert.equal(
      (await admin("/api/series/" + id, { [key]: "removed" }, "PATCH")).status,
      400,
    );
  }
  assert.equal(
    (await admin("/api/series", { ...metadata, poster: "javascript:alert(1)" }))
      .status,
    400,
  );
  const video = {
    seriesId: id,
    title: "第1期",
    episode: "EP.01",
    duration: "32:10",
    poster: "https://assets.example.invalid/ep.jpg",
    tags: ["1080P"],
    publishedAt: "2026-10-18T08:30:00Z",
    externalUrl: "https://video.example.invalid/watch/1",
    objectKey: "private/radio.mp4",
    subtitleKey: "private/radio.vtt",
  };
  const added = await admin("/api/videos", video);
  assert.equal(added.status, 201);
  const videoId = added.data.video.id;
  const stored = await getPrisma().video.findUnique({ where: { id: videoId } });
  assert.equal(stored.title, video.title);
  assert.equal(stored.objectKey, video.objectKey);
  assert.deepEqual(JSON.parse(stored.tags), video.tags);
  for (const key of [
    "subtitle",
    "description",
    "category",
    "year",
    "payload",
  ]) {
    assert.equal(Object.hasOwn(stored, key), false);
    assert.equal(
      (await admin("/api/videos/" + videoId, { [key]: "removed" }, "PATCH"))
        .status,
      400,
    );
  }
  const listed = (await user("/api/videos")).data.videos.find(
    (v) => v.id === videoId,
  );
  assert.equal(listed.seriesId, id);
  assert.equal(listed.hasLocalSource, true);
  assert.equal(listed.publishedAt, "2026-10-18T08:30:00.000Z");
  assert.equal(Object.hasOwn(listed, "objectKey"), false);
  assert.equal(Object.hasOwn(listed, "subtitleKey"), false);
  const renamed = await admin(
    "/api/series/" + id,
    { name: "新广播名", poster: "https://assets.example.invalid/new.jpg" },
    "PATCH",
  );
  assert.equal(renamed.status, 200);
  assert.equal(renamed.data.series.episodeCount, 1);
  assert.equal(renamed.data.series.latestPublishedAt, listed.publishedAt);
  assert.equal(
    (await getPrisma().video.findUnique({ where: { id: videoId } })).seriesId,
    id,
  );
  assert.equal(
    (await user("/api/series/" + id, { name: "越权" }, "PATCH")).status,
    403,
  );
  assert.equal(
    (await admin("/api/videos", { ...video, seriesId: "missing" })).status,
    400,
  );
  assert.equal(
    (
      await admin(
        "/api/videos/" + videoId,
        { externalUrl: "javascript:alert(1)" },
        "PATCH",
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await admin(
        "/api/videos/" + videoId,
        { publishedAt: "not-a-date" },
        "PATCH",
      )
    ).status,
    400,
  );
  assert.equal(
    (await admin("/api/videos/" + videoId, { tags: [{}] }, "PATCH")).status,
    400,
  );
  assert.equal(
    (
      await admin(
        "/api/videos/" + videoId,
        { seriesId: null, objectKey: "", poster: "" },
        "PATCH",
      )
    ).status,
    200,
  );
  const standalone = (await user("/api/videos")).data.videos.find(
    (v) => v.id === videoId,
  );
  assert.equal(standalone.seriesId, null);
  assert.equal(standalone.hasLocalSource, false);
  assert.equal(standalone.externalUrl, video.externalUrl);
  assert.equal(standalone.poster, "");
  await user.signOut();
  await admin.signOut();
});

test("projects use authenticated creators and derive progress from tasks instead of writable JSON", async () => {
  const { getPrisma } = await import("../src/server/db/client.js");
  const member = client(),
    user = client();
  const signed = await member.signIn("demo", { role: "member" });
  await user.signIn("demo", { role: "user" });
  // Earlier role-boundary tests revoke the demo member; use a fresh registered member fixture.
  const db = getPrisma();
  if (signed.data.user.role !== "member") {
    await db.user.update({
      where: { id: signed.data.user.id },
      data: { role: "member" },
    });
  }
  const project = await member("/api/projects", {
    title: "任务驱动项目",
    description: "说明",
    createdBy: "forged", durationMs: 600000,
  });
  assert.equal(project.status, 201);
  assert.equal(typeof project.data.project.id, "number");
  assert.equal(project.data.project.createdBy, signed.data.user.id);
  assert.equal(project.data.project.status, "in_progress");
  assert.equal(project.data.project.taskCount, 0);
  const id = project.data.project.id;
  await db.task.create({
    data: {
      projectId: id,
      stage: "translation",
      status: "done",
      userId: signed.data.user.id,
    },
  });
  await db.task.create({
    data: { projectId: id, stage: "timing", status: "pending" },
  });
  const read = (await member("/api/projects")).data.projects.find(
    (p) => p.id === id,
  );
  assert.equal(read.progress, 50);
  assert.equal(read.taskCount, 2);
  assert.equal(
    read.stages.find((s) => s.stage === "translation").progress,
    100,
  );
  assert.equal(read.members[0].id, signed.data.user.id);
  for (const key of ["payload", "episode", "progress", "members", "stages"])
    assert.equal(
      (await member("/api/projects/" + id, { [key]: 0 }, "PATCH")).status,
      400,
    );
  assert.equal(
    (
      await member(
        "/api/projects/" + id,
        { title: "修改项目名", description: null, status: "paused" },
        "PATCH",
      )
    ).status,
    200,
  );
  assert.equal(
    (await user("/api/projects/" + id, { status: "completed" }, "PATCH"))
      .status,
    403,
  );
  assert.equal(
    (await member("/api/projects/invalid", { status: "paused" }, "PATCH"))
      .status,
    400,
  );
  await member.signOut();
  await user.signOut();
});

test("verification attempt limit rejects the correct code after five failures", async () => {
  const visitor = client();
  await visitor("/api/gate/unlock", { starId: "17-ari" });
  const response = await visitor("/api/auth/register", {
    name: "尝试限制",
    email: "attempts@example.com",
    password: "LongPassword123",
  });
  assert.equal(response.status, 200);
  const wrong =
    response.data.developmentCode === "111111" ? "222222" : "111111";
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await visitor.signIn("verification", {
          challengeId: response.data.challengeId,
          code: wrong,
        })
      ).code,
      "invalid_code",
    );
  assert.equal(
    (
      await visitor.signIn("verification", {
        challengeId: response.data.challengeId,
        code: response.data.developmentCode,
      })
    ).code,
    "invalid_code",
  );
  assert.equal((await visitor("/api/auth/me")).data.user, null);
});
test("parallel verification consumes one challenge and issues only one successful JWT login", async () => {
  const visitor = client();
  await visitor("/api/gate/unlock", { starId: "17-ari" });
  const email = "parallel@example.com";
  const challenge = await visitor("/api/auth/register", {
    name: "并发验证",
    email,
    password: "LongPassword123",
  });
  assert.equal(challenge.status, 200);
  const body = {
    challengeId: challenge.data.challengeId,
    code: challenge.data.developmentCode,
  };
  const results = await Promise.all([
    visitor.signIn("verification", body),
    visitor.signIn("verification", body),
  ]);
  assert.equal(results.filter((r) => !r.error).length, 1);
  assert.equal(results.filter((r) => r.code === "invalid_code").length, 1);
  const { getPrisma } = await import("../src/server/db/client.js");
  const user = await getPrisma().user.findUnique({ where: { email } });
  assert.ok(user);
  assert.equal(user.authVersion, 0);
  assert.equal((await visitor("/api/auth/session")).data.user.id, user.id);
  assert.equal(
    await getPrisma().challenge.count({ where: { id: body.challengeId } }),
    0,
  );
});

test("Prisma transactions preserve concurrent rate-limit increments and reset expired windows", async () => {
  const { limit } = await import("../src/server/auth/rate-limit.js");
  const { getPrisma } = await import("../src/server/db/client.js");
  const { sha256Hex } = await import("../src/server/security.js");
  const key = "parallel-rate-limit";
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () => limit(key, 3, 60000)),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 3);
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(rejected.length, 2);
  rejected.forEach((r) => assert.equal(r.reason.status, 429));
  assert.equal(
    (await getPrisma().rateLimit.findUnique({ where: { id: sha256Hex(key) } })).hits,
    5,
  );
  await getPrisma().rateLimit.update({
    where: { id: sha256Hex(key) },
    data: { expires: BigInt(Date.now() - 1) },
  });
  await limit(key, 3, 60000);
  assert.equal(
    (await getPrisma().rateLimit.findUnique({ where: { id: sha256Hex(key) } })).hits,
    1,
  );
});

test("native route handlers reject malformed, oversized and cross-origin mutation requests", async () => {
  const post = (body, headers = {}) =>
    routeRequest(
      new Request(base + "/api/gate/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body,
      }),
    );
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("[]")).status, 400);
  assert.equal(
    (await post("{}", { "Content-Type": "text/plain" })).status,
    415,
  );
  assert.equal((await post("x".repeat(102401))).status, 413);
  assert.equal(
    (await post("{}", { Origin: "https://evil.example" })).status,
    403,
  );
  assert.equal(
    (await post("{}", { "Sec-Fetch-Site": "cross-site" })).status,
    403,
  );
  const accepted = await post(JSON.stringify({ starId: "17-ari" }), {
    Origin: base,
  });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.headers.get("Cache-Control"), "no-store");
  assert.match(accepted.headers.getSetCookie()[0], /HttpOnly.*SameSite=Lax/i);
  const normalized = await routeRequest(
    new Request("http://localhost:3000/api/gate/unlock", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Host: "127.0.0.1:3000",
        Origin: base,
      },
      body: JSON.stringify({ starId: "17-ari" }),
    }),
  );
  assert.equal(normalized.status, 200);
  assert.equal(
    (await routeRequest(new Request(base + "/api/missing"))).status,
    404,
  );
  assert.equal(
    (
      await routeRequest(
        new Request(base + "/api/videos", { method: "DELETE" }),
      )
    ).status,
    405,
  );
});
test.after(async () => {
  const { closeDatabase } = await import("../src/server/db/client.js");
  await closeDatabase();
  await rm(directory, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
});
