import { randomUUID, randomInt } from "node:crypto";
import { getPrisma } from "../db/client.js";
import { production } from "../config.js";
import { sha256Hex, hashPassword, verifyPassword } from "../security.js";
import { cleanUser } from "../dto/users.js";
import { fail } from "../../lib/errors.js";
import { limit } from "./rate-limit.js";
import { validGate } from "./gate.js";
import { emailField, field, objectInput } from "../validation.js";
import { sendVerificationEmail } from "../mail/mail.js";
import { mailConfig } from "../mail/config.js";

export async function register(body, gate, address) {
  if (!validGate(gate)) throw fail(403, "请先在星空中找到入口");
  objectInput(body);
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
    password: await hashPassword(password),
  });
  await db.challenge.create({
    data: {
      id,
      email,
      code: sha256Hex(code),
      payload,
      expires: BigInt(Date.now() + 600000),
    },
  });
  let config;
  try {
    config = mailConfig();
    if (config) {
      await sendVerificationEmail(email, code, config);
    } else if (production) throw new Error("Mail not configured");
  } catch {
    await db.challenge.deleteMany({ where: { id } });
    throw fail(503, "邮件发送失败，请检查邮件服务配置后重试");
  }
  return {
    challengeId: id,
    ...(!production && !config ? { developmentCode: code } : {}),
    message: "验证码已发送，10 分钟内有效",
  };
}

export async function authenticatePassword(body, address) {
  const email = emailField(body),
    password = field(body, "password", 128);
  await limit(`login-ip:${address}`, 30);
  await limit(`login:${email}`, 10);
  const user = await getPrisma().user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.password)))
    throw fail(401, "邮箱或密码不正确");
  if (user.role === "guest") throw fail(403, "此账号暂无站内访问权限");
  return { ...cleanUser(user), authVersion: user.authVersion };
}

export async function verifyRegistration(body, address) {
  await limit(`verify:${address}`, 30);
  const id = field(body, "challengeId", 100),
    code = field(body, "code", 6);
  const db = getPrisma();
  const [challenge] = await db.challenge.updateManyAndReturn({
    where: { id, expires: { gt: BigInt(Date.now()) }, attempts: { lt: 5 } },
    data: { attempts: { increment: 1 } },
  });
  if (!challenge || sha256Hex(code) !== challenge.code)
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
  let createdUser;
  try {
    createdUser = await db.$transaction(async (tx) => {
      const claimed = await tx.challenge.deleteMany({ where: { id } });
      if (!claimed.count) throw fail(400, "此验证码已使用");
      const created = await tx.user.create({
        data: {
          ...user,
          password: saved.password,
          createdAt: BigInt(Date.now()),
        },
      });
      return created;
    });
  } catch (error) {
    if (error.code === "P2002") throw fail(409, "邮箱已注册，请登录");
    throw error;
  }
  return { ...cleanUser(createdUser), authVersion: createdUser.authVersion };
}
