"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import "./portal.css";
const cx = (value) => Array.isArray(value) ? value.filter(Boolean).join(" ") : Object.entries(value).filter(([, active]) => active).map(([name]) => name).join(" ");
const headings = { overview: ["观测站", "有些光，值得被看见。"], videos: ["影像档案", "收藏来自另一片天空的故事。"], projects: ["制作工坊", "让每一份热爱，都有清晰的进度。"], users: ["成员管理", "一起，守护这片小小的星空。"] };
const statusInfo = { translating: ["翻译中", "01", "translation"], timing: ["时间轴", "02", "timing"], reviewing: ["校对中", "03", "review"], completed: ["已发布", "04", "done"] };
const posterNames = ["stars", "sea", "radio", "light"];
const posterFor = (video, i = 0) => video.poster || `/posters/${posterNames[i % 4]}.svg`;
const progressValue = (value) => Math.min(100, Math.max(0, Number(value) || 0));
const roleLabel = (role) => ({ guest: "游客 / 无权限", user: "普通用户", member: "字幕组成员", admin: "管理员" })[role] || "游客";
const dateLabel = (value) => value && !Number.isNaN(new Date(value).getTime()) ? new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" }).format(new Date(value)) : "近期";
const joinedLabel = (value) => value && !Number.isNaN(new Date(value).getTime()) ? new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" }).format(new Date(value)) : "—";
async function api(path, options = {}) {
  const response = await fetch(path, { credentials: "same-origin", ...options, headers: { "Content-Type": "application/json", ...options.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || (response.status === 401 ? "登录已过期，请重新登录。" : "暂时无法连接观测站，请稍后重试。"));
  return data;
}
function Portal({ user, initialVideos, initialProjects, initialUsers, section = "overview", onLogout, onSky }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchTerm = searchParams.get("q") || "";
  const [query, setQuery] = useState(searchTerm);
  const [category, setCategory] = useState("全部");
  const [videos, setVideos] = useState(initialVideos ?? []);
  const [projects, setProjects] = useState(initialProjects ?? []);
  const [users, setUsers] = useState(initialUsers ?? []);
  const [loading, setLoading] = useState(initialVideos === void 0 && ["overview", "videos"].includes(section));
  const [projectLoading, setProjectLoading] = useState(initialProjects === void 0 && ["overview", "projects"].includes(section) && ["member", "admin"].includes(user.role));
  const [userLoading, setUserLoading] = useState(initialUsers === void 0 && section === "users" && user.role === "admin");
  const [error, setError] = useState("");
  const [projectError, setProjectError] = useState("");
  const [userError, setUserError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeVideo, setActiveVideo] = useState(null);
  const [playerLoading, setPlayerLoading] = useState(false);
  const [playerError, setPlayerError] = useState("");
  const [playback, setPlayback] = useState(null);
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({});
  const [updatingUser, setUpdatingUser] = useState(null);
  const playerRequest = useRef(0);
  const focusReturnRef = useRef(null);
  const isMember = ["member", "admin"].includes(user.role);
  const isAdmin = user.role === "admin";
  const modalOpen = Boolean(activeVideo || editor);
  const savingRef = useRef(false);
  savingRef.current = saving;
  const categories = useMemo(() => ["全部", ...new Set(videos.map((video) => video.category).filter(Boolean))], [videos]);
  const filteredVideos = useMemo(() => videos.filter((video) => (category === "全部" || video.category === category) && `${video.title} ${video.subtitle || ""} ${video.description || ""} ${(video.tags || []).join(" ")}`.toLowerCase().includes(query.toLowerCase().trim())), [videos, category, query]);
  const shownVideos = section === "overview" ? filteredVideos.slice(0, 4) : filteredVideos;
  const feature = videos[0];
  const activeProjects = useMemo(() => projects.filter((project) => project.status !== "completed"), [projects]);
  const projectGroups = useMemo(() => Object.fromEntries(Object.keys(statusInfo).map((status) => [status, projects.filter((project) => project.status === status)])), [projects]);
  const loadVideos = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setVideos((await api("/api/videos")).videos || []);
    } catch (error2) {
      setError(error2.message);
    } finally {
      setLoading(false);
    }
  }, []);
  const loadProjects = useCallback(async () => {
    if (!isMember) return;
    setProjectLoading(true);
    setProjectError("");
    try {
      setProjects((await api("/api/projects")).projects || []);
    } catch (error2) {
      setProjectError(error2.message);
    } finally {
      setProjectLoading(false);
    }
  }, [isMember]);
  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setUserLoading(true);
    setUserError("");
    try {
      setUsers((await api("/api/users")).users || []);
    } catch (error2) {
      setUserError(error2.message);
    } finally {
      setUserLoading(false);
    }
  }, [isAdmin]);
  useEffect(() => {
    if (initialVideos !== void 0) {
      setVideos(initialVideos);
      setLoading(false);
    } else if (["overview", "videos"].includes(section)) void loadVideos();
  }, [initialVideos, section, loadVideos]);
  useEffect(() => {
    if (!isMember) {
      setProjects([]);
      setProjectLoading(false);
      return;
    }
    if (initialProjects !== void 0) {
      setProjects(initialProjects);
      setProjectLoading(false);
    } else if (["overview", "projects"].includes(section)) void loadProjects();
  }, [initialProjects, isMember, section, loadProjects]);
  useEffect(() => {
    if (!isAdmin) {
      setUsers([]);
      setUserLoading(false);
      return;
    }
    if (initialUsers !== void 0) {
      setUsers(initialUsers);
      setUserLoading(false);
    } else if (section === "users") void loadUsers();
  }, [initialUsers, isAdmin, section, loadUsers]);
  useEffect(() => { setQuery(searchTerm); }, [searchTerm]);
  useEffect(() => { setNotice(""); }, [section]);
  const closePlayer = useCallback(() => {
    playerRequest.current++;
    setActiveVideo(null);
    setPlayback(null);
    setPlayerLoading(false);
  }, []);
  useEffect(() => {
    if (!modalOpen) return;
    const previousFocus = focusReturnRef.current || document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const keyHandler = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePlayer();
        if (!savingRef.current) setEditor(null);
        return;
      }
      if (event.key !== "Tab") return;
      const controls = [...document.querySelector(".portal-modal")?.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), video[controls], [tabindex="0"]') || []].filter((element) => element.getClientRects().length);
      if (!controls.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keyHandler);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keyHandler);
      if (previousFocus?.isConnected) previousFocus.focus();
      focusReturnRef.current = null;
    };
  }, [modalOpen, closePlayer]);
  useEffect(() => {
    if (!modalOpen) return;
    const dialog = document.querySelector(".portal-modal");
    (dialog?.querySelector("[data-autofocus]") || dialog?.querySelector("button"))?.focus();
  }, [modalOpen, editor]);
  useEffect(() => () => {
    playerRequest.current++;
  }, []);
  function searchVideos(event) {
    event?.preventDefault();
    router.push(`/station/videos${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`);
  }
  async function logout() {
    if (onLogout) {
      await onLogout();
      return;
    }
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
      router.replace("/");
      router.refresh();
    } catch (error2) {
      setNotice(error2.message);
    }
  }
  function returnToSky() {
    if (onSky) onSky();
    else router.push("/?sky=1");
  }
  async function play(video) {
    if (!modalOpen) focusReturnRef.current = document.activeElement;
    const request = ++playerRequest.current;
    setActiveVideo(video);
    setPlayback(null);
    setPlayerError("");
    setPlayerLoading(true);
    try {
      const result = await api(`/api/videos/${encodeURIComponent(video.id)}/play`);
      if (!result.url) throw new Error("这部作品尚未配置视频文件，请等待管理员上传。");
      if (request === playerRequest.current) setPlayback(result);
    } catch (error2) {
      if (request === playerRequest.current) setPlayerError(error2.message);
    } finally {
      if (request === playerRequest.current) setPlayerLoading(false);
    }
  }
  function openEditor(type, item = null) {
    if (!modalOpen) focusReturnRef.current = document.activeElement;
    setFormError("");
    setEditor(type);
    setForm(item ? { ...structuredClone(item), objectKey: item.objectKey || "", subtitleKey: item.subtitleKey || "", progress: progressValue(item.progress) } : type === "video" ? { title: "", description: "", category: "特别企划", year: String((/* @__PURE__ */ new Date()).getFullYear()), duration: "", objectKey: "", subtitleKey: "", poster: "" } : { title: "", episode: "", description: "", status: "translating", progress: 0 });
  }
  function changeField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }
  function changeStage(index, value) {
    setForm((current) => ({ ...current, stages: current.stages.map((stage, stageIndex) => stageIndex === index ? { ...stage, progress: Number(value) } : stage) }));
  }
  async function save(event) {
    event.preventDefault();
    if (!form.title.trim()) {
      setFormError("请填写作品标题。");
      return;
    }
    if (editor === "video" && !form.objectKey.trim()) {
      setFormError("请填写 R2 中的视频文件路径。");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      if (editor === "video") {
        await api(form.id ? `/api/videos/${encodeURIComponent(form.id)}` : "/api/videos", { method: form.id ? "PATCH" : "POST", body: JSON.stringify({ ...form, year: String(form.year) }) });
        await loadVideos();
        setNotice(form.id ? "作品信息已更新。" : "作品已加入影像档案。");
      } else {
        await api(form.id ? `/api/projects/${encodeURIComponent(form.id)}` : "/api/projects", { method: form.id ? "PATCH" : "POST", body: JSON.stringify(form.id ? { status: form.status, progress: Number(form.progress), stages: form.stages } : { ...form, progress: Number(form.progress) }) });
        await loadProjects();
        setNotice(form.id ? "项目进度已更新。" : "新项目已创建。");
      }
      setEditor(null);
      router.refresh();
    } catch (error2) {
      setFormError(error2.message);
    } finally {
      setSaving(false);
    }
  }
  async function updateRole(member, event) {
    const nextRole = event.target.value;
    setUpdatingUser(member.id);
    setUserError("");
    try {
      await api(`/api/users/${encodeURIComponent(member.id)}`, { method: "PATCH", body: JSON.stringify({ role: nextRole }) });
      setUsers((current) => current.map((item) => item.id === member.id ? { ...item, role: nextRole } : item));
      setNotice(`${member.name || member.email} 的权限已更新。`);
      router.refresh();
    } catch (error2) {
      setUserError(error2.message);
    } finally {
      setUpdatingUser(null);
    }
  }
  return (
    <div className="portal" inert={!!activeVideo || !!editor}>
      <aside className="portal-sidebar">
        <Link prefetch={false} href="/station" className="portal-brand" aria-label="17 Arietis 观测站首页">
          <img className="brand-glyph" src="/logo.svg" alt="" />
          <span>{"17 ARIETIS"}
            <small>{"光年之外 · 影像之内"}
            </small>
          </span>
        </Link>
        <div className="sidebar-label">{"你的观测站 "}
          <span>{"01—04"}
          </span>
        </div>
        <nav className="portal-nav" aria-label="站内导航">
          <Link prefetch={false} href="/station" aria-current={section === "overview" ? "page" : void 0} className={cx({ active: section === "overview" })}>
            <svg viewBox="0 0 24 24">
              <path d="m3 10 9-7 9 7v10H3Z" />
              <path d="M9 20v-7h6v7" />
            </svg>{"观测站"}
            <span className="nav-dot" />
          </Link>
          <Link prefetch={false} href="/station/videos" aria-current={section === "videos" ? "page" : void 0} className={cx({ active: section === "videos" })}>
            <svg viewBox="0 0 24 24">
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <path d="m10 8 6 4-6 4Z" />
            </svg>{"影像档案"}
            <span className="nav-count">{videos.length.toString().padStart(2, "0")}
            </span>
          </Link>{isMember ? 
          <Link prefetch={false} href="/station/projects" aria-current={section === "projects" ? "page" : void 0} className={cx({ active: section === "projects" })}>
            <svg viewBox="0 0 24 24">
              <path d="M3 8V5h7l2 3h9v12H3Z" />
              <path d="M7 12h6m-6 4h10" />
            </svg>{"制作工坊"}{activeProjects.length ? 
            <span className="nav-count">{activeProjects.length.toString().padStart(2, "0")}
            </span> : null}
          </Link> : null}{isAdmin ? 
          <Link prefetch={false} href="/station/users" aria-current={section === "users" ? "page" : void 0} className={cx({ active: section === "users" })}>
            <svg viewBox="0 0 24 24">
              <circle cx="9" cy="8" r="3" />
              <path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5" />
            </svg>{"成员管理"}
          </Link> : null}
        </nav>
        <div className="sidebar-coordinate">
          <span className="tiny-star">{"✦"}
          </span>
          <span>{"17 Arietis / 白羊座"}
          </span>
          <strong>{"每个故事"}
            <br />{"都有自己的星轨。"}
          </strong>
          <div className="coordinate-lines">
            <i />
            <i />
            <i />
            <i />
          </div>
          <small>{"ARIES · OUR LITTLE OBSERVATORY"}
          </small>
        </div>
        <div className="sidebar-bottom">
          <button className="return-sky" onClick={(event) => {
    returnToSky();
  }}>
            <svg viewBox="0 0 24 24">
              <path d="m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6Z" />
            </svg>{"返回星空"}
            <span>{"↗"}
            </span>
          </button>
          <div className="sidebar-caption">
            <span className="status-light" />{" CONNECTED TO THE STARS"}
          </div>
        </div>
      </aside>
      <div className="portal-body">
        <header className="portal-topbar">
          <div className="breadcrumb">{"17 ARIETIS "}
            <span>{"/"}
            </span>
            <strong>{headings[section][0]}
            </strong>
          </div>
          <form className="portal-search" onSubmit={searchVideos}>
            <svg viewBox="0 0 24 24">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 4 4" />
            </svg>
            <input value={query ?? ""} onChange={(event) => setQuery(event.target.value)} aria-label="搜索影像" placeholder="寻找一束光，一段故事…" />
            <kbd>{"⌕"}
            </kbd>
          </form>
          <div className="profile">
            <span className="profile-avatar">{(user.name || user.email || "A").slice(0, 1).toUpperCase()}
            </span>
            <span className="profile-name">{user.name || user.email.split("@")[0]}
              <small>{roleLabel(user.role)}
              </small>
            </span>
            <button className="logout-button" onClick={(event) => {
    logout();
  }} title="退出登录" aria-label="退出登录">
              <svg viewBox="0 0 24 24">
                <path d="M10 4H4v16h6m4-12 4 4-4 4m-6-4h10" />
              </svg>
            </button>
          </div>
        </header>
        <main className="portal-main">
          <div className="page-heading">
            <div>
              <p className="eyebrow">{section === "overview" ? "A LITTLE CLOSER TO THE STARS" : section === "videos" ? "THE MOVING IMAGE ARCHIVE" : section === "projects" ? "WORK IN PROGRESS" : "PEOPLE BEHIND THE LIGHT"}
              </p>
              <h1>{headings[section][0]}
                <span className="heading-period">{"."}
                </span>
              </h1>
              <p className="heading-description">{headings[section][1]}
              </p>
            </div>
            <div className="page-heading-right">{isAdmin && ["overview", "videos"].includes(section) ? 
              <button className="button button-muted" onClick={(event) => {
    openEditor("video");
  }}>
                <span>{"＋"}
                </span>{" 发布作品"}
              </button> : null}{section === "projects" && isMember ? 
              <button className="button button-primary" onClick={(event) => {
    openEditor("project");
  }}>
                <span>{"＋"}
                </span>{" 新建项目"}
              </button> : null}{section === "overview" ? 
              <span className="station-code">{"EST. 2026 "}
                <span>{"·"}
                </span>{" 17 ARI"}
              </span> : null}
            </div>
          </div>{notice ? 
          <p className="notice" role="status">
            <span>{"✓"}
            </span>{notice}
            <button onClick={(event) => {
    setNotice("");
  }} aria-label="关闭提示">{"×"}
            </button>
          </p> : null}{["overview", "videos"].includes(section) ? 
          <>{loading ? 
            <div className="loading-state">
              <span className="loading-orbit" />
              <p>{"正在接收来自星空的影像…"}
              </p>
            </div> : error ? 
            <div className="empty-state" role="alert">
              <span>{"⌁"}
              </span>
              <h3>{"信号暂时中断"}
              </h3>
              <p>{error}
              </p>
              <button className="button button-muted" onClick={loadVideos}>{"重新连接"}
              </button>
            </div> : 
            <>{section === "overview" && feature ? 
              <section className="feature-grid" aria-label="本期精选">
                <article className="feature-film">
                  <img className="feature-image" src={posterFor(feature)} alt="" onError={(event) => event.target.src = "/posters/stars.svg"} />
                  <div className="feature-shade" />
                  <div className="feature-overline">
                    <span className="feature-tag">
                      <span>{"✦"}
                      </span>{" 本期精选"}
                    </span>
                    <span className="feature-number">{"FEATURED / 001"}
                    </span>
                  </div>
                  <div className="feature-content">
                    <p className="feature-kicker">{feature.subtitle || "A STORY WORTH SHARING"}
                    </p>
                    <h2>{feature.title}
                    </h2>
                    <p className="feature-description">{feature.description || "穿越光的距离，与另一种生活相遇。"}
                    </p>
                    <div className="feature-meta">
                      <span>{feature.category}
                      </span>
                      <i />{feature.year || "2026"}
                      <i />{feature.duration || "完整作品"}
                      <span className="quality-label">{"SUB"}
                      </span>
                    </div>
                    <button className="button button-primary play-feature" onClick={(event) => {
    play(feature);
  }}>
                      <svg viewBox="0 0 24 24">
                        <path d="m8 5 11 7-11 7Z" />
                      </svg>{"开始观看"}
                      <span>{"↗"}
                      </span>
                    </button>
                  </div>
                  <span className="feature-bottom-code">{"ARCHIVE NO. 001 "}
                    <span>{"✧"}
                    </span>
                  </span>
                </article>
                <aside className="station-note">
                  <div className="note-top">
                    <span className="status-light" />{" 观测日志"}
                    <span>{"NO. 017"}
                    </span>
                  </div>
                  <div className="note-illustration">
                    <div className="note-orbit orbit-one" />
                    <div className="note-orbit orbit-two" />
                    <div className="note-orbit orbit-three" />
                    <span className="note-star">{"✦"}
                    </span>
                    <span className="note-star-small">{"✧"}
                    </span>
                    <span className="note-cross">{"+"}
                    </span>
                  </div>
                  <p className="note-eyebrow">{"FROM ONE STAR TO ANOTHER"}
                  </p>
                  <h3>{"因为热爱，"}
                    <br />{"所以相聚。"}
                  </h3>
                  <p className="note-copy">{"翻译语言之间的距离，"}
                    <br />{"记录那些不该错过的瞬间。"}
                  </p>
                  <div className="note-bottom">
                    <span>{"欢迎来到我们的秘密基地"}
                    </span>
                    <span>{"✳"}
                    </span>
                  </div>
                </aside>
              </section> : null}
              <section className="video-section">
                <div className="section-title-row">
                  <h2>{section === "overview" ? "最近抵达" : "全部影像"}
                    <span>{filteredVideos.length.toString().padStart(2, "0")}
                    </span>
                  </h2>{section === "overview" ? 
                  <Link prefetch={false} href="/station/videos" className="text-button">{"探索全部 "}
                    <span>{"↗"}
                    </span>
                  </Link> : 
                  <span className="muted-label">{"按收录时间排列"}
                  </span>}
                </div>
                <div className="category-tabs" aria-label="视频分类">{categories.map((item) => 
                  <button key={item} className={cx({ selected: category === item })} onClick={(event) => {
    setCategory(item);
  }}>{item}
                  </button>)}
                  <span className="category-line" />
                </div>{!filteredVideos.length ? 
                <div className="empty-state">
                  <span>{"✧"}
                  </span>
                  <h3>{query ? "还没有找到这束光" : "影像正在途中"}
                  </h3>
                  <p>{query ? "试试其他标题或关键词。" : "新的作品发布后，会在这里与你相遇。"}
                  </p>{query || category !== "全部" ? 
                  <button className="button button-muted" onClick={(event) => {
    setQuery("");
    setCategory("全部");
  }}>{"查看全部影像"}
                  </button> : null}
                </div> : 
                <div className="video-grid">{shownVideos.map((video, index) => 
                  <button key={video.id} className="video-card" onClick={(event) => {
    play(video);
  }}>
                    <span className="poster-wrap">
                      <img src={posterFor(video, index)} alt={video.title + "封面"} loading="lazy" onError={(event) => event.target.src = `/posters/${posterNames[index % 4]}.svg`} />
                      <span className="poster-overlay" />
                      <span className="poster-category">{video.category}
                      </span>
                      <span className="poster-play">
                        <svg viewBox="0 0 24 24">
                          <path d="m9 6 9 6-9 6Z" />
                        </svg>
                      </span>
                      <span className="poster-duration">{video.duration || "完整版"}
                      </span>
                      <span className="poster-corner">{"↗"}
                      </span>
                    </span>
                    <span className="video-card-meta">
                      <span>{video.year || "2026"}
                      </span>
                      <span className="video-card-dot">{"·"}
                      </span>
                      <span>{(video.tags || ["中文字幕"])[0] || "中文字幕"}
                      </span>
                      <span className="video-card-index">{(index + 1).toString().padStart(2, "0")}
                      </span>
                    </span>
                    <strong>{video.title}
                    </strong>
                    <span className="video-card-subtitle">{video.subtitle || video.description || "17 ARIETIS 字幕作品"}
                    </span>
                  </button>)}
                </div>}
              </section>{section === "overview" && isMember ? 
              <section className="project-preview">
                <div className="section-title-row">
                  <h2>{"正在点亮"}
                    <span>{"IN PROGRESS"}
                    </span>
                  </h2>
                  <Link prefetch={false} href="/station/projects" className="text-button">{"前往制作工坊 "}
                    <span>{"↗"}
                    </span>
                  </Link>
                </div>{projectLoading ? 
                <p className="muted-label">{"正在加载项目…"}
                </p> : projectError ? 
                <p className="inline-error">{projectError}
                  <button className="text-button" onClick={loadProjects}>{"重试"}
                  </button>
                </p> : activeProjects.length ? 
                <div className="project-preview-grid">{activeProjects.slice(0, 2).map((project) => 
                  <Link prefetch={false} href="/station/projects" key={project.id} className="project-preview-card">
                    <span className="project-icon">{"✳"}
                    </span>
                    <span className="project-preview-title">
                      <strong>{project.title}
                      </strong>
                      <small>{project.episode || "制作进行中"}
                        <span>{"·"}
                        </span>{statusInfo[project.status]?.[0]}
                      </small>
                    </span>
                    <span className="project-preview-progress">
                      <strong>{progressValue(project.progress)}
                        <small>{"%"}
                        </small>
                      </strong>
                      <span className="progress-track">
                        <span style={{ width: progressValue(project.progress) + "%" }} />
                      </span>
                    </span>
                  </Link>)}
                </div> : 
                <p className="quiet-empty">{"此刻没有进行中的项目，下一束光正在酝酿。"}
                </p>}
              </section> : null}
            </>}
          </> : null}{section === "projects" && isMember ? 
          <>
            <div className="workshop-summary">
              <div>
                <span className="summary-symbol">{"✳"}
                </span>
                <span>
                  <strong>{activeProjects.length.toString().padStart(2, "0")}
                  </strong>
                  <small>{"进行中的项目"}
                  </small>
                </span>
              </div>
              <div>
                <span className="summary-symbol subtle-symbol">{"✓"}
                </span>
                <span>
                  <strong>{projects.filter((p) => p.status === "completed").length.toString().padStart(2, "0")}
                  </strong>
                  <small>{"已完成的作品"}
                  </small>
                </span>
              </div>
              <p>{"一帧一字，"}
                <br />{"让故事抵达更远的地方。"}
              </p>
            </div>{projectLoading ? 
            <div className="loading-state">
              <span className="loading-orbit" />
              <p>{"正在同步制作进度…"}
              </p>
            </div> : projectError ? 
            <div className="empty-state" role="alert">
              <h3>{"暂时无法载入项目"}
              </h3>
              <p>{projectError}
              </p>
              <button className="button button-muted" onClick={loadProjects}>{"重试"}
              </button>
            </div> : 
            <div className="kanban">{Object.entries(statusInfo).map(([status, info]) => 
              <section key={status} className="kanban-column">
                <header>
                  <span className={cx(["stage-dot", info[2]])} />
                  <h2>{info[0]}
                  </h2>
                  <span>{projectGroups[status].length}
                  </span>
                </header>{projectGroups[status].map((project) => 
                <article key={project.id} className="project-card">
                  <div className="project-card-top">
                    <span>{"PROJECT / "}{info[1]}
                    </span>
                    <button onClick={(event) => {
    openEditor("project", project);
  }} aria-label={"更新" + project.title + "进度"}>{"↗"}
                    </button>
                  </div>
                  <h3>{project.title}
                  </h3>
                  <p className="project-episode">{project.episode || "独立企划"}
                  </p>
                  <p className="project-description">{project.description || "每一份细小的认真，都会成为最后的光。"}
                  </p>
                  <div className="project-progress-label">
                    <span>{"整体进度"}
                    </span>
                    <strong>{progressValue(project.progress)}{"%"}
                    </strong>
                  </div>
                  <div className="progress-track">
                    <span style={{ width: progressValue(project.progress) + "%" }} />
                  </div>{project.stages?.length ? 
                  <div className="project-stages">{project.stages.map((stage) => 
                    <span key={stage.name} className={cx({ complete: Number(stage.progress) >= 100 })}>{Number(stage.progress) >= 100 ? "✓" : "·"}{stage.name}
                    </span>)}
                  </div> : null}
                  <footer>
                    <div className="member-stack">{(project.members || []).slice(0, 3).map((member, index) => 
                      <span key={index} title={typeof member === "string" ? member : member.name}>{(typeof member === "string" ? member : member.name || "星").slice(0, 1)}
                      </span>)}{!project.members?.length ? 
                      <small>{"等待星友加入"}
                      </small> : null}
                    </div>
                    <span>{dateLabel(project.updatedAt)}{" 更新"}
                    </span>
                  </footer>
                  <button className="project-update" onClick={(event) => {
    openEditor("project", project);
  }}>{"更新制作进度 "}
                    <span>{"→"}
                    </span>
                  </button>
                </article>)}{!projects.some((p) => p.status === status) ? 
                <div className="kanban-empty">{"暂时没有项目"}
                </div> : null}
              </section>)}
            </div>}
          </> : null}{section === "users" && isAdmin ? 
          <>
            <div className="permissions-note">
              <span>{"✧"}
              </span>
              <p>{"游客无法进入站点；普通用户可观看成片；字幕组成员可查看和更新制作项目；管理员可发布作品、管理成员权限。"}
              </p>
            </div>{userLoading ? 
            <div className="loading-state">
              <span className="loading-orbit" />
              <p>{"正在加载成员…"}
              </p>
            </div> : null}{userError ? 
            <p className="inline-error" role="alert">{userError}
              <button className="text-button" onClick={loadUsers}>{"重试"}
              </button>
            </p> : null}{!userLoading ? 
            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>{"成员"}
                    </th>
                    <th>{"邮箱"}
                    </th>
                    <th>{"角色与权限"}
                    </th>
                    <th>{"注册时间"}
                    </th>
                  </tr>
                </thead>
                <tbody>{users.map((member) => 
                  <tr key={member.id}>
                    <td>
                      <span className="table-user">
                        <span className="profile-avatar">{(member.name || member.email).slice(0, 1).toUpperCase()}
                        </span>
                        <strong>{member.name || member.email.split("@")[0]}
                        </strong>{member.id === user.id ? 
                        <small>{"你"}
                        </small> : null}
                      </span>
                    </td>
                    <td>{member.email}
                    </td>
                    <td>
                      <label className="sr-only" htmlFor={"role-" + member.id}>{member.name || member.email}{" 的权限"}
                      </label>
                      <select id={"role-" + member.id} value={member.role} disabled={updatingUser === member.id || member.id === user.id} onChange={(event) => {
    updateRole(member, event);
  }}>
                        <option value="guest">{"游客 / 无权限"}
                        </option>
                        <option value="user">{"普通用户"}
                        </option>
                        <option value="member">{"字幕组成员"}
                        </option>
                        <option value="admin">{"管理员"}
                        </option>
                      </select>
                    </td>
                    <td>{joinedLabel(member.createdAt)}
                    </td>
                  </tr>)}
                </tbody>
              </table>{!users.length ? 
              <p className="quiet-empty">{"暂时没有成员记录。"}
              </p> : null}
            </div> : null}
          </> : null}
          <footer className="portal-footer">
            <span>{"17 ARIETIS "}
              <i />{" 为热爱发光"}
            </span>
            <span>{"SUBTITLES CONNECT WORLDS "}
              <span className="footer-star">{"✦"}
              </span>
            </span>
          </footer>
        </main>
      </div>{modalOpen ? createPortal(
      <>{activeVideo ? 
        <div className="portal-modal-backdrop" onClick={(event) => {
    if (event.target === event.currentTarget) closePlayer();
  }}>
          <section className="portal-modal player-modal" role="dialog" aria-modal="true" aria-labelledby="player-title">
            <header className="modal-header">
              <div>
                <span className="eyebrow">{"NOW PLAYING"}
                </span>
                <h2 id="player-title">{activeVideo.title}
                </h2>
              </div>
              <button className="modal-close" onClick={closePlayer} aria-label="关闭播放器" data-autofocus="">{"×"}
              </button>
            </header>
            <div className="player-screen">{playerLoading ? 
              <div className="loading-state">
                <span className="loading-orbit" />
                <p>{"正在连接影像…"}
                </p>
              </div> : playerError ? 
              <div className="empty-state" role="alert">
                <span>{"✧"}
                </span>
                <h3>{"影像暂未抵达"}
                </h3>
                <p>{playerError}
                </p>
                <button className="button button-muted" onClick={(event) => {
    play(activeVideo);
  }}>{"重新加载"}
                </button>
              </div> : playback ? 
              <video key={playback.url} src={playback.url} controls={true} autoPlay={true} playsInline={true} crossOrigin="anonymous" onError={(event) => {
    setPlayerError("视频加载失败，请检查文件是否已上传，或重新获取播放地址。");
  }}>{playback.subtitleUrl ? 
                <track kind="subtitles" src={playback.subtitleUrl} srcLang="zh" label="简体中文" default={true} /> : null}{"你的浏览器暂不支持视频播放。"}
              </video> : null}
            </div>
            <div className="player-details">
              <span className="pill">{activeVideo.category}
              </span>
              <span>{activeVideo.year}
                <span>{"·"}
                </span>{activeVideo.duration}
              </span>
              <p>{activeVideo.description}
              </p>{isAdmin ? 
              <button className="button button-muted" style={{ "marginTop": "14px" }} onClick={(event) => {
    openEditor("video", activeVideo);
    closePlayer();
  }}>{"配置视频文件 ↗"}
              </button> : null}
            </div>
          </section>
        </div> : null}{editor ? 
        <div className="portal-modal-backdrop" onClick={(event) => {
    if (event.target !== event.currentTarget) return;
    !saving && setEditor(null);
  }}>
          <section className="portal-modal editor-modal" role="dialog" aria-modal="true" aria-labelledby="editor-title">
            <header className="modal-header">
              <div>
                <span className="eyebrow">{editor === "video" ? "PUBLISH A NEW STORY" : "MAKE SOMETHING SHINE"}
                </span>
                <h2 id="editor-title">{editor === "video" ? form.id ? "编辑作品" : "发布作品" : form.id ? "更新制作进度" : "新建项目"}
                </h2>
              </div>
              <button className="modal-close" disabled={saving} onClick={(event) => {
    setEditor(null);
  }} aria-label="关闭编辑">{"×"}
              </button>
            </header>
            <form className="editor-form" onSubmit={save}>
              <label>{"作品标题"}
                <input value={form.title ?? ""} onChange={(event) => changeField("title", event.target.value)} required={true} maxLength="160" readOnly={!!form.id && editor !== "video"} placeholder="为这个故事起个名字" data-autofocus="" />
              </label>{editor === "video" ? 
              <>
                <div className="form-columns">
                  <label>{"分类"}
                    <input value={form.category ?? ""} onChange={(event) => changeField("category", event.target.value)} required={true} placeholder="纪录片 / 动画 / 音乐" />
                  </label>
                  <label>{"年份"}
                    <input value={form.year ?? ""} onChange={(event) => changeField("year", event.target.value)} type="number" min="1900" max="2200" required={true} />
                  </label>
                  <label>{"时长"}
                    <input value={form.duration ?? ""} onChange={(event) => changeField("duration", event.target.value)} placeholder="24:00" />
                  </label>
                </div>
                <label>{"内容简介"}
                  <textarea value={form.description ?? ""} onChange={(event) => changeField("description", event.target.value)} rows="3" placeholder="简单介绍这部作品" />
                </label>
                <label>{"R2 视频文件路径 "}
                  <span className="required-label">{"必填"}
                  </span>
                  <input value={form.objectKey ?? ""} onChange={(event) => changeField("objectKey", event.target.value)} required={true} placeholder="videos/example.mp4" />
                  <small>{"填写私有存储桶内的文件路径，播放时会自动签发临时地址。"}
                  </small>
                </label>
                <label>{"字幕文件路径"}
                  <input value={form.subtitleKey ?? ""} onChange={(event) => changeField("subtitleKey", event.target.value)} placeholder="subtitles/example.zh.vtt" />
                  <small>{"可选，使用 WebVTT（.vtt）格式。"}
                  </small>
                </label>
                <label>{"封面地址"}
                  <input value={form.poster ?? ""} onChange={(event) => changeField("poster", event.target.value)} placeholder="https://… 或 /posters/stars.svg" />
                </label>
              </> : 
              <>{!form.id ? 
                <>
                  <label>{"集数 / 版本"}
                    <input value={form.episode ?? ""} onChange={(event) => changeField("episode", event.target.value)} placeholder="EP.01 / 特别篇" />
                  </label>
                  <label>{"项目说明"}
                    <textarea value={form.description ?? ""} onChange={(event) => changeField("description", event.target.value)} rows="3" placeholder="制作目标与补充说明" />
                  </label>
                </> : null}
                <label>{"当前阶段"}
                  <select value={form.status ?? ""} onChange={(event) => changeField("status", event.target.value)}>{Object.entries(statusInfo).map(([status, info]) => 
                    <option key={status} value={status}>{info[0]}
                    </option>)}
                  </select>
                </label>
                <label>{"整体进度 "}
                  <strong className="range-value">{form.progress}{"%"}
                  </strong>
                  <input value={form.progress ?? ""} onChange={(event) => changeField("progress", Number(event.target.value))} type="range" min="0" max="100" step="1" />
                </label>{form.stages?.length ? 
                <div className="stage-editors">{form.stages.map((stage, stageIndex) => 
                  <label key={stage.name}>{stage.name}
                    <span>{stage.progress}{"%"}
                    </span>
                    <input value={stage.progress ?? ""} onChange={(event) => changeStage(stageIndex, event.target.value)} type="range" min="0" max="100" step="1" />
                  </label>)}
                </div> : null}
              </>}{formError ? 
              <p className="inline-error" role="alert">{formError}
              </p> : null}
              <div className="modal-actions">
                <button type="button" className="button button-muted" disabled={saving} onClick={(event) => {
    setEditor(null);
  }}>{"取消"}
                </button>
                <button type="submit" className="button button-primary" disabled={saving}>{saving ? "正在保存…" : editor === "video" ? form.id ? "保存作品" : "发布作品" : "保存项目"}
                  <span>{"↗"}
                  </span>
                </button>
              </div>
            </form>
          </section>
        </div> : null}
      </>, document.body) : null}
    </div>);
}
export {
  Portal as default
};

