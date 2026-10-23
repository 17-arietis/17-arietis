"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import {
  direction,
  eclipticDirection,
  solarSystem,
  siderealDegrees,
} from "../../astro/ephemeris.js";
import { createSolarDisc } from "../../astro/solarMarkers.js";
import {
  buildConstellations,
  constellationNames as named,
} from "../../astro/constellations.js";
import "./sky.css";

const starName = (star) =>
  star.name ||
  star.proper ||
  [star.bayer || star.flam, star.con].filter(Boolean).join(" ") ||
  `HIP ${star.hip}`;
const MAX_TIME = Date.UTC(2101, 0, 1) - 1;

export default function SkyGate({ onUnlock, onLogin }) {
  const host = useRef(null),
    labelHost = useRef(null),
    engine = useRef(null);
  const [selected, setSelected] = useState(null),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false);
  const [showLines, setShowLines] = useState(true),
    [showNames, setShowNames] = useState(true),
    [showEcliptic, setShowEcliptic] = useState(true),
    [showSettings, setShowSettings] = useState(false),
    [showHint, setShowHint] = useState(false);
  const [speed, setSpeed] = useState(0),
    [now, setNow] = useState(() => Date.now());
  const unlocked =
    selected?.con === "Ari" &&
    (String(selected.flam) === "17" || selected.bayer === "Eta");
  const utc = new Date(now).toISOString();

  function changeSpeed(value) {
    setSpeed(value);
    if (engine.current) engine.current.speed = value;
  }
  function changeTime(value) {
    if (
      !Number.isFinite(value) ||
      value < Date.UTC(1900, 0, 1) ||
      value > MAX_TIME
    )
      return;
    setNow(value);
    changeSpeed(0);
    if (engine.current) {
      engine.current.now = value;
      engine.current.refreshBodies();
    }
  }
  function zoom(delta) {
    if (engine.current)
      engine.current.fov = Math.max(
        18,
        Math.min(100, engine.current.fov + delta),
      );
  }
  function select(star) {
    if (engine.current) engine.current.selected = star;
    setSelected(star);
  }
  function toggleLines() {
    const value = !showLines;
    if (engine.current) engine.current.showLines = value;
    setShowLines(value);
  }
  function toggleNames() {
    const value = !showNames;
    if (engine.current) engine.current.showNames = value;
    setShowNames(value);
  }
  function toggleEcliptic() {
    const value = !showEcliptic;
    if (engine.current) engine.current.showEcliptic = value;
    setShowEcliptic(value);
  }
  function focusBody(id) {
    engine.current?.focusBody(id);
    setShowSettings(false);
  }

  useEffect(() => {
    const element = host.current,
      overlay = labelHost.current,
      abort = new AbortController();
    const state = {
      now: Date.now(),
      speed: 0,
      fov: 65,
      showLines: true,
      showNames: true,
      showEcliptic: true,
      selected: null,
      refreshBodies: () => {},
      focusBody: () => {},
    };
    engine.current = state;
    let ra = 0,
      dec = 0;
    let disposed = false,
      renderer,
      camera,
      scene,
      lineGroup,
      eclipticLine,
      bodyGroup,
      observer,
      frame,
      stars = [],
      figures = [],
      bodies = [],
      width = 1,
      height = 1,
      previous = 0,
      lastProjection = 0,
      lastBodies = -Infinity,
      lastUi = -Infinity,
      anchorSidereal = 0,
      pointer = null;
    const screenVector = new THREE.Vector3(),
      sunDirection = new THREE.Vector3(),
      cameraInverse = new THREE.Quaternion(),
      labelNodes = new Map(),
      starVectors = [];
    function disposeObject(object) {
      object?.traverse((item) => {
        item.geometry?.dispose();
        if (Array.isArray(item.material))
          item.material.forEach((m) => m.dispose());
        else item.material?.dispose();
      });
    }
    function projectVector(vector) {
      screenVector.copy(vector).project(camera);
      return screenVector.z < 1 &&
        Math.abs(screenVector.x) < 1.05 &&
        Math.abs(screenVector.y) < 1.05
        ? {
            x: ((screenVector.x + 1) * width) / 2,
            y: ((1 - screenVector.y) * height) / 2,
          }
        : null;
    }
    function project(star) {
      screenVector.set(...direction(star.ra, star.dec)).multiplyScalar(100);
      return projectVector(screenVector);
    }
    function refreshBodies() {
      if (!scene) return;
      bodies = solarSystem(state.now);
      if (state.selected?.type) {
        state.selected =
          bodies.find((body) => body.id === state.selected.id) || null;
        setSelected(state.selected);
      }
      sunDirection.set(...direction(bodies[0].ra, bodies[0].dec));
      if (!bodyGroup) {
        bodyGroup = new THREE.Group();
        scene.add(bodyGroup);
        for (const body of bodies) {
          const mesh =
            body.id === "sun" || body.id === "moon"
              ? createSolarDisc(body, Math.min(devicePixelRatio, 2))
              : new THREE.Mesh(
                  new THREE.SphereGeometry(0.15, 12, 8),
                  new THREE.MeshBasicMaterial({ color: body.color }),
                );
          bodyGroup.add(mesh);
        }
      }
      bodies.forEach((body, i) =>
        bodyGroup.children[i].position.set(
          ...direction(body.ra, body.dec).map((x) => x * 95),
        ),
      );
    }
    state.refreshBodies = refreshBodies;
    function resize() {
      if (!renderer) return;
      width = Math.max(1, element.clientWidth);
      height = Math.max(1, element.clientHeight);
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      lineGroup?.children.forEach((line) =>
        line.material.resolution?.set(width, height),
      );
      eclipticLine?.material.resolution.set(width, height);
    }
    function setLabel(id, text, kind, position, visible) {
      let node = labelNodes.get(id);
      if (!node) {
        node = document.createElement("span");
        node.className = kind;
        node.textContent = text;
        overlay.appendChild(node);
        labelNodes.set(id, node);
      }
      node.style.display = position && visible ? "" : "none";
      if (position && visible) {
        node.style.left = `${position.x}px`;
        node.style.top = `${position.y}px`;
      }
    }
    function tick(timestamp) {
      if (disposed) return;
      frame = requestAnimationFrame(tick);
      const delta = previous ? Math.min(timestamp - previous, 100) : 0;
      previous = timestamp;
      if (state.speed)
        state.now = Math.min(MAX_TIME, state.now + delta * state.speed);
      if (timestamp - lastBodies >= 500) {
        lastBodies = timestamp;
        if (state.speed) refreshBodies();
      }
      if (timestamp - lastUi >= 500) {
        lastUi = timestamp;
        if (state.speed) setNow(state.now);
      }
      if (camera.fov !== state.fov) {
        camera.fov = state.fov;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(
        ...direction(
          (ra + siderealDegrees(state.now, 121.47) - anchorSidereal) / 15,
          dec,
        ),
      );
      lineGroup.visible = state.showLines;
      eclipticLine.visible = state.showEcliptic;
      cameraInverse.copy(camera.quaternion).invert();
      for (const mesh of bodyGroup.children)
        if (mesh.userData.isDisc) {
          mesh.material.uniforms.zoom.value =
            Math.tan((65 * Math.PI) / 360) /
            Math.tan((state.fov * Math.PI) / 360);
          mesh.material.uniforms.lightDirection.value
            .copy(sunDirection)
            .applyQuaternion(cameraInverse);
        }
      renderer.render(scene, camera);
      if (timestamp - lastProjection < 33) return;
      lastProjection = timestamp;
      for (const figure of figures)
        setLabel(
          figure.id,
          figure.text,
          "constellation",
          project(figure),
          state.showNames,
        );
      for (const body of bodies) {
        const p = project(body);
        if (p && (body.id === "sun" || body.id === "moon"))
          p.y += Math.max(
            0,
            (body.id === "sun" ? 8 : 12) *
              (Math.tan((65 * Math.PI) / 360) /
                Math.tan((state.fov * Math.PI) / 360) -
                1),
          );
        setLabel(
          body.id,
          body.name,
          `planet ${body.id === "sun" ? "sun-label" : body.id === "moon" ? "moon-label" : ""}`,
          p,
          state.showNames,
        );
      }
      setLabel(
        "selection",
        "",
        "selected",
        state.selected ? project(state.selected) : null,
        !!state.selected,
      );
    }
    function nearest(x, y, maxDistance) {
      let best = null,
        distance = maxDistance;
      for (let i = 0; i < stars.length; i++) {
        const p = projectVector(starVectors[i]);
        if (!p) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < distance) {
          distance = d;
          best = stars[i];
        }
      }
      for (const body of bodies) {
        const p = project(body);
        if (!p) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < distance) {
          distance = d;
          best = body;
        }
      }
      return best;
    }
    function choose(star) {
      state.selected = star;
      setSelected(star);
    }
    state.focusBody = (id) => {
      const body = bodies.find((item) => item.id === id);
      if (!body) return;
      ra = body.ra * 15 - siderealDegrees(state.now, 121.47) + anchorSidereal;
      dec = body.dec;
      choose(body);
    };
    function down(event) {
      element.focus();
      element.setPointerCapture(event.pointerId);
      pointer = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
      };
    }
    function move(event) {
      if (!pointer || pointer.id !== event.pointerId) return;
      const dx = event.clientX - pointer.x,
        dy = event.clientY - pointer.y;
      if (
        Math.hypot(
          event.clientX - pointer.startX,
          event.clientY - pointer.startY,
        ) > 5
      )
        pointer.moved = true;
      ra += (dx * state.fov) / height;
      dec = Math.max(-87, Math.min(87, dec + (dy * state.fov) / height));
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    }
    function up(event) {
      if (!pointer || pointer.id !== event.pointerId) return;
      if (!pointer.moved && camera) {
        const rect = element.getBoundingClientRect();
        choose(
          nearest(event.clientX - rect.left, event.clientY - rect.top, 16),
        );
      }
      pointer = null;
    }
    function cancel() {
      pointer = null;
    }
    function wheel(event) {
      event.preventDefault();
      state.fov = Math.max(18, Math.min(100, state.fov + event.deltaY * 0.025));
    }
    function key(event) {
      if (
        [
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "+",
          "-",
          "Enter",
        ].includes(event.key)
      )
        event.preventDefault();
      if (event.key === "ArrowLeft") ra -= 5;
      if (event.key === "ArrowRight") ra += 5;
      if (event.key === "ArrowUp") dec = Math.min(87, dec + 5);
      if (event.key === "ArrowDown") dec = Math.max(-87, dec - 5);
      if (event.key === "+") state.fov = Math.max(18, state.fov - 5);
      if (event.key === "-") state.fov = Math.min(100, state.fov + 5);
      if (event.key === "Enter" && camera) {
        const star = nearest(width / 2, height / 2, 45);
        if (star) choose(star);
      }
    }
    const listeners = {
      pointerdown: down,
      pointermove: move,
      pointerup: up,
      pointercancel: cancel,
      keydown: key,
    };
    for (const [name, listener] of Object.entries(listeners))
      element.addEventListener(name, listener);
    element.addEventListener("wheel", wheel, { passive: false });
    async function start() {
      try {
        const responses = await Promise.all([
          fetch("/data/stars.json", { signal: abort.signal }),
          fetch("/data/constellations.json", { signal: abort.signal }),
        ]);
        if (responses.some((response) => !response.ok))
          throw new Error("星图数据暂时无法加载，请刷新重试。");
        const [catalogue, definitions] = await Promise.all(
          responses.map((response) => response.json()),
        );
        if (disposed) return;
        if (!Array.isArray(catalogue) || !catalogue.length)
          throw new Error("星表数据为空");
        stars = [...catalogue, ...definitions.supplementalStars];
        figures = buildConstellations(stars, definitions.constellations);
        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(65, 1, 0.1, 200);
        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        element.appendChild(renderer.domElement);
        const coords = [],
          colors = [],
          sizes = [];
        for (const star of stars) {
          const vector = new THREE.Vector3(
            ...direction(star.ra, star.dec),
          ).multiplyScalar(100);
          starVectors.push(vector);
          coords.push(vector.x, vector.y, vector.z);
          const color = new THREE.Color(
            Number(star.ci) > 1
              ? "#ffd6ac"
              : Number(star.ci) < 0
                ? "#b8d5ff"
                : "#e6eef9",
          );
          colors.push(color.r, color.g, color.b);
          sizes.push(Math.max(1.05, 4.4 - Number(star.mag) * 0.51));
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(coords, 3),
        );
        geometry.setAttribute(
          "color",
          new THREE.Float32BufferAttribute(colors, 3),
        );
        geometry.setAttribute(
          "size",
          new THREE.Float32BufferAttribute(sizes, 1),
        );
        const material = new THREE.ShaderMaterial({
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          uniforms: { pixelRatio: { value: Math.min(devicePixelRatio, 2) } },
          vertexShader:
            "attribute float size; varying vec3 vColor; uniform float pixelRatio; void main(){vColor=color;gl_PointSize=size*pixelRatio*2.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
          fragmentShader:
            "varying vec3 vColor; void main(){float d=length(gl_PointCoord-0.5)*2.0;if(d>1.0)discard;gl_FragColor=vec4(vColor,pow(1.0-d,1.4));}",
        });
        scene.add(new THREE.Points(geometry, material));
        lineGroup = new THREE.Group();
        scene.add(lineGroup);
        const lines = new LineSegmentsGeometry();
        lines.setPositions(figures.flatMap((figure) => figure.vertices));
        lineGroup.add(
          new LineSegments2(
            lines,
            new LineMaterial({
              color: 0x85b5d5,
              linewidth: 1.35,
              transparent: true,
              opacity: 0.7,
              depthWrite: false,
            }),
          ),
        );
        const eclipticVertices = [];
        for (let longitude = 0; longitude < 360; longitude += 0.5)
          eclipticVertices.push(
            ...eclipticDirection(longitude).map((v) => v * 99),
            ...eclipticDirection(longitude + 0.5).map((v) => v * 99),
          );
        const eclipticGeometry = new LineSegmentsGeometry();
        eclipticGeometry.setPositions(eclipticVertices);
        eclipticLine = new LineSegments2(
          eclipticGeometry,
          new LineMaterial({
            color: 0xd9ad69,
            linewidth: 1.5,
            transparent: true,
            opacity: 0.85,
            depthWrite: false,
            dashed: true,
            dashSize: 1.7,
            gapSize: 0.8,
          }),
        );
        eclipticLine.computeLineDistances();
        scene.add(eclipticLine);
        refreshBodies();
        ra = bodies[0].ra * 15;
        dec = bodies[0].dec;
        anchorSidereal = siderealDegrees(state.now, 121.47);
        observer = new ResizeObserver(resize);
        observer.observe(element);
        resize();
        setReady(true);
        frame = requestAnimationFrame(tick);
      } catch (exception) {
        if (disposed || exception.name === "AbortError") return;
        setError(
          exception.message.includes("WebGL")
            ? "当前浏览器无法启动 3D 星空，请开启硬件加速或更换浏览器。"
            : exception.message,
        );
      }
    }
    start();
    return () => {
      disposed = true;
      abort.abort();
      cancelAnimationFrame(frame);
      observer?.disconnect();
      for (const [name, listener] of Object.entries(listeners))
        element.removeEventListener(name, listener);
      element.removeEventListener("wheel", wheel);
      disposeObject(scene);
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer?.domElement.remove();
      overlay.replaceChildren();
      if (engine.current === state) engine.current = null;
    };
  }, []);

  return (
    <main className="observatory">
      <div
        ref={host}
        className="sky-canvas"
        tabIndex={0}
        role="application"
        aria-label="三维星空。拖动旋转，滚轮缩放；方向键移动，回车选择中央星体。"
      />
      <div className="sky-vignette" />
      <div ref={labelHost} className="sky-labels" aria-hidden="true" />
      <header className="sky-header">
        <a className="observatory-brand" href="/" aria-label="观测站首页">
          <img src="/logo.svg" alt="" />
          <span>
            17 ARIETIS<small>PRIVATE OBSERVATORY</small>
          </span>
        </a>
        <button className="login-shortcut" onClick={onLogin}>
          登录
        </button>
      </header>
      <section className="sky-intro">
        <div className="overline">A QUIET PLACE AMONG THE STARS</div>
        <h1>
          在星光之间，
          <br />
          找到我们的坐标。
        </h1>
        <p>
          每一束微光，都有它的归处。
          <br />
          转动星空，寻找那颗为你留亮的星。
        </p>
        <button
          className="hint-button"
          onClick={() => setShowHint((value) => !value)}
        >
          {showHint ? "收起线索 −" : "一点寻找的线索 ↗"}
        </button>
        {showHint ? (
          <div className="sky-hint">
            春分曾停留的牧场，
            <br />
            羊角之外，第十七道微光。
            <br />
            <small>放大星图，轻触恒星查看它的名字。</small>
          </div>
        ) : null}
      </section>
      {error ? (
        <div className="sky-status" role="alert">
          {error}
          <button onClick={onLogin}>快捷登录 →</button>
        </div>
      ) : !ready ? (
        <div className="sky-status">正在展开真实星图…</div>
      ) : null}
      {selected ? (
        <aside className="star-card">
          <button
            className="card-close"
            onClick={() => select(null)}
            aria-label="关闭天体信息"
          >
            ×
          </button>
          <div className="overline">{selected.type || "CATALOGUED STAR"}</div>
          <h2>{starName(selected)}</h2>
          <p>
            {named[selected.con] || selected.con || "太阳系"}{" "}
            {selected.hip ? <span>· HIP {selected.hip}</span> : null}
          </p>
          <div className="star-stats">
            <div>
              <small>赤经 / RA</small>
              <b>{Number(selected.ra).toFixed(4)} h</b>
            </div>
            <div>
              <small>赤纬 / DEC</small>
              <b>{Number(selected.dec).toFixed(4)}°</b>
            </div>
            {!selected.type ? (
              <div>
                <small>视星等 / MAG</small>
                <b>{Number(selected.mag).toFixed(2)}</b>
              </div>
            ) : null}
          </div>
          {unlocked ? (
            <>
              <div className="gate-found">
                频率已吻合。欢迎来到星光的另一侧。
              </div>
              <button
                className="enter-gate"
                onClick={() => onUnlock?.({ starId: "17-ari" })}
              >
                领取通行证，进入注册 <span>↗</span>
              </button>
            </>
          ) : (
            <p className="card-note">
              {selected.type
                ? "地心开普勒近似 · 图示尺寸非比例"
                : "每一颗恒星，都记录着一段遥远的故事。"}
            </p>
          )}
        </aside>
      ) : null}
      <div className="sky-controls">
        <nav className="sky-tools" aria-label="星图工具">
          <button
            className={showLines ? "active" : ""}
            onClick={toggleLines}
            aria-pressed={showLines}
            title="星座连线"
          >
            <span>⌁</span>
            <small>连线</small>
          </button>
          <button
            className={showNames ? "active" : ""}
            onClick={toggleNames}
            aria-pressed={showNames}
            title="天体名称"
          >
            <span>Aa</span>
            <small>名称</small>
          </button>
          <button
            className={`ecliptic-toggle ${showEcliptic ? "active" : ""}`}
            onClick={toggleEcliptic}
            aria-pressed={showEcliptic}
            title="黄道"
          >
            <span>⊙</span>
            <small>黄道</small>
          </button>
          <i />
          <button onClick={() => zoom(-8)} aria-label="放大星图">
            ＋
          </button>
          <button onClick={() => zoom(8)} aria-label="缩小星图">
            −
          </button>
          <i />
          <button
            className={showSettings ? "active" : ""}
            onClick={() => setShowSettings((value) => !value)}
            title="时间设置"
          >
            <span>◷</span>
            <small>时间</small>
          </button>
        </nav>
        <time className="sky-time" dateTime={utc} aria-label="观测时间 UTC">
          {utc.slice(0, 10).replaceAll("-", " / ")}{" "}
          <span>{utc.slice(11, 19)}</span> <span>UTC</span>
        </time>
      </div>
      {showSettings ? (
        <section className="time-settings">
          <div className="overline">OBSERVATION TIME</div>
          <label>
            观测时间（UTC）
            <input
              type="datetime-local"
              value={utc.slice(0, 16)}
              min="1900-01-01T00:00"
              max="2100-12-31T23:59"
              onInput={(event) =>
                changeTime(Date.parse(`${event.currentTarget.value}Z`))
              }
            />
          </label>
          <label>
            时间流速
            <select
              value={speed}
              onChange={(event) => changeSpeed(Number(event.target.value))}
            >
              <option value={0}>暂停</option>
              <option value={1}>实时 ×1</option>
              <option value={60}>×60</option>
              <option value={3600}>×3600</option>
              <option value={86400}>一天 / 秒</option>
            </select>
          </label>
          <button onClick={() => changeTime(Date.now())}>回到现在 ↺</button>
          <div className="body-locations">
            <button onClick={() => focusBody("sun")}>☉ 定位太阳</button>
            <button onClick={() => focusBody("moon")}>☾ 定位月球</button>
          </div>
          <small>
            1900—2100 · 无大气折射、摄动与恒星自行。
            <br />
            全天球模式，不隐藏地平线以下的天体。
          </small>
        </section>
      ) : null}
    </main>
  );
}
