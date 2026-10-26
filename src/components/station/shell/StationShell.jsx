"use client";

import { useActionState } from "react";
import Link from "next/link";
import { App, ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import "../station-library.css";
import "../portal.css";

import { roleNames } from "@/lib/roles.js";
const theme = {
  token: {
    colorPrimary: "#39755d",
    colorText: "#243c35",
    colorTextSecondary: "#718177",
    colorBorder: "#e3e9e4",
    colorBgLayout: "#f7f9f6",
    borderRadius: 8,
    fontFamily: '"Noto Sans SC", sans-serif',
  },
};

export default function StationShell({
  user,
  section,
  summary,
  query = "",
  onLogout,
  onSearch,
  searchPlaceholder = "搜索视频或单集…",
  children,
}) {
  const [logoutState, logout, loggingOut] = useActionState(onLogout, null);
  const member = ["member", "admin"].includes(user.role);
  const links = [
    {
      id: "overview",
      href: "/station",
      label: "观测站首页",
      path: "m3 10 9-7 9 7v10H3ZM9 20v-7h6v7",
    },
    {
      id: "series",
      href: "/station/series",
      label: "系列",
      path: "M3 4h18v16H3ZM10 8l6 4-6 4Z",
      count: summary.seriesCount,
    },
    ...(member
      ? [
          {
            id: "projects",
            href: "/station/projects",
            label: "制作工坊",
            path: "M3 8V5h7l2 3h9v12H3ZM7 12h6m-6 4h10",
            count: summary.activeProjectCount || undefined,
          },
        ]
      : []),
    ...(user.role === "admin"
      ? [
          {
            id: "users",
            href: "/station/users",
            label: "成员管理",
            path: "M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5",
            circle: true,
          },
        ]
      : []),
  ];
  return (
    <ConfigProvider locale={zhCN} theme={theme}>
      <App>
        <div className="portal station-root station-library">
          <aside className="portal-sidebar">
            <Link
              prefetch={false}
              href="/station"
              className="portal-brand"
              aria-label="划水观测站首页"
            >
              <img className="brand-glyph" src="/inner-logo.png" alt="" />
              <span>
                划水观测站<small>17-arietis</small>
              </span>
            </Link>
            <div className="sidebar-label">发现与收藏</div>
            <nav className="portal-nav" aria-label="站内导航">
              {links.map((link) => (
                <Link
                  key={link.id}
                  prefetch={false}
                  href={link.href}
                  aria-current={section === link.id ? "page" : undefined}
                  className={section === link.id ? "active" : ""}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {link.circle ? <circle cx="9" cy="8" r="3" /> : null}
                    <path d={link.path} />
                  </svg>
                  {link.label}
                  {link.id === "overview" ? <span className="nav-dot" /> : null}
                  {link.count !== undefined ? (
                    <span className="nav-count">
                      {String(link.count).padStart(2, "0")}
                    </span>
                  ) : null}
                </Link>
              ))}
            </nav>
            <div className="station-sidebar-note">
              <span>慢慢看，也慢慢做。</span>
              <p>
                在这里，把喜欢的故事
                <br />
                分享给更多人。
              </p>
              <div aria-hidden="true">✳</div>
            </div>
            <div className="sidebar-bottom">
              <Link className="return-sky" href="/?sky=1" prefetch={false}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6Z" />
                </svg>
                返回星空<span>↗</span>
              </Link>
              <div className="sidebar-caption">
                <span className="status-light" /> CONNECTED TO THE STARS
              </div>
            </div>
          </aside>
          <div className="portal-body">
            <header className="portal-topbar">
              <div className="breadcrumb">
                观测站 <span>/</span>
                <strong>
                  {section === "overview"
                    ? "首页"
                    : links.find((link) => link.id === section)?.label}
                </strong>
              </div>
              <form className="portal-search" action={onSearch}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="10.5" cy="10.5" r="6.5" />
                  <path d="m16 16 4 4" />
                </svg>
                <input
                  key={query}
                  name="q"
                  defaultValue={query}
                  aria-label={searchPlaceholder}
                  placeholder={searchPlaceholder}
                />
                <button type="submit" aria-label="搜索">
                  ⌕
                </button>
              </form>
              <div className="profile">
                <span className="profile-avatar">
                  {(user.name || user.email || "A").slice(0, 1).toUpperCase()}
                </span>
                <span className="profile-name">
                  {user.name || user.email.split("@")[0]}
                  <small>{roleNames[user.role]}</small>
                </span>
                <form action={logout}>
                  <button
                    className="logout-button"
                    type="submit"
                    disabled={loggingOut}
                    title="退出登录"
                    aria-label="退出登录"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M10 4H4v16h6m4-12 4 4-4 4m-6-4h10" />
                    </svg>
                  </button>
                </form>
              </div>
            </header>
            <main className="portal-main">
              {logoutState?.error ? (
                <p className="inline-error" role="alert">
                  {logoutState.error}
                </p>
              ) : null}
              {children}
              <footer className="portal-footer">
                <span>划水观测站 / 17-arietis</span>
                <span>
                  用爱发电，慢慢更新。 <span className="footer-star">✦</span>
                </span>
              </footer>
            </main>
          </div>
        </div>
      </App>
    </ConfigProvider>
  );
}
