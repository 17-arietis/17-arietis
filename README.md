# 17 Arietis · 星间观测站

Next.js 16 App Router + React 19 星空隐藏入口 / 字幕组项目管理 / 视频资源站。Vercel 部署页面与 Route Handlers，Cloudflare R2 私有桶保存视频和字幕，Auth.js 管理 JWT 会话，Prisma + libSQL 保存账号和项目，支持本地 SQLite 文件或 Turso 等远程 libSQL 服务。

## 本地运行

需要 Node.js 22.13+（推荐 Node 24 LTS）。

```sh
cp .env.example .env
npm install
npm run db:migrate
npm run dev
```

打开 http://127.0.0.1:3000 。首次进入为可拖拽星空，默认开启全天 88 个星座连线，目标为白羊座 η Ari / 17 Arietis。选中该星后可以注册；老用户使用快捷登录。快捷登录窗口始终只提供已有账号登录，即使曾经解锁，也不出现注册链接或注册提示。开发模式的角色预览按钮仅出现在选星解锁后的注册窗口；示例作品没有虚构的视频文件，会提示管理员配置 R2。示例数据仅在点击本地功能预览时写入。

本地无需云服务：示例配置为 `DATABASE_URL="file:./.local/arietis.sqlite"`，路径相对于项目根目录，也支持绝对文件路径。先执行迁移创建数据库结构；已有本地数据采用兼容的初始迁移保留。未配置邮件服务时，注册窗口展示开发验证码。配置 Resend 或 SMTP 后，本地也会真实发送邮件。生产环境不提供演示登录、不显示验证码。

```sh
npm test
npm run build
```

`npm run start` 启动生产构建，要求先配置数据库、密钥并执行迁移。Auth.js 会话迁移、AUTH_SECRET 配置和旧登录失效说明见 [JWT 迁移说明](docs/auth-jwt-migration.md)。数据库地址始终来自 `DATABASE_URL`，不会自动切换或回退。Next.js 自动读取 `.env` / `.env.local`；Prisma CLI 和迁移脚本读取根目录 `.env`。`APP_ORIGIN` 必须与实际访问地址一致（`localhost` 与 `127.0.0.1` 是不同源）。

开发环境未配置密钥时，会自动生成并复用 `.local/development-secret`，重启服务不会再更换登录密钥。此文件不提交到 Git。首次切换到持久密钥后，已有登录需要重新登录一次；入口页会通过现有会话接口清理失效 Cookie。显式配置 `AUTH_SECRET` 时仍需至少 32 个字符。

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

业务读写使用 Prisma 模型查询；验证码消费和账号创建，以及角色修改和 authVersion 递增使用事务。视频和项目均使用独立字段；`tags` 在 SQLite 中以 JSON 数组文本保存。项目任务、依赖和文件版本有独立数据表及数据库约束。没有引入 PostgreSQL 驱动或运行时自动建表。后续结构更新应生成新的迁移，不修改已应用的迁移文件。

## 本地管理用户和密码

在项目根目录配置 `.env` 并先执行 `npm run db:migrate`，无需启动网站即可直接管理用户：

```sh
# 创建管理员；随后在终端隐藏输入并确认密码
npm run user -- create --email admin@example.com --name "管理员" --role admin

# 修改昵称、邮箱和角色；只需提供要修改的字段
npm run user -- edit --email admin@example.com --name "新昵称" --new-email owner@example.com --role member

# 重设密码；随后在终端隐藏输入并确认密码
npm run user -- password --email owner@example.com

# 查看完整用法
npm run user -- --help
```

创建用户默认角色为 `user`，可选 `guest`、`user`、`member`、`admin`。昵称为 1–40 个字符，密码为 10–128 个字符，与网页登录规则一致。`--email` 用于定位已有账号，`--new-email` 用于修改邮箱；编辑时未指定的字段保持原值。创建和重设密码也支持 `--password "新密码"`，`edit` 可以用该参数同时修改资料和密码。

重设密码也支持 `npm run user -- password owner@example.com`。部分 Windows PowerShell 的 `npm.ps1` 会吞掉参数分隔符和 `--email`，命令已兼容其传入的邮箱位置参数；需要完整传递创建或编辑选项时，在 PowerShell 中使用 `npm.cmd run user -- ...`。

命令读取根目录 `.env`，已有环境变量优先；不会读取 `.env.local`，与迁移命令一致。操作的是 `DATABASE_URL` 指向的数据库，也支持从本地管理远程 libSQL / Turso。创建账号直接生效，不经过星空入口或邮件验证，角色以 `--role` 为准，不根据 `ADMIN_EMAIL` 自动提权。密码沿用网站的 scrypt 加盐哈希；修改邮箱、角色或密码会在同一事务内递增用户 authVersion，使旧 JWT 在后续请求中失效，并清除相关待验证注册记录。仅修改昵称时保留登录状态。重复邮箱、无效输入或不存在的账号会报错退出，不覆盖其他账号。

## 邮件注册

找到星空入口后提交邮箱、昵称和密码，服务端生成 6 位验证码，通过所选的 Resend API 或 SMTP 发送。验证码 10 分钟内有效、最多尝试 5 次，验证成功后创建账号并登录。验证码和密码均以哈希保存。邮件发送失败时删除本次待验证记录，返回可重试的错误。

使用 Resend 时，在项目根目录的 `.env` 中填写以下配置。

```dotenv
MAIL_PROVIDER=resend
RESEND_API_KEY=re_your_real_key
MAIL_FROM="17 Arietis <hello@your-verified-domain.com>"
```

已有部署只配置了 `RESEND_API_KEY` 和 `MAIL_FROM` 时，仍会使用 Resend。面向其他用户发信时，用已在 Resend 验证的域名设置发件人。[Resend 测试域名限制](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain)

使用第三方 SMTP 时，按服务商提供的信息填写以下配置。

```dotenv
MAIL_PROVIDER=smtp
MAIL_FROM="17 Arietis <verify@example.com>"
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_TLS_MODE=starttls
SMTP_USER=verify@example.com
SMTP_PASS="your-app-password"
```

`SMTP_TLS_MODE` 支持 `starttls` 和 `implicit`，常用端口分别为 587 和 465。使用服务商允许的发件地址，并按要求填写 SMTP 密码、应用专用密码或授权码。[Nodemailer SMTP 配置](https://nodemailer.com/smtp)

本地未选择服务且未填写发送凭证时，注册窗口会显示开发验证码。选择服务后，配置缺失或发送失败会返回 `503`。生产环境要求配置邮件服务。凭证通过本地 `.env` 或 Vercel 的同名服务端环境变量设置，避免使用 `NEXT_PUBLIC_` 前缀。配置后重启本地开发服务，或重新部署 Vercel 项目。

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
- `src/app/api/**/route.js`：原生 Next Route Handlers，提供 `/api/auth/*`、`/api/series`、`/api/videos`、`/api/projects`、`/api/users` 接口。
- `src/components`：React 客户端界面。Three.js 星空仅在需要时动态加载，动画和标签投影不逐帧触发 React 渲染。
- `src/server/auth/auth.js`：统一 Auth.js 配置、JWT/authVersion 校验和页面会话读取；登录 Cookie、CSRF 与续期由 Auth.js 管理。
- `src/server/auth/credentials.js`：密码登录、发起注册和验证码消费；`demo.js` 合并演示登录与示例数据；`gate.js` 管理独立的星空入口凭证；`rate-limit.js` 提供数据库限流。
- `src/server/services/series.js` / `videos.js` / `projects.js` / `users.js`：按领域组织数据库查询、创建、更新、输入校验和事务。受限业务入口在函数内部检查角色；API、Server Actions 与服务端页面调用服务函数。用户角色实际变化时才递增 `authVersion`，使旧 JWT 失效；重复提交相同角色保留登录状态。
- `src/server/dto/`：纯数据映射，按字段白名单生成输出、序列化日期和计算展示统计，不访问数据库或执行鉴权。视频服务根据权限选择普通展示或管理员编辑 DTO。测试辅助 CLI 继续直接通过 Prisma 管理数据库条目，仅复用用户 DTO 格式化输出。
- `src/server/http.js`：请求格式、来源检查、HTTP 响应和自有入口 Cookie；不手工解析 JWT，不配置业务角色。业务函数返回数据，路由负责 HTTP 状态码，Actions 负责表单反馈与页面刷新。
- `src/server/db/client.js` / `db/config.js`：Prisma 单例与数据库地址解析，供网站、CLI 和迁移工具共用；`config.js` 保存应用运行配置，`security.js` 提供 `sha256Hex`、`generateRandomSecret`、`hashPassword` 和 `verifyPassword`。
- `src/server/station.js` 提供首页摘要，`mail/mail.js` 负责邮件，`validation.js` 负责通用服务端输入校验。
- `src/server/storage/s3.js` 封装 S3 签名和对象读取，`storage/uploads.js` 管理上传凭据和对象元数据校验。`services/task-files.js` 和 `services/posters.js` 分别负责任务成果和封面的权限、内容检查及保存流程。详见[文件上传说明](docs/task-uploads.md)。
- `src/lib/`：环境无关的纯函数与共享定义，包括 `catalogue.js`、`roles.js`（角色定义、比较与权限断言）、`workflow.js` 和 `errors.js`，不能依赖服务端模块或读取环境变量。
- `prisma/schema.prisma` / `prisma/migrations`：数据模型与版本化迁移；`scripts/migrate-db.mjs` 应用迁移。
- `src/astro`、`public/data`：复用的真实星表、连线定义和轨道算法。

业务模块不导入页面、HTTP Handler 或 Server Action；页面和路由不直接访问 Prisma。前端只能引用 `src/lib` 或通过 Server Action 边界调用服务端，`tests/module-boundaries.test.js` 检查这些边界。前端使用 `@/` 别名，直接由 Node 执行的服务端、路由、脚本与测试使用带扩展名的相对导入。核心模块保留 Node 可执行性，不依赖单独的会话管理封装。

用户页面与 API 使用动态请求处理；API 明确返回 `Cache-Control: no-store`。站内导航关闭预取，避免提前读取受限页面数据。视频流仍由浏览器直接从 S3 读取。

点击视频卡片会进入独立播放页 `/station/videos/[id]`。播放页沿用观测站浅色导航，右侧显示同系列选集（发布时间从早到晚），支持播放/暂停、进度拖动、快进快退 10 秒、音量、倍速、字幕、宽屏、全屏及浏览器支持时的画中画。播放器聚焦时可用空格、左右键、M、F 操作；表单控件保留原有键盘行为。自动下一集开关在当前浏览器会话内保存，只会自动跳转到紧邻且配置了本站片源的下一集。

播放地址仍通过原有受保护接口获取，切换页面时取消未完成请求；加载失败可重新获取地址。外部来源、暂无片源、字幕失败分别处理，不提供虚假的清晰度切换。管理员可在播放页继续编辑视频；普通用户的页面数据不包含私有对象路径。独立设计候选不打包进主项目。

## 系列和视频元信息

正式资源站从数据库读取内容。Series 保存名称、简介、封面地址、分类、标签、排序及创建/更新时间；已移除副标题、更新频率、推荐和连载状态。首页按系列排序取首项。

Video 已展开为独立列：id、title、series_id、episode、duration、object_key、subtitle_key、poster、external_url、tags、published_at；已移除 payload、副标题、简介、分类和年份。管理员表单与接口同步采用新字段，普通用户接口仍隐藏 S3 私有文件路径。

项目使用 projects、tasks、task_dependencies、task_files 四表结构，详细说明见 [数据表说明](docs/database-schema.md)。项目进度由 done 任务数 / 总任务数计算，阶段进度和成员列表同样从任务读取，不再提供手动进度滑块。创建人取当前会话用户。

制作工坊支持全部项目、我参与的和我发布的视图。只有发布者或管理员可编辑项目，成员可以认领翻译、时轴、校对的时间段或整集压制任务；后序等待覆盖对应范围的全部前序完成。负责人自行确认任务完成，管理员可重分配和退回任务。业务通过 Server Actions 调用项目和任务服务，没有新增 HTTP API。新项目须填写视频总时长，旧项目补齐后才开放参与。

执行 npm run db:generate 后再执行 npm run db:migrate，并重启服务。迁移前备份数据库。此次迁移会按要求删除字段；旧项目的期号并入标题，阶段转换成未指定时间段和认领人的任务。旧数据无创建人，使用不可登录的“历史项目迁移”账户标记；原始信息保留在迁移前的数据库备份里。

## Vercel 部署

1. 将代码提交到自己的 Git 仓库，在 Vercel 导入，选择 Next.js，Node.js 24，构建 `npm run build`；输出目录使用框架默认值，不设置 `dist`，不再配置旧 SPA 重写。页面和 `src/app/api` 会自动部署。
2. 创建 Turso 或其他远程 libSQL 数据库，在 Vercel 配置 `DATABASE_URL` 和 `TURSO_AUTH_TOKEN`。本地迁移命令使用同名配置，首次上线前对目标数据库执行 `npm run db:migrate`；结构更新也通过该命令部署。
3. 配置下表中的环境变量。预览部署也需要自己的 `APP_ORIGIN`，必须与浏览器使用的 origin 一致。建议预览使用独立数据库与桶。
4. 重新部署，在正式域名完成一次隐藏入口 + 邮箱验证。邮箱必须与 `ADMIN_EMAIL` 相同，该账号首次注册时成为管理员；其他新账号均为普通用户。修改 `ADMIN_EMAIL` 不会自动改变已有用户权限。
5. 为私有桶配置读写权限和下方 CORS 规则。通过任务详情上传成果，在资源编辑器上传封面。压制成果保存后自动发布，管理员也可手动绑定已有视频和播放器字幕的对象路径。

| 环境变量               | 用途                                                          |
| ---------------------- | ------------------------------------------------------------- |
| `APP_ORIGIN`           | 正式访问源，例如 `https://your-site.vercel.app`，不要末尾斜杠 |
| `DATABASE_URL`         | 本地 `file:` 路径或远程 libSQL 地址；Vercel 使用远程地址      |
| `TURSO_AUTH_TOKEN`     | Turso 数据库访问令牌；本地文件可留空                          |
| `AUTH_SECRET`          | 至少 32 个字符的随机密钥，用于 Auth.js 加密 JWT；各实例保持一致 |
| `REGISTER_SESSION_SECRET` | 至少 32 个字符的随机密钥，用于签名星空注册入口 Cookie；各实例保持一致 |
| `ADMIN_EMAIL`          | 初始管理员邮箱，必须实际验证所有权                            |
| `MAIL_PROVIDER`        | `resend` 或 `smtp`，决定注册验证码的发送方式                   |
| `MAIL_FROM`            | 所选服务允许使用的发件人                                      |
| `RESEND_API_KEY`       | Resend 邮件 API key                                           |
| `SMTP_HOST`、`SMTP_PORT` | SMTP 服务器主机名和端口                                      |
| `SMTP_TLS_MODE`        | `starttls` 或 `implicit`                                      |
| `SMTP_USER`、`SMTP_PASS` | SMTP 账号和密码或应用授权码                                  |
| `S3_ENDPOINT`          | S3 兼容存储的完整 HTTPS 端点                                   |
| `S3_ACCESS_KEY_ID`     | 访问密钥 ID                                                   |
| `S3_SECRET_ACCESS_KEY` | 访问密钥                                                      |
| `S3_BUCKET`            | 存储桶名称                                                    |

只在 Vercel 服务端环境变量中配置凭证，不能使用 `NEXT_PUBLIC_` 前缀。`.env.example` 可复制为 `.env` 用于本地连接，`.env` 不提交。

升级已有部署时，将 `SESSION_SECRET` 原值填入 `REGISTER_SESSION_SECRET` 后重新部署，已签发的入口 Cookie 可继续用到过期。

## S3 存储

任务成果和封面经浏览器签名直传到私有桶，服务端凭据需要目标桶的对象读取、写入权限。视频播放、成果下载和封面访问均按权限签发临时 GET 地址。

视频推荐使用浏览器可播放的 MP4（H.264/AAC）或 WebM。时轴和校对的 ASS 成果按 `text/plain` 存储，供下载和校对比较。播放器外挂字幕使用单独的 WebVTT（`.vtt`，`text/vtt`），管理员可在视频记录中填写完整对象路径。

站内新封面通过上传凭据绑定资源，保存为 `/covers/...`。登录用户通过该路径跳转至签名地址。管理员的元数据 API 兼容原有 HTTPS 外链和站内静态资产路径。

R2 桶 CORS 示例，域名替换为正式站点与需要的预览站点：

```json
[
  {
    "AllowedOrigins": ["https://your-site.vercel.app"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Range", "Content-Type", "If-None-Match", "x-amz-*"],
    "ExposeHeaders": [
      "Content-Length",
      "Content-Range",
      "Accept-Ranges",
      "ETag"
    ],
    "MaxAgeSeconds": 3600
  }
]
```

播放接口先验证登录，再签发有效期 4 小时的 R2 URL，以覆盖长视频和拖动播放的新 Range 请求。该链接在有效期内可被持有者使用；更改权限会注销该用户会话，但已签发链接需等待到期。此方案不是 DRM。不能把 R2 私有桶开启公共访问。

没有外挂字幕时使用原生视频加载，无需额外设置 CORS 即可播放；外挂字幕启用匿名跨域加载，需要按上方示例允许站点来源。

## 权限和边界

### 任务成果上传

任务详情支持翻译 TXT、时轴与校对 ASS（最大 10 MiB），压制支持 MP4、MKV、WebM、MOV、M4V（小于 5 GiB）。推荐 MP4/WebM，其他容器或编码可能需要下载播放。上传保留历史版本，不自动完成任务；负责人或管理员可上传，字幕组成员可下载。

压制上传成功后会创建站内可见的视频详情页。当前压制负责人和管理员可以编辑该视频的信息；新版本仅替换片源，保留已编辑的信息。存储路径只允许管理员直接修改，负责人需返回任务上传新版本。

封面和任务成果分别申请上传凭据，共用有效期一小时的签名 PUT。签名绑定 `Content-Type` 和 `If-None-Match: *`，要求存储服务支持条件写入。上传后服务端核对大小、MIME 和文件内容，再保存记录。工序、路径和发布行为由服务端确定。

新上传直接写入 `task-files/` 或 `covers/`。历史 `pending/` 对象可继续通过生命周期规则回收。正式路径应保留已入库的对象；上传成功但保存失败的未引用对象需结合数据库记录清理，并等待上传凭据过期。当前没有自动清理未引用对象的任务。自动化测试模拟存储服务，部署时仍需验证真实存储 CORS、条件写入与播放兼容性。

| 角色              | 成片 | 项目进度 | 编辑项目 | 发布资源 | 编辑用户权限 |
| ----------------- | ---- | -------- | -------- | -------- | ------------ |
| 游客 / 无权限账号 | —    | —        | —        | —        | —            |
| 普通用户          | ✓    | —        | —        | —        | —            |
| 字幕组成员        | ✓    | ✓        | ✓        | —        | —            |
| 管理员            | ✓    | ✓        | ✓        | ✓        | ✓            |

角色在每次 API 请求中从数据库读取，不信任前端角色。权限修改会递增目标用户的 authVersion，使旧 JWT 在后续请求中失效；管理员不能修改自己的权限。密码使用带独立随机盐的 scrypt；会话由 Auth.js 管理，使用加密 JWT 和 HttpOnly + SameSite Cookie，HTTPS 下启用 Secure。数据库不再保存 Session。普通退出只清除当前浏览器 Cookie，不撤销其他设备或事先复制的 JWT。注册验证码 10 分钟有效、最多尝试 5 次，登录/注册限流保存在数据库中。

星空入口属于可发现的前端谜题。公开 JavaScript 必然包含目标星和解谜逻辑，不能作为防恶意注册的秘密或真正授权措施；邮箱验证与服务端权限负责实际数据访问控制。

当前 `/api/gate/unlock` 接受固定星号，已有签名凭证仅校验有效期，没有实现一次性消费和浏览会话绑定，不能抵御仿造完整解锁流程。动态鉴权的讨论方案见 `docs/registration-gate-design.md`；该方案尚未实现，当前接口行为保持原样。

本版本没有找回密码、邀请审批、多人编辑冲突处理、文件转码或分片上传。视频源文件应预先转换为可播放格式。正式服务还应按运行需要配置数据库备份及邮件域名。

## 参考

星表包含 HYG v4.1 中 8,870 颗具有 HIP 编号且视星等 ≤ 6.5 的恒星。使用 J2000 赤道坐标，不模拟恒星自行。衍生数据遵循 CC BY-SA 4.0，署名与改动说明见 `public/data/ATTRIBUTION.md`。需要重建星表时，先下载官方 CSV，再运行 `node scripts/import-stars.mjs path/to/hygdata_v41.csv`。

- [Vercel Node.js Functions](https://vercel.com/docs/functions/runtimes/node-js)
- [Cloudflare R2 预签名 URL](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
- 星图数据和轨道近似的来源、精度范围见 `src/astro` 和 `public/data` 中的说明。
