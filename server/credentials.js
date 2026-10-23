import { randomUUID } from "node:crypto";
import { getPrisma, production } from "./db.js";
import { hash, token, passwordHash, passwordMatches } from "./security.js";
import { cleanUser, fail, limit, roles } from "./auth.js";
import { emailField, field } from "./resources.js";
import { seedDemo } from "./seed.js";

export async function authenticatePassword(body, address) {
  const email = emailField(body),
    password = field(body, "password", 128);
  await limit(`login-ip:${address}`, 30);
  await limit(`login:${email}`, 10);
  const user = await getPrisma().user.findUnique({ where: { email } });
  if (!user || !(await passwordMatches(password, user.password)))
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

export async function authenticateDemo(body) {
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
  if (user.role === "guest") throw fail(403, "此账号暂无站内访问权限");
  return { ...cleanUser(user), authVersion: user.authVersion };
}
