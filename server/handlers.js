import { randomUUID, randomInt } from "node:crypto";
import { getPrisma, production } from "./db.js";
import {
  hash,
  token,
  passwordHash,
  passwordMatches,
  gateToken,
  validGate,
} from "./security.js";
import {
  cleanUser,
  cookie,
  createSession,
  fail,
  limit,
  roles,
} from "./auth.js";
import {
  emailField,
  field,
  getObjectUrl,
  listProjects,
  listUsers,
  listVideos,
  listSeries,
  seriesDto,
  seriesFields,
  projectFields,
  videoFields,
  videoDto,
  seriesInclude,
  projectInclude,
  projectDto,
  projectId,
} from "./resources.js";
import { seedDemo } from "./seed.js";
import { sendVerificationEmail } from "./mail.js";

export const health = async () => ({
  data: { ok: true, development: !production },
});
export const me = async ({ user }) => ({
  data: { user, development: !production },
});
export async function unlock({ body, address }) {
  await limit(`gate:${address}`, 30);
  if (body.starId !== "17-ari") throw fail(400, "还未找到正确的坐标");
  return {
    data: { unlocked: true },
    cookies: [cookie("arietis_gate", gateToken(), 1800)],
  };
}
export async function register({ body, cookies, address }) {
  if (!validGate(cookies.arietis_gate)) throw fail(403, "请先在星空中找到入口");
  const email = emailField(body),
    name = field(body, "name", 40),
    password = field(body, "password", 128);
  if (password.length < 10) throw fail(400, "密码至少需要 10 个字符");
  await limit(`register-ip:${address}`, 10);
  await limit(`register:${email}`, 3, 600000);
  const db = getPrisma();
  if (await db.user.findUnique({ where: { email }, select: { id: true } }))
    throw fail(409, "邮箱已注册，请直接登录");
  const code = String(randomInt(100000, 1000000)),
    id = randomUUID();
  const payload = JSON.stringify({
    name,
    password: await passwordHash(password),
  });
  await db.challenge.create({
    data: {
      id,
      email,
      code: hash(code),
      payload,
      expires: BigInt(Date.now() + 600000),
    },
  });
  try {
    if (process.env.RESEND_API_KEY) {
      await sendVerificationEmail(email, code);
    } else if (production) throw new Error("Mail not configured");
  } catch {
    await db.challenge.deleteMany({ where: { id } });
    throw fail(503, "邮件发送失败，请检查邮件服务配置后重试");
  }
  return {
    data: {
      challengeId: id,
      ...(!production && !process.env.RESEND_API_KEY
        ? { developmentCode: code }
        : {}),
      message: "验证码已发送，10 分钟内有效",
    },
  };
}
export async function verify({ body, address }) {
  await limit(`verify:${address}`, 30);
  const id = field(body, "challengeId", 100),
    code = field(body, "code", 6);
  const db = getPrisma();
  const [challenge] = await db.challenge.updateManyAndReturn({
    where: { id, expires: { gt: BigInt(Date.now()) }, attempts: { lt: 5 } },
    data: { attempts: { increment: 1 } },
  });
  if (!challenge || hash(code) !== challenge.code)
    throw fail(400, "验证码无效、过期或尝试次数过多");
  const saved = JSON.parse(challenge.payload);
  const user = {
    id: randomUUID(),
    email: challenge.email,
    name: saved.name,
    role:
      challenge.email === process.env.ADMIN_EMAIL?.trim().toLowerCase()
        ? "admin"
        : "user",
  };
  let session;
  try {
    session = await db.$transaction(async (tx) => {
      const claimed = await tx.challenge.deleteMany({ where: { id } });
      if (!claimed.count) throw fail(400, "此验证码已使用");
      const created = await tx.user.create({
        data: {
          ...user,
          password: saved.password,
          createdAt: BigInt(Date.now()),
        },
      });
      return createSession(created, tx);
    });
  } catch (error) {
    if (error.code === "P2002") throw fail(409, "邮箱已注册，请登录");
    throw error;
  }
  return {
    data: { user: session.user },
    cookies: [cookie("arietis_gate", "", 0), session.cookie],
  };
}
export async function login({ body, address }) {
  const email = emailField(body),
    password = field(body, "password", 128);
  await limit(`login-ip:${address}`, 30);
  await limit(`login:${email}`, 10);
  const user = await getPrisma().user.findUnique({ where: { email } });
  if (!user || !(await passwordMatches(password, user.password)))
    throw fail(401, "邮箱或密码不正确");
  if (user.role === "guest") throw fail(403, "此账号暂无站内访问权限");
  const session = await createSession(user);
  return { data: { user: session.user }, cookies: [session.cookie] };
}
export async function logout({ cookies }) {
  if (cookies.arietis_session)
    await getPrisma().session.deleteMany({
      where: { token: hash(cookies.arietis_session) },
    });
  return { data: { ok: true }, cookies: [cookie("arietis_session", "", 0)] };
}
export async function demo({ body }) {
  if (production) throw fail(404, "接口不存在");
  const role =
    roles.includes(body.role) && body.role !== "guest" ? body.role : "user";
  const id = `demo-${role}`;
  const user = await getPrisma().user.upsert({
    where: { id },
    create: {
      id,
      email: `${role}@example.invalid`,
      name: { user: "观星旅人", member: "字幕组成员", admin: "观测站管理员" }[
        role
      ],
      password: await passwordHash(token()),
      role,
      createdAt: BigInt(Date.now()),
    },
    update: {},
  });
  await seedDemo(user);
  const session = await createSession(user);
  return { data: { user: session.user }, cookies: [session.cookie] };
}
export const videos = async ({ user }) => ({
  data: { videos: await listVideos(user) },
});
export const series = async ({ user }) => ({
  data: { series: await listSeries(user) },
});
export async function createSeries({ body }) {
  const record = await getPrisma().series.create({
    data: { id: randomUUID(), ...seriesFields(body) },
    include: seriesInclude,
  });
  return { status: 201, data: { series: seriesDto(record) } };
}
export async function updateSeries({ body, params }) {
  const db = getPrisma();
  const existing = await db.series.findUnique({ where: { id: params.id } });
  if (!existing) throw fail(404, "系列不存在");
  const record = await db.series.update({
    where: { id: params.id },
    data: seriesFields(body, existing),
    include: seriesInclude,
  });
  return { data: { series: seriesDto(record) } };
}
export async function play({ params }) {
  const row = await getPrisma().video.findUnique({ where: { id: params.id } });
  if (!row) throw fail(404, "作品不存在");
  const video = row;
  if (!video.objectKey)
    throw fail(409, "此作品尚未配置 S3 视频文件，请由管理员绑定文件");
  const [url, subtitleUrl] = await Promise.all([
    getObjectUrl(video.objectKey),
    video.subtitleKey ? getObjectUrl(video.subtitleKey) : null,
  ]);
  return { data: { url, subtitleUrl, expiresIn: 14400 } };
}
async function resolveSeriesId(body, existing = null) {
  if (body.seriesId === undefined) return existing;
  if (body.seriesId === null || body.seriesId === "") return null;
  const id = field(body, "seriesId", 200);
  if (
    !(await getPrisma().series.findUnique({
      where: { id },
      select: { id: true },
    }))
  )
    throw fail(400, "所选系列不存在");
  return id;
}
export async function createVideo({ body, user }) {
  const seriesId = await resolveSeriesId(body);
  const video = await getPrisma().video.create({
    data: { id: randomUUID(), ...videoFields(body), seriesId },
  });
  return { status: 201, data: { video: videoDto(video, user) } };
}
export async function updateVideo({ body, params, user }) {
  const db = getPrisma(),
    existing = await db.video.findUnique({ where: { id: params.id } });
  if (!existing) throw fail(404, "作品不存在");
  const seriesId = await resolveSeriesId(body, existing.seriesId);
  const video = await db.video.update({
    where: { id: params.id },
    data: { ...videoFields(body, existing), seriesId },
  });
  return { data: { video: videoDto(video, user) } };
}
export const projects = async ({ user }) => ({
  data: { projects: await listProjects(user) },
});
export async function createProject({ body, user }) {
  const project = await getPrisma().project.create({
    data: { ...projectFields(body), createdBy: user.id },
    include: projectInclude,
  });
  return { status: 201, data: { project: projectDto(project) } };
}
export async function updateProject({ body, params }) {
  const db = getPrisma(),
    id = projectId(params.id),
    existing = await db.project.findUnique({ where: { id } });
  if (!existing) throw fail(404, "项目不存在");
  const project = await db.project.update({
    where: { id },
    data: projectFields(body, existing),
    include: projectInclude,
  });
  return { data: { project: projectDto(project) } };
}
export const users = async ({ user }) => ({
  data: { users: await listUsers(user) },
});
export async function updateUser({ body, params, user }) {
  const role = body.role;
  if (!roles.includes(role)) throw fail(400, "角色无效");
  if (params.id === user.id)
    throw fail(400, "不能修改自己的权限，避免失去管理入口");
  const updated = await getPrisma().$transaction(async (db) => {
    const changed = await db.user.updateMany({
      where: { id: params.id },
      data: { role },
    });
    if (!changed.count) throw fail(404, "用户不存在");
    await db.session.deleteMany({ where: { userId: params.id } });
    return db.user.findUnique({ where: { id: params.id } });
  });
  return { data: { user: cleanUser(updated) } };
}
