"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { getSession, signIn } from "next-auth/react";

const SkyGate = dynamic(() => import("../sky/SkyGate.jsx"), {
  ssr: false,
  loading: () => (
    <div className="initial-loading">
      <img src="/logo.svg" alt="" />
      <span>正在展开真实星图…</span>
    </div>
  ),
});
async function request(path, body) {
  const response = await fetch(`/api${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败");
  return data;
}

async function authenticate(provider, credentials) {
  const result = await signIn(provider, { ...credentials, redirect: false });
  if (!result || result.error) {
    const messages = {
      invalid_credentials: "邮箱或密码不正确",
      invalid_code: "验证码无效、过期或尝试次数过多",
      account_disabled: "此账号暂无站内访问权限",
      email_registered: "邮箱已注册，请直接登录",
      rate_limited: "尝试次数过多，请稍后再试",
    };
    throw new Error(messages[result?.code] || "登录失败，请稍后重试");
  }
}

function AuthDialog({ mode, development, onMode, onClose, onEnter }) {
  const panel = useRef(null),
    busyRef = useRef(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState("");
  const [code, setCode] = useState(""),
    [challenge, setChallenge] = useState(""),
    [devCode, setDevCode] = useState("");
  busyRef.current = busy;
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.querySelector("input")?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.isConnected && previous.focus?.();
    };
  }, []);
  useEffect(() => {
    panel.current?.querySelector("input")?.focus();
  }, [challenge]);
  function switchMode(value) {
    setError("");
    setChallenge("");
    setCode("");
    setDevCode("");
    onMode(value);
  }
  function keys(event) {
    if (event.key === "Escape" && !busyRef.current) {
      event.preventDefault();
      onClose();
    }
    if (event.key !== "Tab") return;
    const fields = [
      ...panel.current.querySelectorAll(
        "button:not(:disabled),input:not(:disabled),a[href]",
      ),
    ];
    const first = fields[0],
      last = fields.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (challenge) {
        await authenticate("verification", { challengeId: challenge, code });
        onEnter();
      } else if (mode === "login") {
        await authenticate("credentials", { email, password });
        onEnter();
      } else {
        const data = await request("/auth/register", { email, password, name });
        setChallenge(data.challengeId);
        setDevCode(data.developmentCode || "");
      }
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function demo(role) {
    setBusy(true);
    setError("");
    try {
      await authenticate("demo", { role });
      onEnter();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="auth-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busyRef.current) onClose();
      }}
      onKeyDown={keys}
    >
      <section
        ref={panel}
        className="auth-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
      >
        <button
          className="auth-close"
          disabled={busy}
          onClick={onClose}
          aria-label="关闭"
        >
          ×
        </button>
        <img className="auth-logo" src="/logo.svg" alt="17 Arietis" />
        <div className="eyebrow">17 ARIETIS · PRIVATE OBSERVATORY</div>
        <h1 id="auth-title">
          {challenge
            ? "确认你的星际信箱"
            : mode === "register"
              ? "你找到了，这颗星。"
              : "欢迎回到群星之间"}
        </h1>
        <p className="auth-intro">
          {challenge
            ? `验证码已发送至 ${email}`
            : mode === "register"
              ? "从此，让每一次相遇都有字幕。"
              : "以熟悉的坐标，继续我们的旅程。"}
        </p>
        <form onSubmit={submit}>
          {!challenge ? (
            <>
              {mode === "register" ? (
                <label>
                  如何称呼你
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="你的名字"
                    required
                    maxLength={40}
                    autoComplete="nickname"
                  />
                </label>
              ) : null}
              <label>
                邮箱地址
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  type="email"
                  placeholder="you@example.com"
                  required
                  autoComplete="email"
                  maxLength={254}
                />
              </label>
              <label>
                密码
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type="password"
                  placeholder={
                    mode === "register" ? "至少 10 个字符" : "输入你的密码"
                  }
                  minLength={mode === "register" ? 10 : 1}
                  maxLength={128}
                  required
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                />
              </label>
            </>
          ) : (
            <>
              <label>
                邮箱验证码
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="code-input"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  minLength={6}
                  maxLength={6}
                  placeholder="000000"
                  required
                  autoComplete="one-time-code"
                />
              </label>
              {devCode ? (
                <p className="dev-code">
                  本地邮件预览 · 验证码 <strong>{devCode}</strong>
                  <br />
                  仅开发模式显示，生产环境通过邮箱发送。
                </p>
              ) : null}
              <button
                className="text-button"
                type="button"
                disabled={busy}
                onClick={() => {
                  setChallenge("");
                  setCode("");
                  setDevCode("");
                }}
              >
                更换邮箱或重新发送
              </button>
            </>
          )}
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button className="auth-submit" disabled={busy} type="submit">
            {busy
              ? "正在连接…"
              : challenge
                ? "验证并进入观测站"
                : mode === "register"
                  ? "发送邮箱验证码"
                  : "进入观测站"}
            <span>↗</span>
          </button>
        </form>
        {mode === "register" ? (
          <p className="auth-switch">
            已经拥有坐标？
            <button disabled={busy} onClick={() => switchMode("login")}>
              快捷登录
            </button>
          </p>
        ) : null}
        {development && mode === "register" ? (
          <div className="dev-preview">
            <span>本地功能预览 · 不会出现在生产环境</span>
            <div>
              {Object.entries({
                user: "普通用户",
                member: "字幕组成员",
                admin: "管理员",
              }).map(([role, label]) => (
                <button key={role} disabled={busy} onClick={() => demo(role)}>
                  {label} ↗
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

export default function GateClient({
  user,
  development,
  initialLogin = false,
}) {
  const router = useRouter();
  const [mode, setMode] = useState(initialLogin ? "login" : ""),
    [error, setError] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const canEnter = user && user.role !== "guest";
  useEffect(() => {
    if (!user) {
      // Server rendering cannot write cookies. The existing session endpoint
      // clears invalid/expired cookies so subsequent page loads stay clean.
      void getSession({ broadcast: false });
    }
  }, [user]);
  function login() {
    if (canEnter) router.push("/station");
    else {
      setError("");
      setMode("login");
    }
  }
  function enter() {
    router.replace("/station");
    router.refresh();
  }
  async function unlock() {
    if (unlocking) return;
    setUnlocking(true);
    setError("");
    try {
      await request("/gate/unlock", { starId: "17-ari" });
      setMode("register");
    } catch (error) {
      setError(error.message);
    } finally {
      setUnlocking(false);
    }
  }
  return (
    <>
      <div inert={mode ? true : undefined}>
        <SkyGate onUnlock={unlock} onLogin={login} />
      </div>
      {error ? (
        <div className="global-toast" role="alert">
          {error}
          <button onClick={() => setError("")} aria-label="关闭提示">
            ×
          </button>
        </div>
      ) : null}
      {mode ? (
        <AuthDialog
          key={mode}
          mode={mode}
          development={development}
          onMode={setMode}
          onClose={() => setMode("")}
          onEnter={enter}
        />
      ) : null}
    </>
  );
}
