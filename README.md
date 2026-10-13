# 17 Arietis · 星间观测站

Next.js 16 App Router + React 19 星空隐藏入口 / 字幕组项目管理 / 视频资源站。Vercel 部署页面与 Route Handlers，Cloudflare R2 私有桶保存视频和字幕，Prisma + libSQL 保存账号、会话和项目，支持本地 SQLite 文件或 Turso 等远程 libSQL 服务。

## 本地运行

需要 Node.js 22.13+（推荐 Node 24 LTS）。

```sh
cp .env.example .env
npm install
npm run db:migrate
npm run dev
```

打开 http://127.0.0.1:3000 。首次进入为可拖拽星空，默认开启全天 88 个星座连线，目标为白羊座 η Ari / 17 Arietis。选中该星后可以注册；老用户使用快捷登录。快捷登录窗口始终只提供已有账号登录，即使曾经解锁，也不出现注册链接或注册提示。开发模式的角色预览按钮仅出现在选星解锁后的注册窗口；示例作品没有虚构的视频文件，会提示管理员配置 R2。示例数据仅在点击本地功能预览时写入。

本地无需云服务：示例配置为 `DATABASE_URL="file:./.local/arietis.sqlite"`，路径相对于项目根目录，也支持绝对文件路径。先执行迁移创建数据库结构；已有本地数据采用兼容的初始迁移保留。未配置邮件服务时，注册窗口展示开发验证码。配置 `RESEND_API_KEY` 后本地也会真实发送邮件。生产环境不提供演示登录、不显示验证码。

```sh
npm test
npm run build
```

`npm run start` 启动生产构建，要求先配置数据库、密钥并执行迁移。数据库地址始终来自 `DATABASE_URL`，不会自动切换或回退。Next.js 自动读取 `.env` / `.env.local`；Prisma CLI 和迁移脚本读取根目录 `.env`。`APP_ORIGIN` 必须与实际访问地址一致（`localhost` 与 `127.0.0.1` 是不同源）。

## 数据库配置和迁移

本地文件：

```dotenv
DATABASE_URL="file:./.local/arietis.sqlite"
TURSO_AUTH_TOKEN=
```

Turso / 远程 libSQL：

```dotenv
DATABASE_URL="libsql://your-database.turso.io"
TURSO_AUTH_TOKEN="your-database-token"
```

自建 libSQL 服务也可使用 `http://` 或 `https://` 地址。切换地址后重启服务；这只是切换连接，不会自动把本地数据上传到远程。Vercel 必须使用远程服务，本地文件无法持久保存。

```sh
npm run db:generate   # 根据 prisma/schema.prisma 生成客户端
npm run db:migrate    # 将 prisma/migrations 应用到 DATABASE_URL 指向的数据库
npm run db:status     # 查看迁移状态
```

数据库连接采用与参考项目相同的 `PrismaLibSQL` 适配器，运行时和 `prisma.config.ts` 使用同一配置。CLI 使用适配器模式，迁移命令先初始化标准 Prisma 迁移记录表，再运行 `prisma migrate deploy`，本地文件和远程服务走相同流程。构建和安装自动生成 Prisma Client；构建不会执行数据库迁移。

业务读写使用 Prisma 模型查询；验证码消费、账号和会话创建，以及角色修改和会话注销使用事务。视频和项目保留现有 JSON 文本字段，迁移不重写资源数据。没有引入 PostgreSQL 驱动或运行时自动建表。后续结构更新应生成新的迁移，不修改已应用的迁移文件。

## 邮件注册

找到星空入口后提交邮箱、昵称和密码，服务端生成 6 位验证码并通过 Resend SDK 发送。验证码 10 分钟内有效、最多尝试 5 次；验证成功后创建账号并登录。验证码和密码均以哈希保存。邮件发送失败时删除本次待验证记录，返回可重试的错误。

在项目根目录 `.env` 中填写：

```dotenv
RESEND_API_KEY=re_your_real_key
MAIL_FROM="17 Arietis <hello@your-verified-domain.com>"
```

Next.js 自动把 `.env` 加载到服务端 `process.env`；API key 不写入代码，也不使用 `NEXT_PUBLIC_` 前缀。填入配置后重启本地开发服务。Vercel 使用项目环境变量配置同名值并重新部署。

本地未填写 key 时继续显示开发验证码，不发送邮件；配置 key 后改为真实邮件验证，页面不再显示验证码。`onboarding@resend.dev` 仅能发送测试邮件到 Resend 账号邮箱；面向其他用户注册，需要验证自己的发信域名并更新 `MAIL_FROM`。[Resend 测试域名限制](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)

## 调整 favicon 星点和罗盘大小

在项目目录运行：

```sh
npm run favicon:scale -- 2     # 星点和罗盘都放大两倍
npm run favicon:scale -- 0.5   # 星点和罗盘都缩小一半
npm run favicon:scale -- 1     # 恢复原始大小
```

脚本直接覆盖 `public/favicon.svg`，同一倍率同时改变星点半径和罗盘大小，保持位置、连线、透明背景及罗盘颜色。倍率始终相对于首次运行时保存的原始半径和罗盘缩放值，不会在上次结果上累积缩放。也可以在任意目录执行 `node /path/to/scripts/scale-favicon-stars.mjs 2`。

本地服务能直接读取覆盖后的 favicon，无需重启。刷新网页即可；若浏览器仍缓存旧图标，可以强制刷新或重新打开标签页。Vercel 部署需在修改文件后重新部署。

## 代码结构

- `src/app/page.jsx`：匿名星空首页；已有权限用户自动进入站内，可用 `/?sky=1` 返回星空。
- `src/app/station/*/page.jsx`：观测站、影像档案、制作工坊和成员管理的独立服务端页面，每次请求检查角色并读取初始数据。
- `src/app/api/**/route.js`：原生 Next Route Handlers，保留 `/api/auth/*`、`/api/videos`、`/api/projects`、`/api/users` 接口协议。
- `src/components`：React 客户端界面。Three.js 星空仅在需要时动态加载，动画和标签投影不逐帧触发 React 渲染。
- `src/lib/session.js` / `station.jsx`：服务端会话、页面权限和初始数据读取。请求内去重，不跨用户缓存。
- `server/auth.js` / `http.js` / `handlers.js` / `resources.js`：共享会话、请求校验与业务服务；API 和页面共用角色规则。
- `server/db.js` / `database-config.js`：Prisma 单例与 libSQL 地址配置；开发热更新复用客户端。
- `prisma/schema.prisma` / `prisma/migrations`：数据模型与版本化迁移；`scripts/migrate-db.mjs` 应用迁移。
- `server/security.js`：密码和令牌处理，开发热更新复用签名密钥。
- `src/astro`、`public/data`：复用的真实星表、连线定义和轨道算法。

用户页面与 API 使用动态请求处理；API 明确返回 `Cache-Control: no-store`。站内导航关闭预取，避免提前读取受限页面数据。视频流仍由浏览器直接从 R2 读取。

## Vercel 部署

1. 将代码提交到自己的 Git 仓库，在 Vercel 导入，选择 Next.js，Node.js 24，构建 `npm run build`；输出目录使用框架默认值，不设置 `dist`，不再配置旧 SPA 重写。页面和 `src/app/api` 会自动部署。
2. 创建 Turso 或其他远程 libSQL 数据库，在 Vercel 配置 `DATABASE_URL` 和 `TURSO_AUTH_TOKEN`。本地迁移命令使用同名配置，首次上线前对目标数据库执行 `npm run db:migrate`；结构更新也通过该命令部署。
3. 配置下表中的环境变量。预览部署也需要自己的 `APP_ORIGIN`，必须与浏览器使用的 origin 一致。建议预览使用独立数据库与桶。
4. 重新部署，在正式域名完成一次隐藏入口 + 邮箱验证。邮箱必须与 `ADMIN_EMAIL` 相同，该账号首次注册时成为管理员；其他新账号均为普通用户。修改 `ADMIN_EMAIL` 不会自动改变已有用户权限。
5. 管理员添加视频，填写 R2 object key；成员可创建和更新制作项目。视频与资产用 Cloudflare 控制台上传到桶中；本站不经 Vercel 代理大型文件。

| 环境变量 | 用途 |
| --- | --- |
| `APP_ORIGIN` | 正式访问源，例如 `https://your-site.vercel.app`，不要末尾斜杠 |
| `DATABASE_URL` | 本地 `file:` 路径或远程 libSQL 地址；Vercel 使用远程地址 |
| `TURSO_AUTH_TOKEN` | Turso 数据库访问令牌；本地文件可留空 |
| `SESSION_SECRET` | 至少 32 字节随机密钥，用于签名入口 cookie |
| `ADMIN_EMAIL` | 初始管理员邮箱，必须实际验证所有权 |
| `RESEND_API_KEY` | Resend 邮件 API key |
| `MAIL_FROM` | 已在 Resend 验证域名的发件人 |
| `R2_ACCOUNT_ID` | Cloudflare 账号 ID |
| `R2_ACCESS_KEY_ID` | R2 S3 API 访问密钥 ID |
| `R2_SECRET_ACCESS_KEY` | R2 S3 API 密钥 |
| `R2_BUCKET` | 私有桶名称 |

只在 Vercel 服务端环境变量中配置凭证，不能使用 `NEXT_PUBLIC_` 前缀。`.env.example` 可复制为 `.env` 用于本地连接，`.env` 不提交。

## R2 设置

桶保持私有，使用只允许目标桶读取的 S3 API token。视频采用浏览器可播放的 MP4（H.264/AAC）或 WebM；字幕使用 WebVTT (`.vtt`, `Content-Type: text/vtt`)。直接填写 `videos/episode-01.mp4` 这样的 object key，不填写公开下载地址。

生产封面可填写 R2 独立公开资产桶的 HTTPS 自定义域名地址（封面本身无访问控制）；受限视频和字幕必须放在私有桶。仓库里的 SVG 海报和 logo 是 UI 演示资产。

R2 桶 CORS 示例，域名替换为正式站点与需要的预览站点：

```json
[
  {
    "AllowedOrigins": ["https://your-site.vercel.app"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range"],
    "ExposeHeaders": ["Content-Length", "Content-Range", "Accept-Ranges", "ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

播放接口先验证登录，再签发有效期 4 小时的 R2 URL，以覆盖长视频和拖动播放的新 Range 请求。该链接在有效期内可被持有者使用；更改权限会注销该用户会话，但已签发链接需等待到期。此方案不是 DRM。不能把 R2 私有桶开启公共访问。

## 权限和边界

| 角色 | 成片 | 项目进度 | 编辑项目 | 发布资源 | 编辑用户权限 |
| --- | --- | --- | --- | --- | --- |
| 游客 / 无权限账号 | — | — | — | — | — |
| 普通用户 | ✓ | — | — | — | — |
| 字幕组成员 | ✓ | ✓ | ✓ | — | — |
| 管理员 | ✓ | ✓ | ✓ | ✓ | ✓ |

角色在每次 API 请求中从数据库读取，不信任前端角色。权限修改会清除目标用户会话，管理员不能修改自己的权限。密码使用带独立随机盐的 scrypt；会话使用随机 token，只保存其 SHA-256 摘要，cookie 为 HttpOnly + SameSite，生产启用 Secure。注册验证码 10 分钟有效、最多尝试 5 次，登录/注册限流保存在数据库中。

星空入口属于可发现的前端谜题。公开 JavaScript 必然包含目标星和解谜逻辑，不能作为防恶意注册的秘密或真正授权措施；邮箱验证与服务端权限负责实际数据访问控制。

当前 `/api/gate/unlock` 接受固定星号，已有签名凭证仅校验有效期，没有实现一次性消费和浏览会话绑定，不能抵御仿造完整解锁流程。动态鉴权的讨论方案见 `docs/registration-gate-design.md`；该方案尚未实现，当前接口行为保持原样。

本版本没有找回密码、邀请审批、多人编辑冲突处理、文件转码或分片上传。视频源文件应预先转换为可播放格式。正式服务还应按运行需要配置数据库备份及邮件域名。

## 参考

星表包含 HYG v4.1 中 8,870 颗具有 HIP 编号且视星等 ≤ 6.5 的恒星。使用 J2000 赤道坐标，不模拟恒星自行。衍生数据遵循 CC BY-SA 4.0，署名与改动说明见 `public/data/ATTRIBUTION.md`。需要重建星表时，先下载官方 CSV，再运行 `node scripts/import-stars.mjs path/to/hygdata_v41.csv`。

- [Vercel Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js)
- [Cloudflare R2 预签名 URL](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
- 星图数据和轨道近似的来源、精度范围见 `src/astro` 和 `public/data` 中的说明。
