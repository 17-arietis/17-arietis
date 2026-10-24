import "dotenv/config";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import { clearLine, cursorTo, moveCursor } from "node:readline";
import { Writable } from "node:stream";
import { getPrisma, closeDatabase } from "../src/server/db/client.js";
import { cleanUser } from "../src/server/dto/users.js";
import { fail } from "../src/lib/errors.js";
import { roles } from "../src/lib/roles.js";
import { emailField, field } from "../src/server/validation.js";
import { hashPassword } from "../src/server/security.js";

const help = `本地用户管理（读取根目录 .env 和当前环境变量中的 DATABASE_URL）

创建用户：
  npm run user -- create --email user@example.com --name "昵称" [--role user]
编辑用户：
  npm run user -- edit --email user@example.com [--name "新昵称"] [--new-email new@example.com] [--role member]
重设密码：
  npm run user -- password --email user@example.com
  npm run user -- password user@example.com

角色：guest / user / member / admin；创建时默认 user。
创建和重设密码时默认隐藏输入并确认，也可用 --password "新密码"。
edit 只有提供 --password 时才修改密码；其余未指定字段保持原值。
密码为 10–128 个字符，昵称为 1–40 个字符。
直接写入配置的数据库，无需启动网站或邮件验证；请先执行 npm run db:migrate。
修改邮箱、角色或密码会注销该用户的所有旧会话。
`;

async function promptPassword() {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw fail(400, "当前终端无法交互输入，请使用 --password 指定密码");
  let muted = false;
  let prompt = "";
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) process.stdout.write(chunk, encoding);
      callback();
    },
  });
  const terminal = createInterface({ input: process.stdin, output, terminal: true });
  function renderMask(_character, key) {
    if (!muted || key?.name === "return" || key?.name === "enter" ||
      (key?.ctrl && ["c", "d"].includes(key.name))) return;
    // Readline has already applied the keystroke. Redraw only stars, including
    // after backspace, paste and cursor edits; never send its raw line to stdout.
    cursorTo(process.stdout, 0);
    clearLine(process.stdout, 0);
    process.stdout.write(prompt + "*".repeat(Array.from(terminal.line).length));
    const suffixLength = Array.from(terminal.line.slice(terminal.cursor)).length;
    if (suffixLength) moveCursor(process.stdout, -suffixLength, 0);
  }
  process.stdin.on("keypress", renderMask);
  const controller = new AbortController();
  terminal.on("SIGINT", () => controller.abort());
  terminal.on("close", () => controller.abort());
  async function question(label) {
    prompt = label;
    const answer = terminal.question(label, { signal: controller.signal });
    muted = true;
    try {
      return await answer;
    } finally {
      muted = false;
      process.stdout.write("\n");
    }
  }
  try {
    const password = await question("新密码：");
    if (password !== (await question("再次输入密码：")))
      throw fail(400, "两次输入的密码不一致，未保存");
    return password;
  } catch (error) {
    if (controller.signal.aborted) throw fail(400, "已取消，未保存");
    throw error;
  } finally {
    process.stdin.removeListener("keypress", renderMask);
    terminal.close();
    output.end();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      email: { type: "string" },
      "new-email": { type: "string" },
      name: { type: "string" },
      role: { type: "string" },
      password: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help || (!positionals.length && !Object.keys(values).length)) {
    console.log(help);
    return;
  }
  const [action, positionalEmail] = positionals;
  if (!["create", "edit", "password"].includes(action))
    throw fail(400, `不支持的动作："${action}"\n请指定 create、edit 或 password；使用 npm run user -- --help 查看用法`);
  // Some PowerShell npm.ps1 launchers consume `--`, so npm removes --email
  // and forwards its value as a positional argument. Accept that reset syntax.
  if (action === "password" && positionals.length === 2 && values.email === undefined) {
    values.email = positionalEmail;
  } else if (positionals.length !== 1) {
    throw fail(400, "多余的位置参数；重设密码请使用 password --email 邮箱 或 password 邮箱，邮箱只能指定一次");
  }
  if (action === "create" && values["new-email"] !== undefined)
    throw fail(400, "创建用户请使用 --email，不能使用 --new-email");
  if (action === "password" && ["name", "role", "new-email"].some((key) => values[key] !== undefined))
    throw fail(400, "password 仅接受 --email 和 --password；编辑资料请使用 edit");

  const email = emailField(values);
  const data = {};
  if (action === "create" || values.name !== undefined)
    data.name = field(values, "name", 40);
  if (values["new-email"] !== undefined)
    data.email = emailField({ email: values["new-email"] });
  if (action === "create" || values.role !== undefined) {
    data.role = values.role ?? "user";
    if (!roles.includes(data.role)) throw fail(400, "角色必须为 guest、user、member 或 admin");
  }
  if (action !== "edit" || values.password !== undefined) {
    const password = field({ password: values.password ?? (await promptPassword()) }, "password", 128);
    if (password.length < 10) throw fail(400, "密码至少需要 10 个字符");
    data.password = await hashPassword(password);
  }
  if (!Object.keys(data).length)
    throw fail(400, "请指定要修改的 --name、--new-email、--role 或 --password");

  const db = getPrisma();
  const result = await db.$transaction(async (tx) => {
    if (action === "create") {
      const user = await tx.user.create({
        data: { ...data, id: randomUUID(), email, createdAt: BigInt(Date.now()) },
      });
      // Pending registrations must not retain an old password for this address.
      await tx.challenge.deleteMany({ where: { email } });
      return { user, revoked: false };
    }
    const existing = await tx.user.findUnique({ where: { email } });
    if (!existing) throw fail(404, "用户不存在，请检查 --email 或使用 create 创建");
    const revoked = data.password !== undefined ||
      (data.email !== undefined && data.email !== existing.email) ||
      (data.role !== undefined && data.role !== existing.role);
    const user = await tx.user.update({
      where: { id: existing.id },
      data: { ...data, ...(revoked ? { authVersion: { increment: 1 } } : {}) },
    });
    if (revoked) {
      await tx.challenge.deleteMany({ where: { email: { in: [email, user.email] } } });
    }
    return { user, revoked };
  });
  console.log(action === "create" ? "用户已创建" : "用户已更新");
  console.log(JSON.stringify(cleanUser(result.user), null, 2));
  if (result.revoked) console.log("旧会话已注销，请使用新资料重新登录。");
}

try {
  await main();
} catch (error) {
  const message = error.status || error.code?.startsWith("ERR_PARSE_ARGS")
    ? error.message
    : error.code === "P2002"
      ? "邮箱已被使用，未保存；编辑已有用户请使用 edit"
      : "操作失败，请检查 DATABASE_URL、数据库连接及迁移状态（npm run db:migrate）";
  console.error(message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
