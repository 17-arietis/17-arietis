"use client";
export default function ErrorPage({ reset }) {
  return (
    <div className="initial-loading">
      <img src="/logo.svg" alt="" />
      <p role="alert">暂时无法连接观测站，请稍后重试。</p>
      <button className="auth-submit" onClick={reset}>
        重新连接 ↗
      </button>
      <a href="/">返回星空</a>
    </div>
  );
}
