// ---------- Downloads: newest release from GitHub, highlighted for the visitor's system ----------
const REPO = "Kevin-Git011/planout";
const ASSETS = { exe: /setup\.exe$/i, dmg: /\.dmg$/i, appimage: /\.AppImage$/i, deb: /\.deb$/i };
const LABEL = { windows: "Windows", mac: "Mac", linux: "Linux" };
const ASSET_OF = { windows: "exe", mac: "dmg", linux: "appimage" };

function detectOs() {
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return null; // phones: show every option
  const p = (navigator.userAgentData?.platform || navigator.platform || ua).toLowerCase();
  if (p.includes("win")) return "windows";
  if (p.includes("mac")) return "mac";
  if (p.includes("linux") || p.includes("x11")) return "linux";
  return null;
}

const os = detectOs();
const mainBtn = document.getElementById("main-dl");
const mainMeta = document.getElementById("main-meta");

function pointMainButton() {
  if (!os) return;
  const a = document.querySelector(`[data-asset="${ASSET_OF[os]}"]`);
  mainBtn.href = a.href;
  mainBtn.textContent = `Download for ${LABEL[os]}`;
  mainMeta.textContent = `Version ${document.querySelector("[data-version]").textContent} · ${a.querySelector("small").textContent} · also for ${Object.values(LABEL).filter((l) => l !== LABEL[os]).join(" and ")}`;
  document.querySelector(`.dl[data-os="${os}"]`).classList.add("mine");
}

// The page links to v0.1.0 in the HTML; this swaps in whatever release is newest, so new versions need no page edit.
fetch(`https://api.github.com/repos/${REPO}/releases/latest`)
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then((rel) => {
    const version = rel.tag_name.replace(/^v/, "");
    document.querySelectorAll("[data-version]").forEach((el) => (el.textContent = version));
    for (const [key, re] of Object.entries(ASSETS)) {
      const asset = rel.assets.find((x) => re.test(x.name));
      const link = document.querySelector(`[data-asset="${key}"]`);
      if (!asset || !link) continue;
      link.href = asset.browser_download_url;
      link.querySelector("small").textContent = `${Math.round(asset.size / 1048576)} MB`;
    }
  })
  .catch(() => {}) // offline or rate-limited: the v0.1.0 links in the HTML still work
  .finally(pointMainButton);

// ---------- Demo board ----------
const W = 600, H = 340;
const canvas = document.getElementById("canvas");
const stage = document.getElementById("stage");
const edgesSvg = document.getElementById("edges");
const promptBtn = document.getElementById("prompt-btn");
const box = document.getElementById("prompt-box");
const toast = document.getElementById("toast");

const START = {
  idea: { x: 26, y: 34, w: 156, h: 78, kind: "note", text: "<b>Idea</b>\nco-op mode for 2" },
  proto: { x: 246, y: 40, w: 150, h: 62, kind: "rect", colour: "blue", text: "Prototype" },
  test: { x: 246, y: 168, w: 150, h: 104, kind: "diamond", colour: "amber", text: "Playtest:\nfun?" },
  ship: { x: 452, y: 190, w: 128, h: 62, kind: "ellipse", colour: "green", text: "Ship it" },
  fix: { x: 34, y: 190, w: 150, h: 62, kind: "rect", colour: "red", text: "Fix what\nwasn't fun", added: true },
};
const NAMES = { idea: "Note card", proto: "Process", test: "Decision", ship: "Start/End", fix: "Process" };
const EDGES = [
  { from: "idea", to: "proto" },
  { from: "proto", to: "test" },
  { from: "test", to: "ship", label: "yes" },
  { from: "test", to: "fix", label: "no", added: true },
  { from: "fix", to: "proto", label: "try again", added: true },
];

let nodes, selected = new Set(), shown = false, run = 0;
const els = {};

function shapeSvg(n) {
  const s = `class="shape" vector-effect="non-scaling-stroke"`;
  if (n.kind === "rect") return `<svg viewBox="0 0 ${n.w} ${n.h}"><rect ${s} x="1" y="1" width="${n.w - 2}" height="${n.h - 2}" rx="10"/></svg>`;
  if (n.kind === "ellipse") return `<svg viewBox="0 0 ${n.w} ${n.h}"><ellipse ${s} cx="${n.w / 2}" cy="${n.h / 2}" rx="${n.w / 2 - 1}" ry="${n.h / 2 - 1}"/></svg>`;
  if (n.kind === "diamond") return `<svg viewBox="0 0 ${n.w} ${n.h}"><polygon ${s} points="${n.w / 2},1 ${n.w - 1},${n.h / 2} ${n.w / 2},${n.h - 1} 1,${n.h / 2}"/></svg>`;
  return "";
}

function build() {
  nodes = structuredClone(START);
  for (const el of stage.querySelectorAll(".node")) el.remove();
  for (const [id, n] of Object.entries(nodes)) {
    const el = document.createElement("div");
    el.className = `node ${n.kind === "note" ? "note" : n.colour}${n.added ? " hidden" : ""}`;
    el.innerHTML = `${shapeSvg(n)}<span>${n.text}</span>`;
    el.dataset.id = id;
    stage.appendChild(el);
    els[id] = el;
    place(id);
  }
  selected.clear();
  shown = false;
  drawEdges();
}

function place(id) {
  const n = nodes[id], el = els[id];
  Object.assign(el.style, { left: n.x + "px", top: n.y + "px", width: n.w + "px", height: n.h + "px" });
  el.classList.toggle("sel", selected.has(id));
}

// Edge-to-edge point, the same maths PlanOut uses for its own arrows.
function edge(n, dx, dy) {
  const hw = n.w / 2 + 7, hh = n.h / 2 + 7;
  const t = n.kind === "ellipse" ? 1 / Math.hypot(dx / hw, dy / hh)
    : n.kind === "diamond" ? 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh)
    : Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
  return [dx * t, dy * t];
}

function drawEdges(fresh = false) {
  for (const el of edgesSvg.querySelectorAll("line, text")) el.remove();
  for (const e of EDGES) {
    if (e.added && !shown) continue;
    const a = nodes[e.from], b = nodes[e.to];
    const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
    const [sx, sy] = edge(a, bx - ax, by - ay), [ex, ey] = edge(b, ax - bx, ay - by);
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    const p = { x1: ax + sx, y1: ay + sy, x2: bx + ex, y2: by + ey };
    for (const k in p) line.setAttribute(k, p[k].toFixed(1));
    if (e.added && fresh) line.classList.add("new");
    edgesSvg.appendChild(line);
    if (e.label) {
      const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
      t.setAttribute("x", ((p.x1 + p.x2) / 2).toFixed(1));
      t.setAttribute("y", ((p.y1 + p.y2) / 2).toFixed(1));
      t.textContent = e.label;
      edgesSvg.appendChild(t);
    }
  }
}

// The stage is drawn at 600×340 and scaled to fit the card.
let scale = 1;
new ResizeObserver(() => {
  scale = canvas.clientWidth / W;
  stage.style.transform = `scale(${scale})`;
}).observe(canvas);

// Drag to move, click to select (several at once is fine), click the background to clear.
let drag = null;
canvas.addEventListener("pointerdown", (ev) => {
  const el = ev.target.closest(".node");
  if (!el) {
    if (!ev.target.closest(".prompt-box")) (selected.clear(), Object.keys(nodes).forEach(place));
    return;
  }
  const id = el.dataset.id, n = nodes[id];
  drag = { id, dx: ev.clientX / scale - n.x, dy: ev.clientY / scale - n.y, sx: ev.clientX, sy: ev.clientY, moved: false };
  el.setPointerCapture(ev.pointerId);
});
canvas.addEventListener("pointermove", (ev) => {
  if (!drag) return;
  if (Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) > 3) drag.moved = true;
  if (!drag.moved) return;
  const n = nodes[drag.id];
  n.x = Math.max(0, Math.min(W - n.w, ev.clientX / scale - drag.dx));
  n.y = Math.max(0, Math.min(H - n.h, ev.clientY / scale - drag.dy));
  place(drag.id);
  drawEdges();
});
canvas.addEventListener("pointerup", () => {
  if (drag && !drag.moved) {
    selected.has(drag.id) ? selected.delete(drag.id) : selected.add(drag.id);
    place(drag.id);
    promptBtn.classList.toggle("pulse", selected.size > 0 && !shown);
  }
  drag = null;
});

// ---------- Select → Prompt → Claude's changes, played out ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const textOf = (id) => START[id].text.replace(/<\/?b>/g, "").replace(/\n/g, " ");
const ACTION = "Find what's missing here. Add it next to the others, connected.";

function promptText() {
  const sel = [...selected].filter((id) => !nodes[id].added || shown);
  const lines = ["[Board: roadmap] file: boards/roadmap.board.json", "Selected:"];
  for (const id of sel) lines.push(`- #${id} (${NAMES[id]}) at ${Math.round(nodes[id].x)}, ${Math.round(nodes[id].y)}: "${textOf(id)}"`);
  const conn = EDGES.filter((e) => (!e.added || shown) && (sel.includes(e.from) || sel.includes(e.to)));
  if (conn.length) lines.push("Connected:", ...conn.map((e) => `- #${e.from} → #${e.to}${e.label ? ` (arrow: "${e.label}")` : ""}`));
  lines.push(`Request: ${ACTION}`);
  return lines.join("\n");
}

async function play() {
  const me = ++run;
  const alive = () => me === run;
  if (shown) { build(); promptBtn.textContent = "Prompt"; return; } // second press: replay from the start
  if (!selected.size) (selected.add("test"), place("test"));
  promptBtn.classList.remove("pulse");
  promptBtn.disabled = true;

  box.hidden = false;
  box.innerHTML = `<label>What should change? (${selected.size} selected)</label>
    <div class="pb-chips"><span>Explain</span><span>Connect</span><span class="find">Find gaps</span><span>Arrange</span><span>To flowchart</span></div>
    <div class="pb-text"></div><div class="pb-row"><span>Copy prompt</span></div>`;
  await sleep(600);
  if (!alive()) return;
  box.querySelector(".find").classList.add("on");
  const field = box.querySelector(".pb-text");
  for (let i = 1; i <= ACTION.length; i += 2) {
    field.textContent = ACTION.slice(0, i);
    await sleep(22);
    if (!alive()) return;
  }
  field.textContent = ACTION;
  await sleep(350);
  box.querySelector(".pb-row span").classList.add("hit");
  await sleep(250);
  if (!alive()) return;
  box.innerHTML = `<span class="ok">✓ Prompt copied. Paste it into Claude.</span><pre></pre>`;
  box.querySelector("pre").textContent = promptText();
  await sleep(2200);
  if (!alive()) return;
  box.innerHTML = `<span class="working">Claude is editing roadmap.board.json<i>…</i></span>`;
  await sleep(1300);
  if (!alive()) return;
  box.hidden = true;

  shown = true;
  els.fix.classList.remove("hidden");
  els.fix.classList.add("pop");
  drawEdges(true);
  toast.textContent = "Claude's changes: 3 applied";
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2600);
  promptBtn.textContent = "Replay";
  promptBtn.disabled = false;
}
promptBtn.addEventListener("click", play);

build();

// ---------- Scroll reveals + the big board drawing itself in ----------
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const bigBoard = document.getElementById("big-board");
document.querySelectorAll("#big-board .cards > g").forEach((g, i) => g.style.setProperty("--i", i));

function countUp(el, to) {
  if (calm) return;
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 1400);
    el.textContent = Math.round(to * (1 - (1 - k) ** 3)).toLocaleString("en-US");
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// The prompt example types itself out in about a second, colours kept (it fills the text nodes in order).
function typeCode(pre) {
  if (calm) return;
  const nodes = [], walk = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) nodes.push([walk.currentNode, walk.currentNode.data]);
  const total = nodes.reduce((n, [, t]) => n + t.length, 0);
  pre.style.minHeight = pre.offsetHeight + "px"; // keep its size so the page does not jump as lines appear
  for (const [n] of nodes) n.data = "";
  const t0 = performance.now();
  pre.classList.add("typing");
  const step = (t) => {
    let left = Math.round(total * Math.min(1, (t - t0) / 1000));
    for (const [n, full] of nodes) { n.data = full.slice(0, Math.max(0, left)); left -= full.length; }
    if (t - t0 < 1000) requestAnimationFrame(step); else pre.classList.remove("typing");
  };
  requestAnimationFrame(step);
}

// Plays when 18% is on screen and resets once fully off screen, so it plays again every time you come back.
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.intersectionRatio >= 0.18 && !e.target.classList.contains("in")) {
      e.target.classList.add("in");
      if (e.target === bigBoard) countUp(document.getElementById("count"), 12400);
      if (e.target.classList.contains("code")) typeCode(e.target);
    } else if (!e.isIntersecting) e.target.classList.remove("in");
  }
}, { threshold: [0, 0.18] });

if (!calm) {
  // Headings and blocks rise in; tiles in a row follow each other a little.
  const groups = [".features h2", ".bento .tile", ".show-head", ".ai-copy", ".code", ".download h2", ".download .sub", ".dl"];
  for (const sel of groups) {
    document.querySelectorAll(sel).forEach((el, i) => {
      el.classList.add("reveal");
      el.style.setProperty("--delay", `${(i % 3) * 0.09}s`);
      seen.observe(el);
    });
  }
}
seen.observe(bigBoard);

// ---------- Slideshow scrolling: one wheel/key step glides to the next stop ----------
// Stops = the top of each section, plus its bottom when it is taller than the screen (so nothing is skipped).
const NAV = 64;
function stops() {
  const max = document.documentElement.scrollHeight - innerHeight;
  const out = [0, max];
  for (const el of document.querySelectorAll("main > section")) {
    const top = el.offsetTop - NAV;
    const end = el.offsetTop + el.offsetHeight - parseFloat(getComputedStyle(el).paddingBottom); // where its content ends
    if (el.offsetHeight > innerHeight - NAV) out.push(top, end - innerHeight + 40); // tall: its top, then its end
    else out.push(el.id === "showcase" ? end - innerHeight + 48 : top); // the big board ends near the screen bottom so the next part stays hidden; the rest start at the top
  }
  return [...new Set(out.map((y) => Math.round(Math.max(0, Math.min(max, y)))))].sort((a, b) => a - b);
}

let gliding = false, quietUntil = 0;
function glide(dir) {
  const y = scrollY, list = stops();
  const to = dir > 0 ? list.find((s) => s > y + 4) : list.findLast((s) => s < y - 4);
  if (to === undefined) return;
  if (calm) return scrollTo({ top: to, behavior: "instant" });
  gliding = true;
  const from = y, t0 = performance.now(), ms = Math.min(900, 450 + Math.abs(to - from) * 0.35);
  const ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    scrollTo({ top: from + (to - from) * ease(k), behavior: "instant" });
    if (k < 1) requestAnimationFrame(step);
    else (gliding = false), (quietUntil = performance.now() + 350); // trackpads keep sending wheel events after a flick
  };
  requestAnimationFrame(step);
}

addEventListener("wheel", (e) => {
  if (e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return; // zooming, or sideways (the big board on small screens)
  e.preventDefault();
  if (!gliding && performance.now() > quietUntil && Math.abs(e.deltaY) > 2) glide(Math.sign(e.deltaY));
}, { passive: false });

addEventListener("keydown", (e) => {
  if (e.target.closest("input, textarea, [contenteditable]") || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === " " && e.target.closest("button, a")) return; // Space presses the focused button
  const dir = { ArrowDown: 1, PageDown: 1, " ": e.shiftKey ? -1 : 1, ArrowUp: -1, PageUp: -1 }[e.key];
  if (!dir) return;
  e.preventDefault();
  if (!gliding) glide(dir);
});
