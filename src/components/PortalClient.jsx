"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Portal from "./Portal.jsx";

export default function PortalClient(props) {
  const router = useRouter();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function logout() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("退出失败，请稍后重试。");
      router.replace("/");
      router.refresh();
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }
  return (
    <>
      <Portal
        {...props}
        onLogout={logout}
        onSky={() => router.push("/?sky=1")}
      />
      {error ? (
        <div className="global-toast" role="alert">
          {error}
          <button onClick={() => setError("")} aria-label="关闭提示">
            ×
          </button>
        </div>
      ) : null}
    </>
  );
}
