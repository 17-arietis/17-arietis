# 注册入口的动态鉴权方案（讨论稿，尚未实现）

## 当前状态

快捷登录 UI 与注册 UI 已分开。`/api/auth/login` 只验证已有账号的邮箱和密码，不创建账号。注册通过 `/api/auth/register` 和 `/api/auth/verify` 完成。

当前解锁接口只校验 `starId === '17-ari'`，返回包含到期时间的签名 cookie。虽然没有该 cookie 的直接注册请求会被拒绝，但知道星号的人可以构造解锁请求，取得 cookie，再调用注册。这是当前实现的具体边界。签名避免伪造凭证，却不证明真实选星；该 cookie 也尚未绑定浏览会话或一次性消费。

## 推荐流程

1. 进入星空时，服务器建立匿名浏览会话，以 Secure、HttpOnly、SameSite cookie 标识，生成短时随机 challenge。challenge 与该会话关联，保存在共享数据库中，不使用 Vercel 实例内存作为唯一存储。
2. 用户选中天体时，前端上报天体选择与 challenge。服务端验证会话、有效期、尝试次数和目标星；目标判断放在服务端，不再把固定 `starId` 当作授权凭据。错误尝试消耗次数，超限或过期需要刷新 challenge。
3. 成功后签发高熵、短时（例如 5 分钟）、仅限注册用途的随机 ticket。数据库仅存 ticket 摘要，绑定该匿名会话；cookie 对 JavaScript 不可读。注册页面只在成功响应后打开。
4. 提交注册时，服务端再次核验 ticket，原子地消费它并建立待验证注册记录。邮箱验证码绑定这条记录与会话。重复提交、并发提交、换会话、过期或已使用 ticket 均拒绝。邮件发送失败要允许受控重试，不能导致 ticket 无限重放或用户被困住。
5. 邮箱验证成功后创建普通用户，清理注册凭证。注册验证码的重发由待验证记录授权并限流，不要求重新找星。已有账号仍可快捷登录，不要求每次解谜。

可以把 ticket 放在随机注册 URL 中，但 URL 容易出现在历史、日志、截图及 Referer 中。优先采用固定接口 + HttpOnly cookie；改变路径名称没有额外的可靠鉴权价值。

## 能防住什么

- 未取得注册资格就直接请求注册接口。
- 复制旧请求、使用过期凭证、并发重复消费。
- 把 ticket 单独复制到另一匿名会话。
- 在有效期内反复使用同一 ticket 创建多个账号。

不能声称绑定了“同一台物理设备”：能完整控制浏览器、拿到整套会话或运行自动化的人仍可执行相同协议。硬绑定 IP 会误伤移动网络和代理切换，也不能证明点击动作。

## 无法保证真实的人类点击

普通网页不能向服务器提供不可伪造的证据，证明真人确实拖动星空并亲手点击了指定像素。前端目标星、事件、视角、鼠标轨迹和请求协议可观察或模拟。`event.isTrusted`、代码混淆、隐藏接口或更换接口路径都不能作为服务器授权依据。

若主要目标是阻挡批量脚本，可在发 ticket 前增加服务端验证的 Turnstile、限流以及注册配额；Turnstile 本身也不证明用户点击过那颗星。若主要目标是限制加入字幕组社区的人群，应增加一次性邀请码或管理员审批。两者都比试图证明前端点击更符合目标。

## 参考

- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)：服务端校验、默认拒绝、每个请求重新授权。
- [Cloudflare Turnstile 服务端验证](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)：必须验证 token，token 有效期 300 秒且只能使用一次。
