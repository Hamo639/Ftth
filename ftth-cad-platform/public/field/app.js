// generated from engine/offline_template.html by engine/field_app.py

const D = window.FTTH;
const STATUSES = [
  ["not_started", "لسه", "#94a3b8"], ["in_progress", "شغالة", "#f59e0b"], ["done", "خلصت", "#16a34a"],
  ["duct", "خلصت بمواسير", "#2563eb"], ["no_cores", "لا يتم فتح كور", "#7c3aed"], ["blocked", "مشكلة", "#dc2626"],
];
const SC = Object.fromEntries(STATUSES.map(([id, ar, c]) => [id, c]));
const SA = Object.fromEntries(STATUSES.map(([id, ar]) => [id, ar]));
const ROLE = { X: "X-Box", H: "Hub", C: "Closure", F: "FAT" };

// ---------- data ----------
const B = D.buildings.map(([h, id, xb, x, y, fl, users, name]) => ({ h, id, xb, x, y, fl, users, name }));
const DV = D.devices.map(([h, k, n, xb, x, y, fl, ports, bl, cl, kind]) => ({ h, k, n, xb, x, y, fl, ports, bl, cl, kind: kind || "", key: xb + "/" + n }));
const byH = new Map(B.map((b) => [b.h, b]));
const boxesOf = new Map();
for (const d of DV) if (d.bl) (boxesOf.get(d.bl) || boxesOf.set(d.bl, []).get(d.bl)).push(d);
const bbox = (flat) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < flat.length; i += 2) { const x = flat[i], y = flat[i + 1]; if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } return [a, b, c, d]; };
const toPath = (flat) => { const p = new Path2D(); for (let i = 0; i < flat.length; i += 2) i ? p.lineTo(flat[i], flat[i + 1]) : p.moveTo(flat[0], flat[1]); p.closePath(); return p; };
const centroid = (flat) => { let x = 0, y = 0, n = flat.length / 2; for (let i = 0; i < flat.length; i += 2) { x += flat[i]; y += flat[i + 1]; } return [x / n, y / n]; };
const ZONES = D.zones.map(([label, flat]) => ({ label, path: toPath(flat), c: centroid(flat), area: flat.length, bb: bbox(flat) }));
const OUT = D.outlines.map(([owner, flat]) => ({ owner, path: toPath(flat), b: byH.get(owner), bb: bbox(flat) }));
const FOOT = D.footprints.map((flat) => ({ path: toPath(flat), bb: bbox(flat) }));
const outlined = new Set(D.outlines.map(([o]) => o));
const xLabels = {};
for (const z of ZONES) if (!xLabels[z.label] || z.area > xLabels[z.label].area) xLabels[z.label] = z;

// ---------- saved state (this phone only) ----------
const KEY = "ftth-offline:" + D.key;
let S = { b: {}, f: {} };
try { S = JSON.parse(localStorage.getItem(KEY)) || S; } catch (e) {}
S.p = S.p || {};
S.i = S.i || {};  // box & cable installed: { "X1/H1L1B1": { s: box, c: cable, a: actual metres, n: note, t } }
// What the website had when this file was made. A record is taken when the phone has none,
// or when the website's copy is newer than the phone's, so a newer file updates without losing field work.
const newer = (mine, theirs) => !mine || (theirs.t && (!mine.t || theirs.t > mine.t));
function mergeState(o) {
  let n = 0;
  for (const part of ["b", "i", "f"]) for (const [k, e] of Object.entries((o && o[part]) || {})) if (e && newer(S[part][k], e)) { S[part][k] = e; n++; }
  for (const [x, r] of Object.entries((o && o.p) || {})) for (const [f, v] of Object.entries(r || {})) { S.p[x] = S.p[x] || {}; if (S.p[x][f] == null && v != null) { S.p[x][f] = v; n++; } }
  return n;
}
mergeState({
  b: Object.fromEntries(Object.entries(D.seed || {}).map(([id, e]) => [id, { s: e.status || (e.opened ? "done" : "not_started"), c: e.cores ?? null, f: e.floors ?? null, n: e.note || "", t: e.updated || "" }])),
  i: Object.fromEntries(Object.entries(D.install_seed || {}).map(([k, e]) => [k, { s: e.status || null, c: e.cableStatus ?? e.cable_status ?? null, a: e.cableActual ?? e.cable_actual ?? null, n: e.note || "", t: e.updatedAt || e.updated_at || "" }])),
  p: D.pretest_seed || {},
});
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("مش قادر أحفظ على الموبايل"); } if (window.__syncReady) syncSoon(); };
save();
const statusOf = (id) => (S.b[id] && S.b[id].s) || "not_started";
const check = (b) => { const e = S.b[b.id]; if (!e || !e.c || e.s === "not_started" || e.s === "no_cores") return false; const f = e.f || parseInt(b.fl) || 0; return f > 0 && e.c >= f; };
const faulty = () => DV.filter((d) => S.f[d.key] && S.f[d.key].on);
const INS = { installed: ["اتركب", "#16a34a"], problem: ["مشكلة", "#dc2626"] };
const installable = (d) => d.k !== "X";
// green = box and cable in, amber = one of them, red = a problem, null = nothing yet
function icol(d) {
  const i = S.i[d.key]; if (!i) return null;
  if (i.s === "problem" || i.c === "problem") return "#dc2626";
  if (i.s === "installed" && i.c === "installed") return "#16a34a";
  if (i.s === "installed" || i.c === "installed") return "#f59e0b";
  return null;
}
const design = (d) => { const n = parseFloat(d.cl); return Number.isFinite(n) ? n : null; };
function setInstall(d, patch) { S.i[d.key] = { s: null, c: null, a: null, n: "", ...(S.i[d.key] || {}), ...patch, t: new Date().toISOString() }; save(); draw(); }

// ---------- view ----------
const cv = document.getElementById("map"), ctx = cv.getContext("2d");
let W = 0, H = 0, dpr = 1, view = { cx: D.size[0] / 2, cy: D.size[1] / 2, k: 1 };
let mode = "status", onlyX = "", me = null, selected = null, blink = true, tab = "map";
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight - (document.querySelector(".tabs").offsetHeight || 0);
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
  mcv.width = W * dpr; mcv.height = H * dpr; mcv.style.width = W + "px"; mcv.style.height = H + "px"; draw();
}
function fit() { view = { cx: D.size[0] / 2, cy: D.size[1] / 2, k: Math.min(W / D.size[0], (H - 120) / D.size[1]) * 0.95 }; draw(); }
const sx = (x) => (x - view.cx) * view.k + W / 2, sy = (y) => H / 2 - (y - view.cy) * view.k;
const wx = (px) => (px - W / 2) / view.k + view.cx, wy = (py) => view.cy - (py - H / 2) / view.k;
const widthM = () => W / view.k / 10;

// ---------- theme ----------
const PAL = {
  light: { bg: "#f7f9fc", foot: "#e6ebf2", footLine: "#d3dae5", halo: "#ffffff", ink: "#334155", ink2: "#475569", mark: "#ffffff", gray: "#c7d0dc", todo: "#94a3b8", zoneA: 0.05, zoneX: 0.12, me: "#2563eb" },
  dark: { bg: "#0b1324", foot: "#172238", footLine: "#24324d", halo: "#0b1324", ink: "#d3dceb", ink2: "#a3b1c6", mark: "#0b1324", gray: "#3a4a66", todo: "#64748b", zoneA: 0.07, zoneX: 0.16, me: "#3b82f6" },
};
let P = PAL[document.documentElement.dataset.theme] || PAL.light;
function setTheme(t) {
  document.documentElement.dataset.theme = t; P = PAL[t];
  try { localStorage.setItem("ftth-theme", t); } catch (e) {}
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === "dark" ? "#0a1020" : "#2563eb";
  const b = document.getElementById("theme");
  if (b) b.innerHTML = t === "dark" ? '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' : '<svg class="i" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  draw(); if (tab !== "map") renderPage();
}

// ---------- drawing ----------
// draw() asks for one frame; many calls in the same frame draw once, with all the data, every frame.
let queued = false, legendHtml = "";
function draw() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; drawNow(); }); } }
const seen = (bb, v) => bb[2] >= v[0] && bb[0] <= v[2] && bb[3] >= v[1] && bb[1] <= v[3];

function drawNow() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(view.k * dpr, 0, 0, -view.k * dpr, (W / 2 - view.cx * view.k) * dpr, (H / 2 + view.cy * view.k) * dpr);
  const px = 1 / view.k, pad = 20 / view.k, V = [wx(0) - pad, wy(H) - pad, wx(W) + pad, wy(0) + pad];
  for (const z of ZONES) {
    if (!seen(z.bb, V)) continue;
    const c = D.colors[z.label] || "#94a3b8", dim = onlyX && z.label !== onlyX;
    ctx.globalAlpha = dim ? 0.02 : (mode === "x" ? P.zoneX : P.zoneA); ctx.fillStyle = c; ctx.fill(z.path);
    ctx.globalAlpha = dim ? 0.15 : 0.9; ctx.strokeStyle = c; ctx.lineWidth = 1.6 * px; ctx.stroke(z.path);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = P.foot; ctx.strokeStyle = P.footLine; ctx.lineWidth = 0.6 * px;
  for (const f of FOOT) if (seen(f.bb, V)) { ctx.fill(f.path); ctx.stroke(f.path); }
  for (const o of OUT) {
    const b = o.b; if (onlyX && b && b.xb !== onlyX) continue;
    if (!seen(o.bb, V)) continue;
    let c;
    if (mode === "status") { const s = b ? statusOf(b.id) : "not_started"; c = SC[s]; ctx.globalAlpha = s === "not_started" ? 0.35 : 0.8; }
    else if (mode === "install") { c = P.todo; ctx.globalAlpha = 0.25; }
    else { c = (b && D.colors[b.xb]) || "#94a3b8"; ctx.globalAlpha = 0.35; }
    ctx.fillStyle = c; ctx.fill(o.path); ctx.globalAlpha = 1;
    const warn = b && mode === "status" && check(b);
    ctx.strokeStyle = warn ? "#ea580c" : c; ctx.lineWidth = (warn ? 2.5 : 0.7) * px; ctx.stroke(o.path);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (nav && nav.path) {
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    const line = () => { ctx.beginPath(); nav.path.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y)))); };
    line(); ctx.strokeStyle = P.halo; ctx.lineWidth = 9; ctx.stroke();
    line(); ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 5; ctx.stroke();
    const [tx, ty] = nav.path[nav.path.length - 1];
    ctx.beginPath(); ctx.arc(sx(tx), sy(ty), 10, 0, 7); ctx.fillStyle = "#dc2626"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = P.mark; ctx.stroke();
  }
  const wm = widthM();
  // buildings without an outline (or zoomed in): dots
  for (const b of B) {
    if (onlyX && b.xb !== onlyX) continue;
    if (wm > 900 && outlined.has(b.h)) continue;
    const X = sx(b.x), Y = sy(b.y); if (X < -10 || Y < -10 || X > W + 10 || Y > H + 10) continue;
    ctx.beginPath(); ctx.arc(X, Y, wm > 900 ? 3 : 5, 0, 7);
    ctx.fillStyle = mode === "status" ? SC[statusOf(b.id)] : mode === "install" ? P.gray : P.mark; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = mode === "x" ? (D.colors[b.xb] || "#94a3b8") : P.mark; ctx.stroke();
  }
  // boxes when zoomed in; X-Box cabinets always
  const faults = new Set(faulty().map((d) => d.h));
  for (const d of DV) {
    if (onlyX && d.xb !== onlyX) continue;
    const ic = mode === "install" && installable(d) ? icol(d) : null;
    if (wm > 700 && d.k !== "X" && !faults.has(d.h) && !ic) continue;
    const X = sx(d.x), Y = sy(d.y); if (X < -20 || Y < -20 || X > W + 20 || Y > H + 20) continue;
    const big = mode === "install" && wm <= 700 ? 1.35 : 1;
    const c = ic || (mode === "install" && installable(d) ? P.todo : D.colors[d.xb] || "#475569"), r = (d.k === "X" ? 8 : d.k === "H" ? 6 : d.k === "C" ? 5 : 4) * (d.k === "X" ? 1 : big);
    ctx.beginPath();
    if (d.k === "C") { ctx.moveTo(X, Y - r); ctx.lineTo(X + r, Y + r * 0.8); ctx.lineTo(X - r, Y + r * 0.8); ctx.closePath(); }
    else if (d.k === "F") ctx.arc(X, Y, r, 0, 7); else ctx.rect(X - r, Y - r, 2 * r, 2 * r);
    ctx.fillStyle = d.k === "X" ? P.mark : c; ctx.fill(); ctx.lineWidth = d.k === "X" ? 3 : 1.2; ctx.strokeStyle = d.k === "X" ? c : P.mark; ctx.stroke();
    if (faults.has(d.h)) {
      ctx.beginPath(); ctx.arc(X, Y, 11, 0, 7); ctx.fillStyle = blink ? "rgba(220,38,38,.95)" : "rgba(220,38,38,.25)"; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = P.mark; ctx.stroke();
    }
  }
  // labels
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  const label = (t, X, Y, size, color, weight) => { ctx.font = `${weight || 600} ${size}px system-ui, Segoe UI, Roboto, Arial`; ctx.lineWidth = 3; ctx.strokeStyle = P.halo; ctx.strokeText(t, X, Y); ctx.fillStyle = color; ctx.fillText(t, X, Y); };
  if (wm < 260) for (const b of B) { if (onlyX && b.xb !== onlyX) continue; const X = sx(b.x), Y = sy(b.y); if (X > -40 && Y > -10 && X < W + 40 && Y < H + 10) label(b.id.replace(/^A-H_/, ""), X, Y - 12, 11, P.ink); }
  if (wm < 130) for (const d of DV) { if (d.k === "X" || (onlyX && d.xb !== onlyX)) continue; const X = sx(d.x), Y = sy(d.y); if (X > -40 && Y > -10 && X < W + 40 && Y < H + 10) label(d.n, X + 18, Y + 1, 10, P.ink2, 500); }
  for (const [lbl, z] of Object.entries(xLabels)) { if (onlyX && lbl !== onlyX) continue; label(lbl, sx(z.c[0]), sy(z.c[1]), Math.max(12, Math.min(20, 2600 / wm)), D.colors[lbl] || P.ink, 800); }
  drawTags();
  if (selected) {
    const X = sx(selected.x), Y = sy(selected.y);
    ctx.beginPath(); ctx.arc(X, Y, 14, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = P.ink; ctx.stroke();
  }
  legend();
  drawMe();
}
setInterval(() => { if (tab === "map" && faulty().length) { blink = !blink; draw(); } }, 600);

// ---------- notes on the map: what was done, written next to each box / building ----------
// Install view: a tag beside every box that has something recorded (box / cable installed, a
// problem, a note, the actual cable length). Cores view: a tag on buildings with a problem or a note.
// Problems first; tags that would cover another tag are left out until you zoom in.
let TAGS = [];
const TAG_TONE = { green: ["#15803d", "#fff"], amber: ["#b45309", "#fff"], red: ["#dc2626", "#fff"], blue: ["#1d4ed8", "#fff"], grey: ["#475569", "#fff"] };
function boxTag(d) {
  const i = S.i[d.key]; if (!i) return null;
  const box = i.s, cab = i.c, dl = design(d);
  let tone, state;
  if (box === "problem" || cab === "problem") { tone = "red"; state = box === "problem" && cab === "problem" ? "مشكلة بوكس + كابل" : box === "problem" ? "مشكلة في البوكس" : "مشكلة في الكابل"; }
  else if (box === "installed" && cab === "installed") { tone = "green"; state = "✓ بوكس + كابل"; }
  else if (box === "installed") { tone = "amber"; state = "✓ بوكس · لسه الكابل"; }
  else if (cab === "installed") { tone = "amber"; state = "✓ كابل · لسه البوكس"; }
  else if (i.n) { tone = "grey"; state = "ملاحظة"; }
  else return null;
  const len = i.a != null ? `كابل ${i.a} م${dl != null && +i.a !== dl ? ` (رسمة ${dl})` : ""}` : "";
  const note = [i.n || "", len].filter(Boolean).join(" · ");
  return { tone, title: d.n, state, note, prio: tone === "red" ? 0 : i.n ? 1 : 2, item: d, kind: "box" };
}
function buildingTag(b) {
  const e = S.b[b.id]; if (!e) return null;
  const s = e.s || "not_started";
  if (s !== "blocked" && !e.n) return null;
  const tone = s === "blocked" ? "red" : "blue";
  return { tone, title: b.id.replace(/^A-[A-Z]+_/, ""), state: s === "blocked" ? "مشكلة" : SA[s] || "", note: e.n || "", prio: s === "blocked" ? 0 : 1, item: b, kind: "building" };
}
let SHOW_TAGS = true;
try { SHOW_TAGS = localStorage.getItem("ftth-tags") !== "off"; } catch (e) {}
function tagsBtn() { const b = document.getElementById("tags"); b.classList.toggle("on", SHOW_TAGS); b.setAttribute("aria-pressed", SHOW_TAGS); }
function drawTags() {
  TAGS = [];
  if (tab !== "map" || !SHOW_TAGS) return;
  const wm = widthM();
  const list = [];
  if (mode === "install") {
    for (const d of DV) {
      if (!installable(d) || (onlyX && d.xb !== onlyX)) continue;
      const X = sx(d.x), Y = sy(d.y); if (X < -150 || Y < -60 || X > W + 150 || Y > H + 60) continue;
      const t = boxTag(d); if (!t) continue;
      if (t.prio > 0 && wm > 450) continue;          // zoomed out: problems only
      if (wm > 1600) continue;
      t.X = X; t.Y = Y; list.push(t);
    }
  } else if (mode === "status") {
    if (wm > 900) return;
    for (const b of B) {
      if (onlyX && b.xb !== onlyX) continue;
      const X = sx(b.x), Y = sy(b.y); if (X < -150 || Y < -60 || X > W + 150 || Y > H + 60) continue;
      const t = buildingTag(b); if (!t) continue;
      if (t.prio > 0 && wm > 400) continue;
      t.X = X; t.Y = Y; list.push(t);
    }
  } else return;
  list.sort((a, b) => a.prio - b.prio);
  const placed = [], font1 = "700 12.5px system-ui, Segoe UI, Roboto, Arial", font2 = "500 11.5px system-ui, Segoe UI, Roboto, Arial";
  const short = (t, n) => (t.length > n ? t.slice(0, n - 1) + "…" : t);
  ctx.save(); ctx.textBaseline = "middle";
  for (const t of list) {
    const line1 = `${t.title}  ${t.state}`, line2 = t.note ? short(t.note, 34) : "";
    ctx.font = font1; let w = ctx.measureText(line1).width;
    if (line2) { ctx.font = font2; w = Math.max(w, ctx.measureText(line2).width); }
    w += 20; const h = line2 ? 40 : 24;
    // above the box, or below it if there is no room
    let x0 = Math.round(t.X - w / 2), y0 = Math.round(t.Y - 14 - h);
    if (y0 < 70) y0 = Math.round(t.Y + 14);
    x0 = Math.max(6, Math.min(W - w - 6, x0));
    const r = [x0 - 3, y0 - 3, x0 + w + 3, y0 + h + 3];
    if (placed.some((p) => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1])) continue;
    placed.push(r);
    const [bg, fg] = TAG_TONE[t.tone];
    // pointer to the box
    const below = y0 > t.Y, px = Math.max(x0 + 10, Math.min(x0 + w - 10, t.X));
    ctx.beginPath(); ctx.moveTo(px - 6, below ? y0 + 1 : y0 + h - 1); ctx.lineTo(t.X, below ? t.Y + 6 : t.Y - 6); ctx.lineTo(px + 6, below ? y0 + 1 : y0 + h - 1); ctx.closePath();
    ctx.fillStyle = bg; ctx.fill();
    // the tag
    ctx.shadowColor = "rgba(15,23,42,.28)"; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, y0, w, h, 9) : ctx.rect(x0, y0, w, h); ctx.fillStyle = bg; ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = fg; ctx.textAlign = "center"; ctx.direction = "rtl";
    ctx.font = font1; ctx.fillText(line1, x0 + w / 2, y0 + (line2 ? 13 : h / 2));
    if (line2) { ctx.font = font2; ctx.globalAlpha = 0.92; ctx.fillText(line2, x0 + w / 2, y0 + 29); ctx.globalAlpha = 1; }
    ctx.direction = "ltr";
    TAGS.push({ r: [x0, y0, x0 + w, y0 + h], t });
  }
  ctx.restore();
}

function setLegend(el, html) { if (html !== legendHtml) { legendHtml = html; el.innerHTML = html; } }
function legend() {
  const el = document.getElementById("legend");
  if (mode === "x" || tab !== "map") { el.style.display = "none"; return; }
  el.style.display = "flex";
  if (mode === "install") {
    const n = { g: 0, a: 0, r: 0, t: 0 };
    for (const d of DV) if (installable(d) && (!onlyX || d.xb === onlyX)) { n.t++; const c = icol(d); if (c === "#16a34a") n.g++; else if (c === "#f59e0b") n.a++; else if (c === "#dc2626") n.r++; }
    setLegend(el, `<span><i style="background:#94a3b8;border-radius:5px"></i>لسه <b>${n.t - n.g - n.a - n.r}</b></span><span><i style="background:#f59e0b;border-radius:5px"></i>نص <b>${n.a}</b></span><span><i style="background:#16a34a;border-radius:5px"></i>بوكس+كابل <b>${n.g}</b></span><span><i style="background:#dc2626;border-radius:5px"></i>مشكلة <b>${n.r}</b></span>`);
    return;
  }
  const n = Object.fromEntries(STATUSES.map(([id]) => [id, 0]));
  for (const b of B) if (!onlyX || b.xb === onlyX) n[statusOf(b.id)]++;
  const f = faulty().filter((d) => !onlyX || d.xb === onlyX).length;
  setLegend(el, STATUSES.map(([id, ar, c]) => `<span><i style="background:${c}"></i>${ar} <b>${n[id]}</b></span>`).join("") +
    (f ? `<span style="color:#dc2626;font-weight:700"><i style="background:#dc2626;border-radius:5px"></i>أعطال ${f}</span>` : ""));
}

// ---------- gestures ----------
const pts = new Map(); let drag = null, pinch = null, moved = false;
cv.addEventListener("pointerdown", (e) => {
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k, mx: wx((a.x + b.x) / 2), my: wy((a.y + b.y) / 2) }; drag = null; moved = true; }
  else { drag = { x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy }; moved = false; }
});
cv.addEventListener("pointermove", (e) => {
  if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pts.size >= 2) {
    const [a, b] = [...pts.values()], k = clampK(pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    view.k = k; view.cx = pinch.mx - (mx - W / 2) / k; view.cy = pinch.my + (my - H / 2) / k; draw(); return;
  }
  if (!drag) return;
  if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 6) moved = true;
  if (moved) { if (follow) setFollow(false); view.cx = drag.cx - (e.clientX - drag.x) / view.k; view.cy = drag.cy + (e.clientY - drag.y) / view.k; draw(); }
});
const end = (e) => {
  pts.delete(e.pointerId);
  if (pinch) { if (pts.size < 2) pinch = null; return; }
  if (drag && !moved && e.type === "pointerup") tap(e.clientX, e.clientY);
  drag = null;
};
cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
cv.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY); }, { passive: false });
const clampK = (k) => Math.max(Math.min(W / D.size[0], H / D.size[1]) * 0.3, Math.min(k, 20));
function zoomAt(f, X, Y) { const x = wx(X), y = wy(Y); view.k = clampK(view.k * f); view.cx = x - (X - W / 2) / view.k; view.cy = y + (Y - H / 2) / view.k; draw(); }

function tap(X, Y) {
  if (pickStart) { const dest = pickStart; pickStart = null; me = { x: wx(X), y: wy(Y), acc: 3, manual: true }; LOC.x = LOC.y = LOC.fx = LOC.fy = null; draw(); startNav(dest.item, dest.label); return; }
  const hitTag = TAGS.slice().reverse().find(({ r }) => X >= r[0] && X <= r[2] && Y >= r[1] && Y <= r[3]);
  if (hitTag) { open({ kind: hitTag.t.kind, item: hitTag.t.item }); return; }
  const wm = widthM();
  let best = null, bd = 22;
  for (const d of DV) {
    if (onlyX && d.xb !== onlyX) continue;
    if (wm > 700 && d.k !== "X" && !(S.f[d.key] && S.f[d.key].on) && !(mode === "install" && icol(d))) continue;
    const dd = Math.hypot(sx(d.x) - X, sy(d.y) - Y); if (dd < bd) { bd = dd; best = { kind: "box", item: d }; }
  }
  if (!best) {
    const x = wx(X), y = wy(Y);
    for (const o of OUT) if (o.b && (!onlyX || o.b.xb === onlyX) && ctx.isPointInPath(o.path, x, y)) { best = { kind: "building", item: o.b }; break; }
  }
  if (!best) { let bd2 = 20; for (const b of B) { if (onlyX && b.xb !== onlyX) continue; const dd = Math.hypot(sx(b.x) - X, sy(b.y) - Y); if (dd < bd2) { bd2 = dd; best = { kind: "building", item: b }; } } }
  if (best) open(best); else closeSheet();
}
// isPointInPath needs the world transform
const _ip = ctx.isPointInPath.bind(ctx);
ctx.isPointInPath = (path, x, y) => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); const r = _ip(path, x, y); ctx.restore(); return r; };

// ---------- details ----------
const sheet = document.getElementById("sheet"), body = document.getElementById("sheet-body");
function closeSheet() { sheet.classList.remove("open"); selected = null; draw(); if (tab !== "map") renderPage(); badges(); }
function goTo(item, zoom = true) { view.cx = item.x; view.cy = item.y; if (zoom) view.k = clampK(W / 1500); draw(); }
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function direction(item) {
  if (!me) return `<div class="dir">دوس ◎ عشان أعرف مكانك وأقولك المسافة والاتجاه.</div>`;
  const dx = (item.x - me.x) / 10, dy = (item.y - me.y) / 10, dist = Math.hypot(dx, dy);
  const names = ["الشمال", "الشمال الشرقي", "الشرق", "الجنوب الشرقي", "الجنوب", "الجنوب الغربي", "الغرب", "الشمال الغربي"];
  const deg = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  return `<div class="dir">على بعد <b>${Math.round(dist)} م</b> ناحية <b>${names[Math.round(deg / 45) % 8]}</b> (حوالي ${Math.max(1, Math.round(dist / 80))} دقيقة مشي)</div>`;
}

function open(sel) {
  selected = sel.item; sheet.classList.add("open"); draw();
  if (sel.kind === "building") renderBuilding(sel.item); else renderBox(sel.item);
}

function renderBuilding(b) {
  const e = S.b[b.id] || { s: "not_started", c: null, f: null, n: "" }, boxes = (boxesOf.get(b.h) || []).sort((p, q) => p.n.localeCompare(q.n, "en", { numeric: true }));
  const ports = boxes.filter((d) => d.k === "F").reduce((n, d) => n + (d.ports || 0), 0);
  body.innerHTML = `
    <button class="x" onclick="closeSheet()">×</button>
    <div class="sub">Building · ${esc(b.xb)}</div><h2>${esc(b.id)}</h2>
    <div class="statuses">${STATUSES.map(([id, ar, c]) => `<button data-s="${id}" style="${e.s === id ? `background:${c};color:#fff;border-color:${c}` : ""}">${ar}</button>`).join("")}</div>
    <div class="fields">
      <label>الكور<input class="num" id="f-c" type="number" inputmode="numeric" min="0" value="${e.c ?? ""}" ${e.s === "not_started" || e.s === "no_cores" ? "disabled" : ""}></label>
      <label>الأدوار الفعلية<input class="num" id="f-f" type="number" inputmode="numeric" min="0" placeholder="${esc(b.fl || "—")}" value="${e.f ?? ""}"></label>
    </div>
    <label style="margin-top:8px">ملاحظة<textarea id="f-n" dir="auto">${esc(e.n)}</textarea></label>
    ${check(b) ? `<div class="warn">اتأكد من الـ building ده: الكور (${e.c}) ≥ الأدوار (${e.f || b.fl})</div>` : ""}
    ${boxes.length ? `<div class="sec"><span>البوكسات على العمارة (${boxes.length})</span><span>بوكس ${boxes.filter((d) => (S.i[d.key] || {}).s === "installed").length}/${boxes.length} · كابل ${boxes.filter((d) => (S.i[d.key] || {}).c === "installed").length}/${boxes.length}</span></div>
      <div class="ilist">${boxes.map(boxRowHtml).join("")}</div>` : `<div class="sec"><span>مفيش بوكس على العمارة دي</span></div>`}
    <div class="box-head"><div><small>الأدوار (الديزاين)</small><b>${esc(b.fl || "—")}</b></div><div><small>PON users</small><b>${esc(b.users || "—")}</b></div><div><small>البورتات</small><b>${ports}</b></div></div>
    ${b.name ? `<div class="row" style="margin-top:8px"><span>الاسم / العنوان</span><span>${esc(b.name)}</span></div>` : ""}
    <div id="phb"></div>
    ${direction(b)}
    <button class="btn blue" id="nav-go">🧭 ودّيني للعمارة دي</button>`;
  const upd = (patch) => { const cur = S.b[b.id] || { s: "not_started", c: null, f: null, n: "" }; S.b[b.id] = { ...cur, ...patch, t: new Date().toISOString() }; if (S.b[b.id].s === "not_started") S.b[b.id].c = null; if (S.b[b.id].s === "no_cores") S.b[b.id].c = 0; save(); draw(); };
  body.querySelectorAll("[data-s]").forEach((el) => el.onclick = () => { upd({ s: el.dataset.s }); renderBuilding(b); });
  const num = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? n : null; };
  body.querySelector("#f-c").oninput = (ev) => upd({ c: num(ev.target.value) });
  body.querySelector("#f-c").onchange = () => renderBuilding(b);
  body.querySelector("#f-f").oninput = (ev) => upd({ f: num(ev.target.value) });
  body.querySelector("#f-n").oninput = (ev) => upd({ n: ev.target.value });
  bindBoxRows(body, () => renderBuilding(b));
  photoBlock(body.querySelector("#phb"), b.id);
  body.querySelector("#nav-go").onclick = () => startNav(b, b.id);
}

// one box line: colour dot, name, floor, type, cable, and the two ticks
const DVH = new Map(DV.map((d) => [d.h, d]));
function boxRowHtml(d) {
  const i = S.i[d.key] || {}, dl = design(d);
  return `<div class="irow"><i style="background:${icol(d) || "var(--line2)"}"></i>
    <button class="iname" data-box="${d.h}"><b>${esc(d.n)}</b> <small>${esc(d.fl || "—")} · ${esc(d.kind || ROLE[d.k])}</small><small class="blk">كابل ${dl ?? "—"} م${i.a != null && i.a !== dl ? ` → <b style="color:#b45309">${i.a} م</b>` : ""}${i.s === "problem" || i.c === "problem" ? ' · <b style="color:#dc2626">مشكلة</b>' : ""}${S.f[d.key] && S.f[d.key].on ? ' · <b style="color:#dc2626">⚠ عطل</b>' : ""}${i.n ? ` · ${esc(i.n.slice(0, 30))}` : ""}</small></button>
    <button class="tick${i.s === "installed" ? " on" : ""}${i.s === "problem" ? " bad" : ""}" data-tb="${d.h}">بوكس</button>
    <button class="tick${i.c === "installed" ? " on" : ""}${i.c === "problem" ? " bad" : ""}" data-tc="${d.h}">كابل</button></div>`;
}
function bindBoxRows(root, refresh) {
  root.querySelectorAll("[data-box]").forEach((el) => el.onclick = () => { const d = DVH.get(el.dataset.box); goTo(d); open({ kind: "box", item: d }); });
  root.querySelectorAll("[data-tb]").forEach((el) => el.onclick = () => { const d = DVH.get(el.dataset.tb); setInstall(d, { s: (S.i[d.key] || {}).s === "installed" ? null : "installed" }); refresh(); badges(); });
  root.querySelectorAll("[data-tc]").forEach((el) => el.onclick = () => { const d = DVH.get(el.dataset.tc); setInstall(d, { c: (S.i[d.key] || {}).c === "installed" ? null : "installed" }); refresh(); badges(); });
}

function installBlock(d) {
  if (!installable(d)) return "";
  const i = S.i[d.key] || {}, dl = design(d);
  const chips = (field, val) => [[null, "لسه", "#94a3b8"], ["installed", "اتركب", "#16a34a"], ["problem", "مشكلة", "#dc2626"]].map(([id, ar, c]) =>
    `<button data-${field}="${id ?? ""}" style="${val === id || (!val && !id) ? `background:${c};color:#fff;border-color:${c}` : ""}">${ar}</button>`).join("");
  const diff = i.a != null && dl != null ? i.a - dl : null;
  return `<div style="margin-top:12px;border:1px solid var(--line);border-radius:14px;padding:10px">
    <div class="sub">📦 البوكس ${d.kind ? "· " + esc(d.kind) : ""}</div><div class="statuses" style="margin:6px 0 10px">${chips("is", i.s ?? null)}</div>
    <div class="sub">🔌 الكابل اللي بيغذي البوكس · في الرسمة ${dl ?? "—"} م</div><div class="statuses" style="margin:6px 0 8px">${chips("ic", i.c ?? null)}</div>
    <div class="fields"><label>الطول الفعلي (م)<input class="num" id="i-a" inputmode="decimal" placeholder="${dl != null ? dl + " (زي الرسمة)" : "متر"}" value="${i.a ?? ""}"></label>
      <label>الفرق<input class="num" disabled value="${diff ? (diff > 0 ? "+" : "") + diff + " م" : "—"}"></label></div>
    <label style="margin-top:8px">ملاحظة التركيب<textarea id="i-n" dir="auto">${esc(i.n || "")}</textarea></label></div>`;
}
function bindInstall(d) {
  if (!installable(d)) return;
  body.querySelectorAll("[data-is]").forEach((el) => el.onclick = () => { setInstall(d, { s: el.dataset.is || null }); renderBox(d); });
  body.querySelectorAll("[data-ic]").forEach((el) => el.onclick = () => { setInstall(d, { c: el.dataset.ic || null }); renderBox(d); });
  const a = body.querySelector("#i-a");
  a.onchange = () => { const t = a.value.trim().replace(/[٠-٩]/g, (x) => "٠١٢٣٤٥٦٧٨٩".indexOf(x)).replace(/[٫,]/g, "."); if (t && !/^\d+(\.\d+)?$/.test(t)) { toast("اكتب الطول بالأرقام"); return; }
    const v = t ? Number(t) : null; const cur = S.i[d.key] || {}; setInstall(d, { a: v, ...(v != null && !cur.c ? { c: "installed" } : {}) }); renderBox(d); };
  body.querySelector("#i-n").oninput = (ev) => { S.i[d.key] = { s: null, c: null, a: null, ...(S.i[d.key] || {}), n: ev.target.value, t: new Date().toISOString() }; save(); };
}

function renderBox(d) {
  const f = S.f[d.key] || { on: false, n: "" }, b = byH.get(d.bl);
  body.innerHTML = `
    <button class="x" onclick="closeSheet()">×</button>
    <div class="sub">${ROLE[d.k]} · ${esc(d.xb)}</div><h2>${esc(d.key)}</h2>
    <div style="margin-top:10px">
      ${d.fl ? `<div class="row"><span>الدور</span><span>${esc(d.fl)}</span></div>` : ""}
      ${d.ports ? `<div class="row"><span>البورتات</span><span>${d.ports}</span></div>` : ""}
      ${d.cl ? `<div class="row"><span>طول الكابل</span><span>${esc(d.cl)} م</span></div>` : ""}
    </div>
    ${installBlock(d)}
    <div id="phb"></div>
    <button class="btn blue" id="nav-go">🧭 ودّيني للبوكس ده</button>
    ${b ? `<button class="btn ghost" id="to-b">🏢 العمارة ${esc(b.id)}</button>` : ""}
    ${d.k === "X" && PT[d.n] ? `<button class="btn blue" id="to-pt">Pretest ${esc(d.n)}</button>` : ""}
    ${direction(d)}
    <div style="margin-top:12px">
      ${f.on ? `<div class="warn red">⚠ فيه عطل من ${new Date(f.t).toLocaleString()}${f.n ? `<br>${esc(f.n)}` : ""}</div>
        <button class="btn green" id="fix">اتصلح ✓</button>`
      : `<label>العطل<textarea id="f-txt" dir="auto" placeholder="مفيش إشارة، كابل مقطوع…"></textarea></label>
        <button class="btn red" id="rep">⚠ سجّل عطل</button>`}
    </div>`;
  bindInstall(d);
  photoBlock(body.querySelector("#phb"), d.key);
  body.querySelector("#nav-go").onclick = () => startNav(d, d.key);
  if (b) body.querySelector("#to-b").onclick = () => { goTo(b); open({ kind: "building", item: b }); };
  const toPt = body.querySelector("#to-pt"); if (toPt) toPt.onclick = () => pretestX(d.n);
  const rep = body.querySelector("#rep"), fix = body.querySelector("#fix");
  if (rep) rep.onclick = () => { S.f[d.key] = { on: true, n: body.querySelector("#f-txt").value.trim(), t: new Date().toISOString() }; save(); draw(); renderBox(d); };
  if (fix) fix.onclick = () => { S.f[d.key] = { ...f, on: false, fixed: new Date().toISOString() }; save(); draw(); renderBox(d); };
}

// ---------- summary + export ----------
function saveFile(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast("اتحفظ في التنزيلات: " + name);
}
function exportCsv() {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["building id", "X-Box", "design floors", "status", "cores", "actual floors", "note", "updated"]];
  for (const b of B) { const e = S.b[b.id]; if (e) rows.push([b.id, b.xb, b.fl, SA[e.s] || e.s, e.c, e.f, e.n, e.t]); }
  rows.push([], ["box", "X-Box", "fault", "note", "reported", "fixed"]);
  for (const d of DV) { const f = S.f[d.key]; if (f) rows.push([d.key, d.xb, f.on ? "open" : "fixed", f.n, f.t, f.fixed || ""]); }
  const blob = new Blob(["﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const name = D.title.replace(/\.dxf$/i, "") + "_field_" + new Date().toISOString().slice(0, 10) + ".csv";
  const file = new File([blob], name, { type: "text/csv" });
  saveFile(blob, name);
}


// ---------- pretest: 24 fibers per X-Box, 5 or more passes ----------
const PASS_MIN = 5, PT = D.pretest || {};
const PT_X = Object.keys(PT).sort((a, b) => (parseInt(a.slice(1)) || 0) - (parseInt(b.slice(1)) || 0));
const ST = { not: ["لسه", "rgba(100,116,139,.15)", "var(--muted)"], part: ["ناقص", "rgba(245,158,11,.16)", "var(--amber)"], pass: ["ناجح", "rgba(22,163,74,.15)", "var(--green)"], fail: ["فيه ساقط", "rgba(220,38,38,.14)", "var(--red)"] };
const STEN = { not: "Not tested", part: "Incomplete", pass: "Passed", fail: "Has fails" };
function fplan(f) { if (f > 16) return { spare: true, port: 0, hub: 0, links: "" }; const hub = Math.ceil(f / 2); return { spare: false, port: Math.ceil(hub / 2), hub, links: f % 2 ? "L1–L2" : "L3–L4" }; }
function parsePower(t) { t = String(t ?? "").trim().replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[٫,]/g, "."); if (!t) return null; return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; }
const required = (x) => (PT[x] || []).filter((h) => h <= 8).flatMap((h) => [2 * h - 1, 2 * h]);
function ptSum(x) {
  const r = S.p[x] || {}, need = required(x); let tested = 0; const failed = [];
  for (let f = 1; f <= 24; f++) { const p = r[f]; if (p == null) continue; if (need.includes(f)) tested++; if (p < PASS_MIN) failed.push(f); }
  const st = failed.length ? "fail" : tested === 0 ? "not" : tested >= need.length ? "pass" : "part";
  return { tested, need: need.length, failed, st };
}
const tag = (st) => `<span class="tag" style="background:${ST[st][1]};color:${ST[st][2]}">${ST[st][0]}</span>`;
function ptShare(x) {
  const s = ptSum(x), r = S.p[x] || {}, lines = [`Pretest ${x} — ${ST[s.st][0]}`, `${s.tested}/${s.need} فرعة متقاسة`];
  for (let f = 1; f <= 24; f++) if (r[f] != null) { const p = fplan(f); lines.push(`F${f}${p.spare ? " (احتياطي)" : ` H${p.hub} ${p.links}`}: ${r[f]} ${r[f] >= PASS_MIN ? "✅" : "❌"}`); }
  if (s.failed.length) lines.push("ساقط: " + s.failed.map((f) => "F" + f).join("، "));
  return "https://wa.me/?text=" + encodeURIComponent(lines.join("\n"));
}
function pretestX(x) {
  selected = DV.find((d) => d.k === "X" && d.n === x) || null; sheet.classList.add("open"); draw();
  const hubs = PT[x] || [], r = S.p[x] || {};
  const row = (f) => { const p = fplan(f), off = !p.spare && !hubs.includes(p.hub), v = r[f];
    return `<div class="pt-row${off ? " off" : ""}"><b>F${f}</b><span class="what">${p.spare ? "احتياطي" : `<b style="color:var(--ink)">H${p.hub}</b> · ${p.links}${off ? " · مش في الرسمة" : ""}`}</span>
      <input data-f="${f}" inputmode="decimal" placeholder="—" value="${v ?? ""}"><span class="res" id="res-${f}"></span></div>`; };
  const ports = [1, 2, 3, 4].map((pt) => `<div class="pt-port"><header>Port ${pt}<small>H${2 * pt - 1} · H${2 * pt}</small></header>${[0, 1, 2, 3].map((i) => row(4 * pt - 3 + i)).join("")}</div>`).join("");
  body.innerHTML = `<button class="x" onclick="closeSheet()">×</button>
    <div class="sub">Pretest · ${hubs.length ? hubs.map((h) => "H" + h).join(", ") : "no hubs"}</div><h2>${esc(x)} <span id="pt-tag"></span></h2>
    <div id="pt-count" style="font-size:13px;color:var(--muted);margin-top:4px;direction:rtl"></div>
    ${hubs.some((h) => h > 8) ? `<div class="warn">الرسمة فيها هاب رقمه أكبر من 8 — مالوش فرعة.</div>` : ""}
    ${ports}<div class="pt-port"><header>الاحتياطي<small>F17 – F24</small></header>${Array.from({ length: 8 }, (_, i) => row(17 + i)).join("")}</div>
    <a class="btn green" id="pt-wa" target="_blank" rel="noreferrer" style="display:block;text-align:center;text-decoration:none">إرسال على واتساب</a>
    <button class="btn ghost" id="pt-back">← كل الـ X-Boxes</button>`;
  const refresh = () => {
    const s = ptSum(x), rr = S.p[x] || {};
    body.querySelector("#pt-tag").innerHTML = tag(s.st);
    body.querySelector("#pt-count").textContent = `متقاس ${s.tested}/${s.need} · ساقط ${s.failed.length} · الحد \u2066≥ ${PASS_MIN}\u2069`;
    for (let f = 1; f <= 24; f++) { const el = body.querySelector("#res-" + f), p = rr[f]; el.textContent = p == null ? "" : p >= PASS_MIN ? "Pass" : "Fail"; el.style.color = p == null ? "" : p >= PASS_MIN ? "#047857" : "#dc2626"; }
    body.querySelector("#pt-wa").href = ptShare(x);
  };
  body.querySelectorAll("input[data-f]").forEach((el) => {
    el.oninput = () => el.classList.toggle("bad", Number.isNaN(parsePower(el.value)));
    el.onchange = () => { const v = parsePower(el.value); if (Number.isNaN(v)) { toast("اكتب رقم بس"); return; }
      S.p[x] = S.p[x] || {}; if (v == null) delete S.p[x][el.dataset.f]; else { S.p[x][el.dataset.f] = v; el.value = v; } S.pt = new Date().toISOString(); S.pd = S.pd || {}; S.pd[x + "#" + el.dataset.f] = 1; save(); refresh(); };
    el.onkeydown = (ev) => { if (ev.key === "Enter") el.blur(); };
  });
  body.querySelector("#pt-back").onclick = () => { closeSheet(); setTab("pretest"); };
  refresh();
}

// ---------- tiny .xlsx writer (no internet, no library) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const u16 = (v) => [v & 255, (v >>> 8) & 255], u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), c = crc32(d);
    const head = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0)];
    parts.push(new Uint8Array(head), n, d);
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), n);
    off += head.length + n.length + d.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  return new Blob([...parts, ...central, new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(off), ...u16(0)])],
    { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
// styles: 1 header, 2 green, 3 red, 4 amber, 5 grey, 6 muted text, 7 bold
function xlsx(sheets) {
  // sheet: { name, rows, widths, hidden?, rtl?, grid? (default true), freeze? (rows on top, default 1), filter? (true | "B9:K40" | false),
  //          merges?: ["B2:K2"], heights?: {row: pt}, bars?: ["F10:F30"], footer? }
  // A cell is a value or [value, style]; a style is a number (the fixed ones below) or an object:
  //   { f: {b, i, sz, c}, bg: "hex", bd: {t, b, l, r: "thin:E2E8F0"}, h: "left|center|right", v: "center|bottom", wrap, ind, nf: "int|pct" }
  const x = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const col = (i) => { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const FONTS = [{}, { b: 1, c: "FFFFFF" }, { c: "94A3B8" }, { b: 1 }, { b: 1, sz: 15, c: "1E3A8A" }, { i: 1, c: "64748B", sz: 10 }, { i: 1, c: "94A3B8" }];
  const FILLS = ["D1FAE5", "FEE2E2", "FEF3C7", "F1F5F9", "1E3A8A", "E0ECFB", "334155", "DBEAFE"];   // fill ids 2..9
  const thin = `${["left", "right", "top", "bottom"].map((e) => `<${e} style="thin"><color rgb="FFCBD5E1"/></${e}>`).join("")}`;
  const BORDERS = ["<left/><right/><top/><bottom/>", thin];
  // fixed styles (used by the pretest export and the sync sheet): font, fill, border, horizontal
  const XF = [[0, 0, 0, ""], [1, 6, 1, "center"], [0, 2, 1, "center"], [0, 3, 1, "center"], [0, 4, 1, "center"], [0, 5, 1, "center"],
    [2, 0, 1, "center"], [3, 0, 1, "center"]].map(([f, fi, b, h]) => ({ f, fi, b, h, v: "center", wrap: !!h }));
  const dyn = new Map();
  const sid = (st) => {
    if (typeof st !== "object" || st === null) return st || 0;
    const k = JSON.stringify(st); if (dyn.has(k)) return dyn.get(k);
    const f = FONTS.length; FONTS.push(st.f || {});
    let fi = 0; if (st.bg) { fi = FILLS.length + 2; FILLS.push(st.bg); }
    let b = 0;
    if (st.bd) {
      const side = (e) => { const v = st.bd[e[0]]; if (!v) return `<${e}/>`; const [style, c] = v.split(":"); return `<${e} style="${style}"><color rgb="FF${c}"/></${e}>`; };
      const xml = ["left", "right", "top", "bottom"].map(side).join("");
      b = BORDERS.indexOf(xml); if (b < 0) { b = BORDERS.length; BORDERS.push(xml); }
    }
    const id = XF.length; XF.push({ f, fi, b, h: st.h || "", v: st.v || "center", wrap: !!st.wrap, ind: st.ind || 0, nf: st.nf === "int" ? 3 : st.nf === "pct" ? 9 : 0 });
    dyn.set(k, id); return id;
  };
  const sheetXml = (sh) => {
    const fz = sh.freeze ?? 1;
    const pane = fz ? `<pane ySplit="${fz}" topLeftCell="A${fz + 1}" activePane="bottomLeft" state="frozen"/>` : "";
    const rows = sh.rows.map((row, r) => `<row r="${r + 1}"${sh.heights && sh.heights[r + 1] ? ` ht="${sh.heights[r + 1]}" customHeight="1"` : ""}>${(row || []).map((cell, c) => {
      if (cell == null) return ""; const [v, st1] = Array.isArray(cell) ? cell : [cell, 0]; const st0 = sid(st1); const ref = col(c) + (r + 1), st = st0 ? ` s="${st0}"` : "";
      if (v === "" || v == null) return st0 ? `<c r="${ref}"${st}/>` : "";
      if (typeof v === "string" && v.startsWith("=")) return `<c r="${ref}"${st}><f>${x(v.slice(1))}</f></c>`;
      return typeof v === "number" ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    }).join("")}</row>`).join("");
    const filter = sh.filter === false ? "" : `<autoFilter ref="${typeof sh.filter === "string" ? sh.filter : `A${fz || 1}:${col(sh.widths.length - 1)}${Math.max(sh.rows.length, (fz || 1) + 1)}`}"/>`;
    const merges = sh.merges && sh.merges.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "";
    const bars = (sh.bars || []).map((ref, k) => `<conditionalFormatting sqref="${ref}"><cfRule type="dataBar" priority="${k + 1}"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="FF60A5FA"/></dataBar></cfRule></conditionalFormatting>`).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"${sh.rtl ? ' rightToLeft="1"' : ""}${sh.grid === false || sh.rtl ? ' showGridLines="0"' : ""}>${pane}</sheetView></sheetViews><cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData>${filter}${merges}${bars}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>${sh.footer ? `<headerFooter><oddFooter>&amp;C&amp;9&amp;P / &amp;N</oddFooter></headerFooter>` : ""}</worksheet>`;
  };
  const sheetFiles = sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]);   // first: collects the style objects
  const fill = (c) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
  const font = (o) => `<font>${o.b ? "<b/>" : ""}${o.i ? "<i/>" : ""}<sz val="${o.sz || 11}"/>${o.c ? `<color rgb="FF${o.c}"/>` : ""}<name val="Calibri"/></font>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="${FONTS.length}">${FONTS.map(font).join("")}</fonts>
<fills count="${FILLS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILLS.map(fill).join("")}</fills>
<borders count="${BORDERS.length}">${BORDERS.map((b) => `<border>${b}<diagonal/></border>`).join("")}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${XF.length}">${XF.map((s) => `<xf numFmtId="${s.nf || 0}" fontId="${s.f}" fillId="${s.fi}" borderId="${s.b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1"${s.nf ? ' applyNumberFormat="1"' : ""} applyAlignment="1"><alignment${s.h ? ` horizontal="${s.h}"` : ""} vertical="${s.v}"${s.wrap ? ' wrapText="1"' : ""}${s.ind ? ` indent="${s.ind}"` : ""}/></xf>`).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const files = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(String(s.name).replace(/[\[\]:*?\/\\]/g, "-").slice(0, 31) || "Sheet" + (i + 1))}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ""} r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", styles],
    ...sheetFiles,
  ];
  return zip(files);
}

// Rows the website reads back when this Excel is uploaded (Installation -> Upload field Excel).
// Hidden sheet "_sync": one row per thing recorded on site, with the time it was recorded.
function syncSheet(xs) {
  const inX = new Set(xs), rows = [["kind", "key", "a", "b", "c", "d", "updated"],
    ["meta", D.key, D.title, new Date().toISOString(), 1, xs.join(","), ""]];
  for (const b of B) { const e = S.b[b.id]; if (e && inX.has(b.xb)) rows.push(["b", b.id, e.s || "", e.c ?? "", e.f ?? "", e.n || "", e.t || ""]); }
  for (const d of DV) { const e = S.i[d.key]; if (e && inX.has(d.xb) && (e.s || e.c || e.a != null || e.n)) rows.push(["i", d.key, e.s || "", e.c || "", e.a ?? "", e.n || "", e.t || ""]); }
  for (const x of xs) for (const [f, v] of Object.entries(S.p[x] || {})) if (v != null && v !== "") rows.push(["p", x, +f, +v, "", "", ""]);
  return { name: "_sync", hidden: true, rows, widths: [6, 22, 14, 12, 10, 30, 24] };
}

// ---------- the site sheets: same design as the website's (left to right, cards, one clean table) ----------
const ALLX = () => [...new Set(DV.filter(installable).map((d) => d.xb).concat(B.map((b) => b.xb)))].filter((x) => /^X\d+$/.test(x))
  .sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)));
const XC = { INK: "0F172A", INK2: "334155", MUTED: "64748B", FAINT: "94A3B8", HEAD: "1E293B", ACCENT: "2563EB", LINE: "E2E8F0", ZEBRA: "F8FAFC", GROUP: "EEF4FF", CARD: "F8FAFC" };
const TN = { green: ["DCFCE7", "166534", "16A34A"], amber: ["FEF3C7", "92400E", "F59E0B"], red: ["FEE2E2", "991B1B", "DC2626"],
  grey: ["F1F5F9", "475569", "94A3B8"], blue: ["DBEAFE", "1E40AF", "2563EB"], violet: ["EDE9FE", "5B21B6", "7C3AED"] };
const CORE_EN = { done: ["Done", "green"], duct: ["Done (ducts)", "blue"], in_progress: ["In progress", "amber"], blocked: ["Problem", "red"],
  no_cores: ["No cores", "violet"], not_started: ["Not started", "grey"] };
const INST_EN = { installed: ["Installed", "green"], problem: ["Problem", "red"] }, instEn = (v) => INST_EN[v] || ["Pending", "grey"];
const ftone = (a, b) => (!b ? "grey" : a >= b ? "green" : a ? "amber" : "grey");
const frac = (a, b) => (b ? Math.round((a / b) * 10000) / 10000 : 0);
const fmtN = (n) => Math.round(n || 0).toLocaleString("en-US");
const colL = (i) => { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

class XPage {
  // column A is a margin; content starts at column B (index 1)
  constructor(name, widths) { this.name = name; this.cw = widths; this.n = widths.length; this.rows = []; this.merges = []; this.heights = {}; this.bars = []; this.freeze = 0; this.filter = false; this.r = 1; }
  put(r, c, v, st) { while (this.rows.length < r) this.rows.push([]); const row = this.rows[r - 1]; while (row.length < c + 1) row.push(null); row[c] = [v ?? "", st]; }
  title(t, sub) {
    this.heights[1] = 12; this.put(2, 1, t, { f: { b: 1, sz: 22, c: XC.INK }, v: "center" }); this.heights[2] = 36;
    this.put(3, 1, sub, { f: { sz: 10, c: XC.MUTED } }); this.heights[3] = 18;
    for (let i = 0; i < this.n; i++) this.put(4, 1 + i, "", { bd: { b: "medium:" + XC.ACCENT } });
    this.heights[4] = 6; this.r = 6;
  }
  cards(cards) {
    const cum = []; let acc = 0; for (const w of this.cw) { acc += w; cum.push(acc); }
    const spans = []; let start = 0;
    cards.forEach((_, k) => {
      let end = this.n - 1;
      if (k < cards.length - 1) { const goal = (acc * (k + 1)) / cards.length; let best = start; for (let i = start; i <= this.n - (cards.length - k); i++) if (Math.abs(cum[i] - goal) < Math.abs(cum[best] - goal)) best = i; end = best; }
      spans.push([start, end]); start = end + 1;
    });
    const r = this.r;
    spans.forEach(([a, b], k) => {
      const [label, value, cap, tone] = cards[k], accent = tone ? TN[tone][2] : XC.ACCENT;
      for (let rr = r; rr < r + 3; rr++) {
        for (let i = a; i <= b; i++) {
          const st = { bg: XC.CARD, bd: { t: rr === r ? "thick:" + accent : "", l: i === a ? "thick:FFFFFF" : "", r: i === b ? "thick:FFFFFF" : "" }, h: "left", ind: 1,
            f: rr === r ? { b: 1, sz: 9, c: XC.MUTED } : rr === r + 1 ? { b: 1, sz: 20, c: XC.INK } : { sz: 10, c: tone ? TN[tone][1] : XC.MUTED } };
          this.put(rr, 1 + i, i === a ? [label, value, cap][rr - r] : "", st);
        }
        if (b > a) this.merges.push(`${colL(1 + a)}${rr}:${colL(1 + b)}${rr}`);
      }
    });
    this.heights[r] = 22; this.heights[r + 1] = 34; this.heights[r + 2] = 22; this.r = r + 4;
  }
  section(t, sub = "") {
    this.put(this.r, 1, t, { f: { b: 1, sz: 13, c: XC.INK }, v: "bottom" });
    if (sub && this.n > 4) { this.put(this.r, 4, sub, { f: { sz: 10, c: XC.MUTED }, h: "right", v: "bottom" }); this.merges.push(`${colL(4)}${this.r}:${colL(this.n)}${this.r}`); }
    this.heights[this.r] = 26; this.r++;
  }
  note(t) { this.put(this.r, 1, t, { f: { i: 1, sz: 9, c: XC.MUTED } }); this.r++; }
  table(headers, rows, kinds, opt = {}) {
    const hr = this.r, left = (k) => k === "text" || k === "wrap", right = (k) => k === "num" || k === "m";
    headers.forEach((h, i) => this.put(hr, 1 + i, h, { f: { b: 1, sz: 10, c: "FFFFFF" }, bg: XC.HEAD, h: left(kinds[i]) ? "left" : "center", wrap: 1, ind: left(kinds[i]) ? 1 : 0 }));
    this.heights[hr] = 32;
    let r = hr, stripe = 0;
    for (const row of rows) {
      r++;
      if (row && row.group != null) {
        stripe = 0;
        headers.forEach((_, i) => this.put(r, 1 + i, i ? "" : row.group, { bg: XC.GROUP, bd: { b: "thin:C7D2FE" }, f: { b: 1, sz: 11, c: "1E3A8A" }, h: "left", ind: 1 }));
        this.merges.push(`B${r}:${colL(headers.length)}${r}`); this.heights[r] = 24; continue;
      }
      stripe++;
      row.forEach((cell, i) => {
        const sp = cell && typeof cell === "object" && !Array.isArray(cell) ? cell : { v: cell }, k = kinds[i];
        const st = { bd: { b: "thin:" + XC.LINE }, h: left(k) ? "left" : right(k) ? "right" : "center", wrap: k === "wrap" ? 1 : 0, ind: left(k) || right(k) ? 1 : 0,
          nf: k === "pct" ? "pct" : right(k) ? "int" : undefined };
        if (sp.tone) { st.bg = TN[sp.tone][0]; st.f = { b: 1, sz: 10, c: TN[sp.tone][1] }; }
        else { if (stripe % 2 === 0) st.bg = XC.ZEBRA; st.f = { b: sp.bold ? 1 : 0, i: sp.muted ? 1 : 0, sz: 10.5, c: sp.muted ? XC.FAINT : k === "wrap" ? XC.INK2 : XC.INK }; }
        this.put(r, 1 + i, sp.v === 0 && sp.blank0 ? "" : sp.v, st);
      });
      this.heights[r] = 21;
    }
    const last = Math.max(r, hr + 1);
    (opt.bars || []).forEach((i) => this.bars.push(`${colL(1 + i)}${hr + 1}:${colL(1 + i)}${last}`));
    if (opt.freeze !== false) { this.freeze = hr; this.filter = `B${hr}:${colL(headers.length)}${last}`; }
    this.r = r + 2; this.lastKinds = kinds; return [hr, r];
  }
  total(values, kinds) {
    const r = this.r - 1;
    values.forEach((v, i) => { const k = kinds[i]; this.put(r, 1 + i, v, { f: { b: 1, sz: 10.5, c: XC.INK }, bg: "E2E8F0", bd: { t: "thin:94A3B8" },
      h: k === "num" || k === "m" ? "right" : k === "text" || k === "wrap" ? "left" : "center", ind: ["num", "m", "text"].includes(k) ? 1 : 0, nf: k === "pct" ? "pct" : k === "num" || k === "m" ? "int" : undefined }); });
    this.heights[r] = 22; this.r = r + 2;
  }
  sheet() { return { name: this.name, rows: this.rows, widths: [2.5, ...this.cw], freeze: this.freeze, filter: this.filter || false, merges: this.merges, heights: this.heights, bars: this.bars, grid: false, footer: true }; }
}

function teType(kind, ports) {
  const k = String(kind || "").toLowerCase(), n = String(ports || 8).trim() || "8", m = /(\d):(\d)/.exec(k);
  if (k.startsWith("hub")) return "HW-Hubbox";
  if (k.startsWith("closure")) { let [a, b] = m ? [m[1], m[2]] : ["5", "5"]; if (a === "7" && b === "3") [a, b] = ["3", "7"]; return `Full FastConnect closure（${a}0：${b}0）`; }
  if (k.startsWith("end")) return `HW-QuickODN-FAT(${n}C Endbox)`;
  const sp = /(\d+:\d+)/.exec(k); return `HW-QuickODN-FAT(${n}C Subbox${sp ? " " + sp[1] : ""})`;
}
const netKey = (name) => { const m = /^H(\d+)(?:L(\d+)(?:(C)|B(\d+))?)?$/i.exec(name || ""); return m ? [+m[1], +(m[2] || 0), m[2] && !m[3] ? 1 : 0, +(m[4] || 0)] : [1e9, 0, 0, 0]; };
const byNet = (a, b) => { const p = netKey(a.n), q = netKey(b.n); for (let i = 0; i < 4; i++) if (p[i] !== q[i]) return p[i] - q[i]; return a.n.localeCompare(b.n); };
const ownBoxes = (b) => (boxesOf.get(b.h) || []).filter((d) => d.k === "F").sort(byNet);
const actualOf = (d) => { const i = S.i[d.key] || {}; return i.a != null ? +i.a : i.c === "installed" ? design(d) : null; };
const PT_EN = { pass: "Passed", fail: "Has fails", part: "Incomplete", not: "Not tested" };

function xData(x) {
  const bl = B.filter((b) => b.xb === x), bx = DV.filter((d) => installable(d) && d.xb === x).sort(byNet);
  const st = (b) => statusOf(b.id), done = bl.filter((b) => ["done", "duct"].includes(st(b)));
  const noC = bl.filter((b) => st(b) === "no_cores").length, inst = (d) => S.i[d.key] || {};
  const cab = bx.filter((d) => inst(d).c === "installed");
  const designM = bx.reduce((n, d) => n + (design(d) || 0), 0), designDone = cab.reduce((n, d) => n + (design(d) || 0), 0);
  const ps = PT[x] ? ptSum(x) : null;
  return {
    bl, bx, buildings: bl.length, coresDone: done.length, needCores: bl.length - noC, noCores: noC, cores: done.reduce((n, b) => n + ((S.b[b.id] || {}).c || 0), 0),
    count: (s) => bl.filter((b) => st(b) === s).length, boxes: bx.length, boxIn: bx.filter((d) => inst(d).s === "installed").length, cableIn: cab.length,
    designM, designDone, actual: cab.reduce((n, d) => n + (actualOf(d) || 0), 0), left: designM - designDone,
    boxProblems: bx.filter((d) => [inst(d).s, inst(d).c].includes("problem")).length, blocked: bl.filter((b) => st(b) === "blocked").length,
    pretest: ps ? PT_EN[ps.st] : "—", ptTone: ps ? { pass: "green", fail: "red", part: "amber" }[ps.st] || "grey" : "grey",
  };
}
const subOf = (x) => `${D.title.replace(/\.dxf$/i, "")}   ·   ${x}   ·   ${new Date().toISOString().slice(0, 10)}   ·   from the phone`;

function coresSheet(x, detailed) {
  const t = xData(x), pg = new XPage(x, detailed ? [15, 20, 8, 8, 7, 20, 14, 9, 26] : [16, 22, 9, 15, 10, 30]);
  pg.title(`${x}  —  Cores`, subOf(x));
  pg.cards([["BUILDINGS", t.buildings, `${t.noCores} with no cores`], ["CORES DONE", `${t.coresDone} / ${t.needCores}`, `${pct(t.coresDone, t.needCores)}% done`, ftone(t.coresDone, t.needCores)],
    ["CORES OPENED", t.cores, `${t.count("in_progress")} in progress`, "blue"], ["PROBLEMS", t.blocked, "buildings", t.blocked ? "red" : "green"]]);
  if (detailed) {
    pg.section("Status breakdown");
    pg.table(["Status", "Buildings", "Share", "Cores"], ["done", "duct", "in_progress", "not_started", "no_cores", "blocked"].map((k) => [{ v: CORE_EN[k][0], tone: CORE_EN[k][1] }, t.count(k),
      frac(t.count(k), t.buildings), t.bl.filter((b) => statusOf(b.id) === k).reduce((n, b) => n + ((S.b[b.id] || {}).c || 0), 0) || ""]), ["pill", "num", "pct", "num"], { freeze: false, bars: [2] });
  }
  pg.section("Buildings", `${t.buildings} buildings`);
  const rows = t.bl.map((b) => {
    const e = S.b[b.id] || {}, s = statusOf(b.id), [tx, tn] = CORE_EN[s] || [s, "grey"], cores = ["done", "duct"].includes(s) ? e.c ?? "" : "";
    return detailed ? [{ v: b.id, bold: 1 }, b.name || "", b.fl || "", e.f ?? "", b.users || "", ownBoxes(b).map((d) => d.n).join(", "), { v: tx, tone: tn }, cores, e.n || ""]
      : [{ v: b.id, bold: 1 }, b.name || "", b.fl || "", { v: tx, tone: tn }, cores, e.n || ""];
  });
  if (detailed) pg.table(["Building ID", "Name / address", "Floors", "Actual floors", "PON", "Boxes", "Status", "Cores", "Notes"], rows, ["text", "text", "center", "center", "num", "wrap", "pill", "num", "wrap"]);
  else pg.table(["Building ID", "Name / address", "Floors", "Status", "Cores", "Notes"], rows, ["text", "text", "center", "pill", "num", "wrap"]);
  return pg.sheet();
}

function cablesSheet(x, detailed) {
  const t = xData(x), pg = new XPage(x, detailed ? [7, 11, 14, 8, 34, 11, 11, 10, 10, 10, 26] : [7, 11, 14, 8, 34, 11, 11, 13, 30]);
  pg.title(`${x}  —  Boxes & cables`, subOf(x));
  pg.cards([["BOXES INSTALLED", `${t.boxIn} / ${t.boxes}`, `${pct(t.boxIn, t.boxes)}%`, ftone(t.boxIn, t.boxes)], ["CABLES INSTALLED", `${t.cableIn} / ${t.boxes}`, `${pct(t.cableIn, t.boxes)}%`, ftone(t.cableIn, t.boxes)],
    ["CABLE — ACTUAL", `${fmtN(t.actual)} m`, `design ${fmtN(t.designDone)} m · ${fmtN(t.left)} m still to lay`, "blue"],
    ["PROBLEMS", t.boxProblems, "boxes / cables", t.boxProblems ? "red" : "green"]]);
  pg.section("Boxes in network order", "hub by hub, the cable feeding each box");
  const rows = []; let hub = null, ds = 0, as = 0, df = 0;
  for (const d of t.bx) {
    const h = (/^H\d+/i.exec(d.n) || [d.n])[0]; if (h !== hub) { hub = h; rows.push({ group: h }); }
    const i = S.i[d.key] || {}, dl = design(d), act = actualOf(d), diff = act != null && dl != null ? act - dl : null, assumed = i.c === "installed" && i.a == null;
    const notes = [i.s === "problem" ? "box problem" : "", i.c === "problem" ? "cable problem" : "", i.n || ""].filter(Boolean).join(" · ");
    const state = i.s === "installed" && i.c === "installed" ? ["Installed", "green"] : i.s === "problem" || i.c === "problem" ? ["Problem", "red"]
      : i.s === "installed" ? ["Box only", "amber"] : i.c === "installed" ? ["Cable only", "amber"] : ["Pending", "grey"];
    const bld = (byH.get(d.bl) || {}).id || "", type = teType(d.kind || ROLE[d.k], d.ports);
    ds += dl || 0; as += act || 0; df += diff || 0;
    if (detailed) { const [bt, btn] = instEn(i.s), [ct, ctn] = instEn(i.c);
      rows.push([h, { v: d.n, bold: 1 }, bld, d.fl || "", type, { v: bt, tone: btn }, { v: ct, tone: ctn }, dl ?? "", { v: act ?? "", muted: assumed }, { v: diff || "", tone: diff ? "amber" : null }, notes]); }
    else rows.push([h, { v: d.n, bold: 1 }, bld, d.fl || "", type, dl ?? "", { v: act ?? "", muted: assumed, tone: diff ? "amber" : null }, { v: state[0], tone: state[1] }, notes]);
  }
  const kinds = detailed ? ["center", "text", "text", "center", "text", "pill", "pill", "m", "m", "m", "wrap"] : ["center", "text", "text", "center", "text", "m", "m", "pill", "wrap"];
  pg.table(detailed ? ["Hub", "FAT name", "Building ID", "Floor", "FAT type", "Box", "Cable", "Design cable (m)", "Actual cable (m)", "Difference (m)", "Notes"]
    : ["Hub", "FAT name", "Building ID", "Floor", "FAT type", "Design cable (m)", "Actual cable (m)", "Status", "Notes"], rows, kinds);
  pg.total(detailed ? ["", "", "", "", "Total", "", "", ds, as, df || "", ""] : ["", "", "", "", "Total", ds, as, "", ""], kinds);
  pg.note("Actual cable = the length typed on site; a cable ticked installed with no length counts at its design length (grey).");
  return pg.sheet();
}

function combinedSheet(x, detailed) {
  const t = xData(x), pg = new XPage(x, detailed ? [14, 8, 32, 11, 11, 10, 10, 9, 30] : [16, 20, 8, 15, 8, 11, 11, 12, 32]);
  pg.title(`${x}  —  Cores & cables`, subOf(x));
  const probs = t.boxProblems + t.blocked;
  pg.cards([["CORES DONE", `${t.coresDone} / ${t.needCores}`, `${t.cores} cores opened`, ftone(t.coresDone, t.needCores)], ["BOXES", `${t.boxIn} / ${t.boxes}`, `${pct(t.boxIn, t.boxes)}% installed`, ftone(t.boxIn, t.boxes)],
    ["CABLES", `${t.cableIn} / ${t.boxes}`, `${fmtN(t.actual)} m actual`, ftone(t.cableIn, t.boxes)], ["CABLE LEFT", `${fmtN(t.left)} m`, `of ${fmtN(t.designM)} m in the design`],
    ["PROBLEMS", probs, `pretest: ${t.pretest}`, probs ? "red" : "green"]]);
  if (!detailed) {
    pg.section("Buildings", "cores, boxes and cables per building");
    const rows = t.bl.map((b) => {
      const e = S.b[b.id] || {}, s = statusOf(b.id), [tx, tn] = CORE_EN[s] || [s, "grey"], own = ownBoxes(b), inst = (d) => S.i[d.key] || {};
      const bin = own.filter((d) => inst(d).s === "installed").length, cab = own.filter((d) => inst(d).c === "installed");
      const bad = own.filter((d) => [inst(d).s, inst(d).c].includes("problem"));
      const notes = [e.n || "", ...bad.map((d) => `${d.n}: problem${inst(d).n ? " (" + inst(d).n + ")" : ""}`)].filter(Boolean).join(" · ");
      return [{ v: b.id, bold: 1 }, b.name || "", b.fl || "", { v: tx, tone: tn }, ["done", "duct"].includes(s) ? e.c ?? "" : "",
        { v: own.length ? `${bin} / ${own.length}` : "—", tone: own.length ? ftone(bin, own.length) : null }, { v: own.length ? `${cab.length} / ${own.length}` : "—", tone: own.length ? ftone(cab.length, own.length) : null },
        cab.reduce((n, d) => n + (actualOf(d) || 0), 0) || "", { v: notes, tone: bad.length || s === "blocked" ? "red" : null }];
    });
    pg.table(["Building ID", "Name / address", "Floors", "Cores status", "Cores", "Boxes", "Cables", "Actual cable (m)", "Notes"], rows, ["text", "text", "center", "pill", "num", "center", "center", "m", "wrap"]);
    return pg.sheet();
  }
  pg.section("Buildings and their boxes", "a band per building, its boxes under it");
  const rows = [], placed = new Set(), boxRow = (d) => {
    const i = S.i[d.key] || {}, dl = design(d), act = actualOf(d), diff = act != null && dl != null ? act - dl : null, [bt, btn] = instEn(i.s), [ct, ctn] = instEn(i.c);
    return [{ v: d.n, bold: 1 }, d.fl || "", teType(d.kind || ROLE[d.k], d.ports), { v: bt, tone: btn }, { v: ct, tone: ctn }, dl ?? "", { v: act ?? "", muted: i.c === "installed" && i.a == null }, { v: diff || "", tone: diff ? "amber" : null }, i.n || ""];
  };
  for (const b of t.bl) {
    const e = S.b[b.id] || {}, s = statusOf(b.id), own = ownBoxes(b); own.forEach((d) => placed.add(d.key));
    const cab = own.filter((d) => (S.i[d.key] || {}).c === "installed").length, bin = own.filter((d) => (S.i[d.key] || {}).s === "installed").length;
    rows.push({ group: `${b.id}   ·   ${b.fl || "?"} floors   ·   cores: ${(CORE_EN[s] || [s])[0]}${["done", "duct"].includes(s) && e.c != null ? " (" + e.c + ")" : ""}   ·   boxes ${bin}/${own.length}   ·   cables ${cab}/${own.length}${e.n ? "   ·   " + e.n : ""}` });
    own.forEach((d) => rows.push(boxRow(d)));
  }
  const rest = t.bx.filter((d) => !placed.has(d.key));
  if (rest.length) { rows.push({ group: "Hubs, closures and boxes outside buildings" }); rest.forEach((d) => rows.push(boxRow(d))); }
  pg.table(["Box", "Floor", "Type", "Box", "Cable", "Design (m)", "Actual (m)", "Diff (m)", "Notes"], rows, ["text", "center", "text", "pill", "pill", "m", "m", "m", "wrap"]);
  const probs2 = [];
  for (const b of t.bl) if (statusOf(b.id) === "blocked") probs2.push(["Building", b.id, (S.b[b.id] || {}).n || "—"]);
  for (const d of t.bx) { const i = S.i[d.key] || {}; if (i.s === "problem") probs2.push(["Box", d.n, i.n || "—"]); if (i.c === "problem") probs2.push(["Cable", d.n, i.n || "—"]); }
  pg.section("Open problems", `${probs2.length} open`);
  if (probs2.length) pg.table(["Type", "Item", "Details"], probs2.map(([a, b, c]) => [{ v: a, tone: "red" }, { v: b, bold: 1 }, c]), ["pill", "text", "wrap"], { freeze: false });
  else { pg.note("No open problems."); pg.r++; }
  if (PT[x] && Object.keys(S.p[x] || {}).length) {
    pg.section("Pretest", `pass = ${PASS_MIN} or more`);
    const need = required(x), r = S.p[x] || {}, prow = [];
    for (let f = 1; f <= 24; f++) { const v = r[f], p = fplan(f); if (v == null && !need.includes(f)) continue;
      const res = v == null ? ["Not tested", "grey"] : v >= PASS_MIN ? ["Pass", "green"] : ["Fail", "red"];
      prow.push([`F${f}`, p.port ? `P${p.port}` : "Spare", p.hub ? `H${p.hub}` : "", p.links.replace("–", "-"), v ?? "", { v: res[0], tone: res[1] }]); }
    pg.table(["Fiber", "Port", "Hub", "Links", "Reading", "Result"], prow, ["center", "center", "center", "center", "num", "pill"], { freeze: false });
  }
  return pg.sheet();
}

function materialsSheet(x, detailed) {
  const t = xData(x), mat = new Map(), add = (k, grp, done, bad, order) => { const m = mat.get(k) || { grp, need: 0, done: 0, bad: 0, order }; m.need++; m.done += done; m.bad += bad; mat.set(k, m); };
  const BO = { H: 0, C: 1, F: 2 };
  for (const d of t.bx) {
    const i = S.i[d.key] || {}, kind = d.kind || ROLE[d.k];
    add(d.k === "H" ? "Hub box (4 port)" : d.k === "C" ? `Closure ${kind.replace(/^closure\s*/i, "")}` : `FAT ${d.ports || 8} port · ${kind}`, "Box", i.s === "installed", i.s === "problem", [0, BO[d.k] ?? 3, kind]);
    const dl = design(d); if (dl) add(`${d.k === "H" ? "QLC 4-core" : "Single-core"} FastConnect cable  ·  ${dl} m`, "Cable", i.c === "installed", i.c === "problem", [1, d.k === "H" ? 0 : 1, dl]);
  }
  const keys = [...mat.keys()].sort((a, b) => { const p = mat.get(a).order, q = mat.get(b).order; for (let k = 0; k < 3; k++) if (p[k] !== q[k]) return p[k] < q[k] ? -1 : 1; return 0; });
  const sum = (g, f) => keys.filter((k) => !g || mat.get(k).grp === g).reduce((n, k) => n + mat.get(k)[f], 0);
  const need = sum(null, "need"), done = sum(null, "done"), nb = sum("Box", "need"), db = sum("Box", "done"), nc = sum("Cable", "need"), dc = sum("Cable", "done");
  const pg = new XPage(x, detailed ? [9, 40, 10, 10, 9, 10, 11, 18, 12, 14] : [42, 11, 11, 11, 12, 20]);
  pg.title(`${x}  —  Materials`, subOf(x));
  pg.cards([["PROGRESS", `${pct(done, need)}%`, `${done} of ${need} pieces`, ftone(done, need)], ["BOXES", `${db} / ${nb}`, nb - db ? `${nb - db} missing` : "complete", ftone(db, nb)],
    ["CABLES", `${dc} / ${nc}`, `${nc - dc ? nc - dc + " missing · " : ""}${fmtN(t.actual)} of ${fmtN(t.designM)} m`, ftone(dc, nc)]]);
  const state = (m, grp) => { const left = Math.max(m.need - m.done, 0), w = grp === "Cable" ? "cable" : "box"; return !left ? ["Complete", "green"] : m.done ? [`${left} ${w}${left > 1 ? (w === "box" ? "es" : "s") : ""} missing`, "amber"] : ["Not started", "grey"]; };
  pg.section("Items", detailed ? "type in “Received” what came from the store; “With contractor” works itself out" : "needed from the drawing · installed on site · missing");
  if (!detailed) {
    const kinds = ["text", "num", "num", "num", "pct", "pill"];
    pg.table(["Item", "Needed", "Installed", "Missing", "Progress", "Status"], keys.map((k) => { const m = mat.get(k), [s, tn] = state(m, m.grp); return [{ v: k, bold: 1 }, m.need, m.done, Math.max(m.need - m.done, 0) || "", frac(m.done, m.need), { v: s, tone: tn }]; }), kinds, { bars: [4] });
    pg.total(["Total", need, done, need - done, frac(done, need), ""], kinds);
  } else {
    const kinds = ["pill", "text", "num", "num", "num", "num", "pct", "pill", "num", "num"];
    const [hr, last] = pg.table(["Group", "Item", "Needed", "Installed", "Problems", "Missing", "Progress", "Status", "Received", "With contractor"],
      keys.map((k) => { const m = mat.get(k), [s, tn] = state(m, m.grp); return [{ v: m.grp, tone: m.grp === "Cable" ? "blue" : "grey" }, { v: k, bold: 1 }, m.need, m.done, m.bad || "", Math.max(m.need - m.done, 0), frac(m.done, m.need), { v: s, tone: tn }, "", ""]; }), kinds, { bars: [6] });
    for (let r = hr + 1; r <= last; r++) { pg.put(r, 9, "", { bg: "FFFBEB", bd: { b: "thin:" + XC.LINE }, nf: "int" }); pg.put(r, 10, `=IF(${colL(9)}${r}="","",${colL(9)}${r}-${colL(4)}${r})`, { bd: { b: "thin:" + XC.LINE }, h: "right", ind: 1, nf: "int" }); }
    pg.total(["", "Total", need, done, sum(null, "bad") || "", need - done, frac(done, need), "", "", ""], kinds);
    pg.section("Cable metres");
    pg.table(["", "Metres"], [["Design, all cables", Math.round(t.designM)], ["Design, cables installed", Math.round(t.designDone)], ["Actual, cables installed", Math.round(t.actual)],
      ["Difference", Math.round(t.actual - t.designDone)], ["Still to lay (design)", Math.round(t.left)]], ["text", "m"], { freeze: false });
  }
  return pg.sheet();
}

function overviewSheet(kind, xs) {
  const all = xs.map((x) => [x, xData(x)]), S2 = (k) => all.reduce((n, [, t]) => n + t[k], 0);
  const name = { cores: "Cores", cables: "Boxes & cables", combined: "Cores & cables", materials: "Materials" }[kind];
  const pg = new XPage("Overview", [10, 12, 12, 11, 12, 12, 11, 12, 12, 11, 14]);
  pg.title(`All X-Boxes  —  ${name}`, `${D.title.replace(/\.dxf$/i, "")}   ·   ${xs.length} X-Boxes   ·   ${new Date().toISOString().slice(0, 10)}   ·   from the phone`);
  const probs = S2("boxProblems") + S2("blocked");
  pg.cards([["CORES DONE", `${fmtN(S2("coresDone"))} / ${fmtN(S2("needCores"))}`, `${fmtN(S2("cores"))} cores opened`, ftone(S2("coresDone"), S2("needCores"))],
    ["BOXES", `${fmtN(S2("boxIn"))} / ${fmtN(S2("boxes"))}`, `${pct(S2("boxIn"), S2("boxes"))}% installed`, ftone(S2("boxIn"), S2("boxes"))],
    ["CABLES", `${fmtN(S2("cableIn"))} / ${fmtN(S2("boxes"))}`, `${fmtN(S2("actual"))} m actual`, ftone(S2("cableIn"), S2("boxes"))], ["PROBLEMS", probs, "open", probs ? "red" : "green"]]);
  pg.section("Per X-Box", "open the X sheet for the details");
  const B1 = (x) => ({ v: x, bold: 1 }), red = (n) => ({ v: n || "", tone: n ? "red" : null });
  if (kind === "cores") {
    const k = ["text", "num", "num", "num", "pct", "num", "num"];
    pg.table(["X-Box", "Buildings", "Cores done", "No cores", "Progress", "Cores opened", "Problems"], all.map(([x, t]) => [B1(x), t.buildings, t.coresDone, t.noCores, frac(t.coresDone, t.needCores), t.cores, red(t.blocked)]), k, { bars: [4] });
    pg.total(["Total", S2("buildings"), S2("coresDone"), S2("noCores"), frac(S2("coresDone"), S2("needCores")), S2("cores"), S2("blocked") || ""], k);
  } else if (kind === "cables") {
    const k = ["text", "num", "num", "pct", "num", "pct", "m", "m", "m", "num"];
    pg.table(["X-Box", "Boxes", "Boxes in", "Boxes %", "Cables in", "Cables %", "Design (m)", "Actual (m)", "Left (m)", "Problems"],
      all.map(([x, t]) => [B1(x), t.boxes, t.boxIn, frac(t.boxIn, t.boxes), t.cableIn, frac(t.cableIn, t.boxes), Math.round(t.designM), Math.round(t.actual), Math.round(t.left), red(t.boxProblems)]), k, { bars: [3, 5] });
    pg.total(["Total", S2("boxes"), S2("boxIn"), frac(S2("boxIn"), S2("boxes")), S2("cableIn"), frac(S2("cableIn"), S2("boxes")), Math.round(S2("designM")), Math.round(S2("actual")), Math.round(S2("left")), S2("boxProblems") || ""], k);
  } else {
    const k = ["text", "num", "pct", "num", "pct", "pct", "m", "m", "num", "pill"];
    pg.table(["X-Box", "Buildings", "Cores %", "Cores opened", "Boxes %", "Cables %", "Design (m)", "Actual (m)", "Problems", "Pretest"],
      all.map(([x, t]) => [B1(x), t.buildings, frac(t.coresDone, t.needCores), t.cores, frac(t.boxIn, t.boxes), frac(t.cableIn, t.boxes), Math.round(t.designM), Math.round(t.actual), red(t.boxProblems + t.blocked), { v: t.pretest, tone: t.ptTone }]), k, { bars: [2, 4, 5] });
    pg.total(["Total", S2("buildings"), frac(S2("coresDone"), S2("needCores")), S2("cores"), frac(S2("boxIn"), S2("boxes")), frac(S2("cableIn"), S2("boxes")), Math.round(S2("designM")), Math.round(S2("actual")), probs || "", ""], k);
  }
  return pg.sheet();
}

// ---------- simple sheets: the plain look of the team's X17_TE sheet ----------
const SOFT = { green: "E2F5E9", amber: "FFF2CC", red: "FCE4E4", blue: "DDEBF7", violet: "EDE7F6" };
const CORE_FILL = { done: "green", duct: "blue", in_progress: "amber", blocked: "red", no_cores: "violet" };
// The simple sheets in the team's look (X17_TE / X6): orange header with a filter, plain centred rows, totals.
// band = an optional title row on top (only the receipt uses one).
function plainSheet(name, band, headers, widths, rows, total) {
  const n = headers.length, edge = "thin:000000", HEAD = "ED7D31";
  const head = headers.map((h) => [h, { f: { b: 1 }, bg: HEAD, bd: { l: edge, r: edge, t: edge, b: edge }, h: "center", wrap: 1 }]);
  const out = band ? [[[band, { f: { b: 1, sz: 13 }, h: "left" }]], head] : [head];
  const top = out.length, heights = { [top]: 24 };
  if (band) heights[1] = 28;
  const notes = headers.findIndex((h) => /^(Notes|ملاحظات)/.test(h)) + 1;
  for (const row of rows) {
    out.push(row.v.map((v, i) => { const c = i + 1, tone = (row.fill || {})[c], isNote = c === notes;
      return [v ?? "", { f: { b: (row.bold || []).includes(c) ? 1 : 0, c: isNote && (row.red || tone === "red") ? "C00000" : undefined }, bg: tone && !isNote ? SOFT[tone] : undefined, bd: { b: "thin:E5E7EB" },
        h: isNote ? "right" : (row.left || []).includes(c) ? "left" : "center", ind: !isNote && (row.left || []).includes(c) ? 1 : 0, wrap: isNote ? 1 : 0 }]; }));
    heights[out.length] = 22;
  }
  if (total) { const r = headers.map((_, i) => (total[i + 1] != null ? [total[i + 1], { f: { b: 1 }, bg: HEAD, bd: { l: edge, r: edge, t: edge, b: edge }, h: "center" }] : null)); out.push(r); heights[out.length] = 24; }
  return { name, rows: out, widths, freeze: top, filter: `A${top}:${colL(n - 1)}${top}`, merges: band ? [`A1:${colL(n - 1)}1`] : [], heights, grid: true };
}
const arNotes = (i) => [i.s === "problem" ? "البوكس فيه مشكلة" : "", i.c === "problem" ? "الكابل فيه مشكلة" : "", i.n || ""].filter(Boolean).join(" · ");
function hubRows(x) {
  let hub = null, k = -1;
  return DV.filter((d) => installable(d) && d.xb === x).sort(byNet).map((d) => { const h = (/^H\d+/i.exec(d.n) || [d.n])[0]; if (h !== hub) { hub = h; k++; } return [h, d, k % 2 === 1]; });
}
function plainCables(x) {   // installs, in the X17_TE layout (column F stays empty like the team's file)
  let dSum = 0, aSum = 0;
  const rows = hubRows(x).map(([h, d]) => {
    const i = S.i[d.key] || {}, dl = design(d), act = actualOf(d);
    dSum += dl || 0; aSum += act || 0;
    return { v: [h, d.n, (byH.get(d.bl) || {}).id || "", d.fl || "", teType(d.kind || ROLE[d.k], d.ports), "", dl ?? "", act ?? "", arNotes(i)],
      red: i.s === "problem" || i.c === "problem", left: [9], bold: d.n === h ? [2] : [] };
  });
  return plainSheet(x, null, ["HUB", "FAT Name", "building id", "Desgin no. of floors", "FAT Type AS dis", "", "desgin cables", "actual cables", "Notes"],
    [11.3, 12.2, 14.8, 23.2, 40.3, 8.8, 18.8, 14.6, 36], rows, { 5: "Total", 7: Math.round(dSum), 8: Math.round(aSum) });
}
const CORE_NOTE = { blocked: "مشكلة", duct: "مواسير", no_cores: "مفيش كور" };
function plainCores(x) {    // cores, in the X6 layout: a row per building with the boxes on it
  const first = (b) => ownBoxes(b)[0];
  const bl = B.filter((b) => b.xb === x).sort((a, b) => { const p = first(a), q = first(b); return p && q ? byNet(p, q) : p ? -1 : q ? 1 : a.id.localeCompare(b.id); });
  let sum = 0;
  const rows = bl.map((b) => {
    const e = S.b[b.id] || {}, s = statusOf(b.id), own = ownBoxes(b);
    const opened = s === "no_cores" ? 0 : ["done", "duct"].includes(s) ? e.c ?? "" : "";
    sum += +opened || 0;
    const hubs = [...new Set(own.map((d) => (/^H\d+/i.exec(d.n) || [d.n])[0]))];
    const notes = [CORE_NOTE[s] || "", s === "blocked" ? (e.is || []).join("، ") : "", e.n || ""].filter(Boolean).join(" · ");
    return { v: [x, hubs.join(", "), own.map((d) => d.n).join(", "), b.id, asNum(b.fl), asNum(e.f), asNum(opened), notes], red: s === "blocked", left: [8] };
  });
  return plainSheet(x, null, ["X-Box", "HUB", "Boxes", "building id", "Floors from desgin", "actual no. of floors", "Cores opened", "Notes"],
    [7.5, 8, 40, 14, 17, 18, 13, 36], rows, { 6: "Total", 7: sum });
}
function plainCombined(x) {
  const owner = new Map(); B.filter((b) => b.xb === x).forEach((b) => ownBoxes(b).forEach((d) => owner.set(d.key, b)));
  const rows = hubRows(x).map(([h, d, shade]) => {
    const i = S.i[d.key] || {}, dl = design(d), act = actualOf(d), b = owner.get(d.key), s = b ? statusOf(b.id) : null, fill = {};
    if (act != null && dl != null && act !== dl) fill[7] = "amber";
    if (s && CORE_FILL[s]) fill[8] = CORE_FILL[s];
    if (i.s === "problem" || i.c === "problem") fill[10] = "red";
    return { v: [h, d.n, (byH.get(d.bl) || {}).id || "", d.fl || "", teType(d.kind || ROLE[d.k], d.ports), dl ?? "", act ?? "", b ? (CORE_EN[s] || [s])[0] : "",
      b && ["done", "duct"].includes(s) ? (S.b[b.id] || {}).c ?? "" : "", arNotes(i)], shade, fill, left: [10], bold: d.n === h ? [2] : [] };
  });
  const t = xData(x);
  return plainSheet(x, null, ["HUB", "FAT Name", "building id", "Design no. of floors", "FAT Type AS dis", "design cables", "actual cables", "building cores", "cores", "Notes"],
    [7, 12, 15, 12, 36, 12, 12, 14, 8, 34], rows, { 5: "Total", 6: Math.round(t.designM), 7: Math.round(hubRows(x).reduce((n, [, d]) => n + (actualOf(d) || 0), 0)) });
}
function matLines(x) {
  const t = xData(x), mat = new Map(), add = (k, grp, done, bad, order) => { const m = mat.get(k) || { grp, need: 0, done: 0, bad: 0, order }; m.need++; m.done += done; m.bad += bad; mat.set(k, m); };
  const BO = { H: 0, C: 1, F: 2 };
  for (const d of t.bx) {
    const i = S.i[d.key] || {}, kind = d.kind || ROLE[d.k];
    add(d.k === "H" ? "Hub box (4 port)" : d.k === "C" ? `Closure ${kind.replace(/^closure\s*/i, "")}` : `FAT ${d.ports || 8} port · ${kind}`, "Box", i.s === "installed", i.s === "problem", [0, BO[d.k] ?? 3, kind]);
    const dl = design(d); if (dl) add(`${d.k === "H" ? "QLC 4-core" : "Single-core"} FastConnect cable  ·  ${dl} m`, "Cable", i.c === "installed", i.c === "problem", [1, d.k === "H" ? 0 : 1, dl]);
  }
  const keys = [...mat.keys()].sort((a, b) => { const p = mat.get(a).order, q = mat.get(b).order; for (let k = 0; k < 3; k++) if (p[k] !== q[k]) return p[k] < q[k] ? -1 : 1; return 0; });
  return keys.map((k) => [k, mat.get(k)]);
}
function plainMaterials(x) {
  const lines = matLines(x);
  const rows = lines.map(([k, m]) => { const left = Math.max(m.need - m.done, 0), w = m.grp === "Cable" ? "cable" : k.startsWith("Hub") ? "hub" : k.startsWith("Closure") ? "closure" : "box";
    const pl = left > 1 ? w + (w === "box" ? "es" : "s") : w, st = !left ? ["Complete", "green"] : m.done ? [`${left} ${pl} missing`, "amber"] : ["Not started", null];
    return { v: [k, m.need, m.done, left || "", st[0]], fill: st[1] ? { 5: st[1] } : {}, left: [1] }; });
  const need = lines.reduce((n, [, m]) => n + m.need, 0), done = lines.reduce((n, [, m]) => n + m.done, 0);
  return plainSheet(x, null, ["Item", "Required", "Installed", "Missing", "Status"], [44, 12, 12, 12, 22], rows, { 1: "Total", 2: need, 3: done, 4: need - done });
}
function plainSummary(kind, xs) {
  const all = xs.map((x) => [x, xData(x)]), S2 = (k) => all.reduce((n, [, t]) => n + t[k], 0), red = (v) => (v ? { [v.length]: "red" } : {});
  if (kind === "materials") {
    const rows = xs.map((x) => { const l = matLines(x), n = l.reduce((a, [, m]) => a + m.need, 0), d = l.reduce((a, [, m]) => a + m.done, 0);
      return { v: [x, n, d, n - d || "", `${pct(d, n)}%`], bold: [1], fill: d ? { 5: d >= n ? "green" : "amber" } : {} }; });
    return plainSheet("Summary", null, ["X", "Required", "Installed", "Missing", "Done"], [10, 12, 12, 12, 10], rows);
  }
  const rows = all.map(([x, t]) => { const p = t.boxProblems + t.blocked;
    const v = kind === "cores" ? [x, t.buildings, `${t.coresDone} / ${t.needCores}`, t.cores, t.blocked || ""]
      : kind === "cables" ? [x, t.boxes, t.boxIn, t.cableIn, Math.round(t.designM), Math.round(t.actual), t.boxProblems || ""]
      : [x, t.buildings, `${t.coresDone} / ${t.needCores}`, t.cores, `${t.boxIn} / ${t.boxes}`, `${t.cableIn} / ${t.boxes}`, Math.round(t.designM), Math.round(t.actual), p || ""];
    return { v, bold: [1], fill: v[v.length - 1] ? { [v.length]: "red" } : {} }; });
  if (kind === "cores") return plainSheet("Summary", null, ["X", "Buildings", "Cores done", "Cores", "Problems"], [10, 12, 14, 10, 11], rows, { 1: "Total", 2: S2("buildings"), 4: S2("cores") });
  if (kind === "cables") return plainSheet("Summary", null, ["X", "Boxes", "Boxes installed", "Cables installed", "design cables", "actual cables", "Problems"], [10, 10, 14, 14, 13, 13, 11], rows,
    { 1: "Total", 2: S2("boxes"), 3: S2("boxIn"), 4: S2("cableIn"), 5: Math.round(S2("designM")), 6: Math.round(S2("actual")) });
  return plainSheet("Summary", null, ["X", "Buildings", "Cores done", "Cores", "Boxes", "Cables", "design cables", "actual cables", "Problems"], [10, 11, 13, 9, 12, 12, 13, 13, 11], rows,
    { 1: "Total", 2: S2("buildings"), 4: S2("cores"), 7: Math.round(S2("designM")), 8: Math.round(S2("actual")), 9: S2("boxProblems") + S2("blocked") || "" });
}

const SHEET_NAME = { cores: "Cores", cables: "Cables", combined: "Cores_Cables", materials: "Materials" };
function exportSheet(kind, style) {
  try {
    const xs = onlyX ? [onlyX] : ALLX();
    if (!xs.length) { toast("مفيش X في الرسمة"); return; }
    const detailed = style === "detailed", make = { cores: coresSheet, cables: cablesSheet, combined: combinedSheet, materials: materialsSheet }[kind];
    const plain = { cores: plainCores, cables: plainCables, combined: plainCombined, materials: plainMaterials }[kind];
    const sheets = xs.length > 1 ? [detailed ? overviewSheet(kind === "materials" ? "cables" : kind, xs) : plainSummary(kind, xs)] : [];
    for (const x of xs) sheets.push(detailed ? make(x, true) : plain(x));
    sheets.push(syncSheet(xs));
    const name = `${D.title.replace(/\.dxf$/i, "")}_${onlyX || "All_X"}_${SHEET_NAME[kind]}_${detailed ? "Detailed" : "Simple"}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    saveFile(xlsx(sheets), name);
  } catch (e) {
    console.error(e); toast("حصلت مشكلة في عمل الملف: " + (e && e.message ? e.message : e), 6000);
  }
}
const exportProgress = (style = "detailed") => exportSheet("combined", style);   // older name, kept for old buttons

function exportPretest() {
  const H = (a) => a.map((v) => [v, 1]);
  const STF = { pass: 2, fail: 3, part: 4, not: 5 };
  const sum = [H(["X-Box", "Hubs in drawing", "Fibers needed", "Tested", "Passed readings", "Failed readings", "Result", "النتيجة", "Failed fibers"])];
  const det = [H(["X-Box", "Fiber", "Port", "Hub", "Links", "Power", "Result", "Needed"])];
  const tot = [0, 0, 0, 0];
  for (const x of PT_X) {
    const s = ptSum(x), r = S.p[x] || {}, need = required(x);
    const passed = Object.values(r).filter((p) => p >= PASS_MIN).length;
    const vals = [s.need, s.tested, passed, s.failed.length]; vals.forEach((v, i) => (tot[i] += v));
    sum.push([x, (PT[x] || []).map((h) => "H" + h).join(", ") || "—", ...vals, [STEN[s.st], STF[s.st]], [ST[s.st][0], STF[s.st]], s.failed.map((f) => "F" + f).join(", ")]);
    for (let f = 1; f <= 24; f++) {
      const p = fplan(f), v = r[f] ?? "", needed = need.includes(f), m = needed ? 0 : 6;
      det.push([[x, m], ["F" + f, m], [p.port ? "P" + p.port : "Spare", m], [p.hub ? "H" + p.hub : "", m], [p.links.replace("–", "-"), m],
        [v, v === "" && needed ? 4 : m], v === "" ? "" : [v >= PASS_MIN ? "Pass" : "Fail", v >= PASS_MIN ? 2 : 3], [needed ? "Yes" : p.spare ? "Spare" : "Hub not drawn", m]]);
    }
  }
  sum.push([], [["Total", 7], "", ...tot.map((v) => [v, 7])], [], [`Pass = reading ≥ ${PASS_MIN}. ${D.title}`]);
  const blob = xlsx([{ name: "Summary", rows: sum, widths: [10, 30, 13, 10, 14, 14, 13, 12, 30] }, { name: "Readings", rows: det, widths: [10, 8, 8, 8, 10, 10, 10, 14] }]);
  const name = D.title.replace(/\.dxf$/i, "") + "_pretest_" + new Date().toISOString().slice(0, 10) + ".xlsx";
  const file = new File([blob], name, { type: blob.type });
  saveFile(blob, name);
}


// ---------- pages (bottom tabs) ----------
const page = document.getElementById("page");
const PG = { bf: "all", bq: "", bl: 60, if: "all", iq: "", il: 30 };
const natural = (a, b) => String(a).localeCompare(String(b), "en", { numeric: true });
function setTab(t) {
  tab = t; closeSheetQuiet();
  document.querySelectorAll("[data-tab]").forEach((el) => el.classList.toggle("on", el.dataset.tab === t));
  page.classList.toggle("show", t !== "map");
  if (t === "map") { draw(); return; }
  page.scrollTop = 0; renderPage(); legend();
}
function closeSheetQuiet() { sheet.classList.remove("open"); selected = null; }
function badges() {
  const pr = DV.filter((d) => installable(d) && icol(d) === "#dc2626").length, f = faulty().length;
  const a = document.getElementById("b-install"), b = document.getElementById("b-sum");
  a.hidden = !pr; a.textContent = pr; b.hidden = !f; b.textContent = f;
}
function xSelect() {
  return `<select id="pg-x">${[["", "كل الـ X"], ...Object.keys(D.colors).map((x) => [x, x])].map(([v, t]) => `<option value="${v}" ${v === onlyX ? "selected" : ""}>${t}</option>`).join("")}</select>`;
}
function bindX() { const el = page.querySelector("#pg-x"); if (el) el.onchange = () => { onlyX = el.value; xsel.value = onlyX; PG.bl = 60; PG.il = 30; renderPage(); }; }
function renderPage() {
  if (tab === "buildings") pageBuildings(); else if (tab === "install") pageInstall();
  else if (tab === "pretest") pagePretest(); else if (tab === "summary") pageSummary();
}
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const tileHtml = (label, a, b, color) => `<div class="tile"><small>${label}</small><b>${a.toLocaleString()}${b != null ? `<span> / ${b.toLocaleString()}</span>` : ""}</b>${b ? `<div class="bar2"><div style="width:${Math.min(100, pct(a, b))}%;background:${color || "#16a34a"}"></div></div>` : ""}</div>`;

function pageBuildings() {
  const t = PG.bq.trim().toLowerCase();
  const scope = B.filter((b) => !onlyX || b.xb === onlyX).filter((b) => !t || b.id.toLowerCase().includes(t) || (b.name || "").toLowerCase().includes(t));
  const n = { all: scope.length, check: 0 }; for (const [id] of STATUSES) n[id] = 0;
  for (const b of scope) { n[statusOf(b.id)]++; if (check(b)) n.check++; }
  const keep = (b) => PG.bf === "all" || (PG.bf === "check" ? check(b) : statusOf(b.id) === PG.bf);
  const first = (b) => ((boxesOf.get(b.h) || []).filter(installable).map((d) => d.n).sort(natural)[0]) || "~";
  const rows = scope.filter(keep).sort((p, q) => natural(p.xb, q.xb) || natural(first(p), first(q)) || natural(p.id, q.id));
  page.innerHTML = `<div class="ph"><h1>العماير <small>${rows.length.toLocaleString()}</small></h1>
      <div class="tools"><input id="pg-q" placeholder="ابحث برقم العمارة" value="${esc(PG.bq)}" dir="auto">${xSelect()}</div></div>
    <div class="chips">${[["all", "الكل", ""], ...STATUSES.map(([id, ar, c]) => [id, ar, c]), ["check", "اتأكد", "#ea580c"]].map(([id, ar, c]) => `<button data-bf="${id}" class="${PG.bf === id ? "on" : ""}">${c ? `<i style="background:${c}"></i>` : ""}${ar} <b>${n[id]}</b></button>`).join("")}</div>
    <div class="cards">${rows.slice(0, PG.bl).map((b) => { const s = statusOf(b.id), e = S.b[b.id] || {}, bx = (boxesOf.get(b.h) || []).filter(installable);
      const bi = bx.filter((d) => (S.i[d.key] || {}).s === "installed").length, ci = bx.filter((d) => (S.i[d.key] || {}).c === "installed").length;
      return `<div class="card"><button class="card-h" data-b="${b.h}"><span class="st" style="background:${SC[s]}"></span><span class="main"><b>${esc(b.id)}</b> <small>${esc(b.xb)} · ${esc(b.fl || "—")} دور${e.c != null ? ` · كور ${e.c}` : ""}${bx.length ? ` · بوكس ${bi}/${bx.length} · كابل ${ci}/${bx.length}` : " · مفيش بوكس"}${b.name ? " · " + esc(b.name) : ""}</small></span><span class="pill" style="background:${SC[s]}22;color:${SC[s]}">${SA[s]}</span></button></div>`; }).join("") || `<div class="empty">مفيش عماير بالفلتر ده</div>`}</div>
    ${rows.length > PG.bl ? `<button class="btn ghost more" id="pg-more">اعرض أكتر (${rows.length - PG.bl} باقيين)</button>` : ""}`;
  const q = page.querySelector("#pg-q"); q.oninput = () => { PG.bq = q.value; PG.bl = 60; const pos = q.selectionStart; pageBuildings(); const q2 = page.querySelector("#pg-q"); q2.focus(); q2.setSelectionRange(pos, pos); };
  page.querySelectorAll("[data-bf]").forEach((el) => el.onclick = () => { PG.bf = el.dataset.bf; PG.bl = 60; pageBuildings(); });
  page.querySelectorAll("[data-b]").forEach((el) => el.onclick = () => { const b = byH.get(el.dataset.b); goTo(b); open({ kind: "building", item: b }); });
  const m = page.querySelector("#pg-more"); if (m) m.onclick = () => { PG.bl += 60; pageBuildings(); };
  bindX();
}

const istate = (d) => { const c = icol(d); return c === "#dc2626" ? "problem" : c === "#16a34a" ? "done" : c === "#f59e0b" ? "half" : "todo"; };
function pageInstall() {
  const t = PG.iq.trim().toLowerCase();
  const scope = DV.filter((d) => installable(d) && (!onlyX || d.xb === onlyX));
  const n = { all: scope.length, todo: 0, half: 0, done: 0, problem: 0, changed: 0 };
  let bi = 0, ci = 0, dm = 0, um = 0;
  for (const d of scope) { const i = S.i[d.key] || {}, dl = design(d) || 0; n[istate(d)]++; if (i.a != null && i.a !== design(d)) n.changed++;
    dm += dl; if (i.s === "installed") bi++; if (i.c === "installed") { ci++; um += i.a ?? dl; } }
  const keep = (d) => { const i = S.i[d.key] || {}; if (PG.if === "changed") return i.a != null && i.a !== design(d); return PG.if === "all" || istate(d) === PG.if; };
  const groups = new Map();
  for (const d of scope) {
    if (!keep(d)) continue;
    const b = d.k === "F" ? byH.get(d.bl) : null;
    if (t && ![d.n, b ? b.id : "", b ? b.name || "" : ""].some((v) => v.toLowerCase().includes(t))) continue;
    const k = d.xb + "|" + (b ? b.h : "~");
    if (!groups.has(k)) groups.set(k, { xb: d.xb, b, boxes: [] });
    groups.get(k).boxes.push(d);
  }
  const list = [...groups.values()];
  list.forEach((g) => g.boxes.sort((p, q) => natural(p.n, q.n)));
  list.sort((p, q) => natural(p.xb, q.xb) || Number(!p.b) - Number(!q.b) || natural(p.boxes[0].n, q.boxes[0].n));
  const F = [["all", "الكل", ""], ["todo", "لسه", "#94a3b8"], ["half", "نص", "#f59e0b"], ["done", "بوكس + كابل", "#16a34a"], ["problem", "مشكلة", "#dc2626"], ["changed", "طول مختلف", "#b45309"]];
  page.innerHTML = `<div class="ph"><h1>التركيب <small>بوكسات وكابلات</small></h1>
      <div class="tools"><input id="pg-q" placeholder="ابحث: H2L1B3 أو رقم العمارة" value="${esc(PG.iq)}" dir="auto">${xSelect()}</div></div>
    <div class="tiles">${tileHtml("بوكسات اتركبت", bi, scope.length)}${tileHtml("كابلات اتركبت", ci, scope.length)}${tileHtml("متر كابل اتركب", Math.round(um), Math.round(dm), "#2563eb")}${tileHtml("مشاكل", n.problem, null)}</div>
    <div class="chips">${F.map(([id, ar, c]) => `<button data-if="${id}" class="${PG.if === id ? "on" : ""}">${c ? `<i style="background:${c}"></i>` : ""}${ar} <b>${n[id]}</b></button>`).join("")}</div>
    <div class="cards">${list.slice(0, PG.il).map((g) => { const bi2 = g.boxes.filter((d) => (S.i[d.key] || {}).s === "installed").length, ci2 = g.boxes.filter((d) => (S.i[d.key] || {}).c === "installed").length;
      return `<div class="card"><button class="card-h" ${g.b ? `data-b="${g.b.h}"` : ""}><span class="main"><b>${g.b ? esc(g.b.id) : "هابات وكلوجرات"}</b> <small>${esc(g.xb)}${g.b ? ` · ${esc(g.b.fl || "—")} دور` : ""} · بوكس ${bi2}/${g.boxes.length} · كابل ${ci2}/${g.boxes.length}</small></span><span class="pill" style="background:var(--soft);color:var(--ink2)">${g.boxes.length}</span></button>
        <div class="ilist" style="margin:0">${g.boxes.map(boxRowHtml).join("")}</div></div>`; }).join("") || `<div class="empty">مفيش بوكسات بالفلتر ده</div>`}</div>
    ${list.length > PG.il ? `<button class="btn ghost more" id="pg-more">اعرض أكتر (${list.length - PG.il} عمارة باقية)</button>` : ""}`;
  const q = page.querySelector("#pg-q"); q.oninput = () => { PG.iq = q.value; PG.il = 30; const pos = q.selectionStart; pageInstall(); const q2 = page.querySelector("#pg-q"); q2.focus(); q2.setSelectionRange(pos, pos); };
  page.querySelectorAll("[data-if]").forEach((el) => el.onclick = () => { PG.if = el.dataset.if; PG.il = 30; pageInstall(); });
  page.querySelectorAll("[data-b]").forEach((el) => el.onclick = () => { const b = byH.get(el.dataset.b); goTo(b); open({ kind: "building", item: b }); });
  const m = page.querySelector("#pg-more"); if (m) m.onclick = () => { PG.il += 30; pageInstall(); };
  bindBoxRows(page, () => { const y = page.scrollTop; pageInstall(); page.scrollTop = y; });
  bindX();
}

function pagePretest() {
  const list = PT_X.filter((x) => !onlyX || x === onlyX), n = { pass: 0, fail: 0, part: 0, not: 0 };
  list.forEach((x) => n[ptSum(x).st]++);
  page.innerHTML = `<div class="ph"><h1>Pretest <small>${PASS_MIN} أو أكتر = ناجح</small></h1><div class="tools" style="justify-content:flex-end">${xSelect()}</div></div>
    <div class="tiles">${tileHtml("ناجح", n.pass, list.length)}${tileHtml("فيه ساقط", n.fail, null)}${tileHtml("ناقص", n.part, null)}${tileHtml("لسه", n.not, null)}</div>
    <div class="cards"><div class="pt-grid" style="margin:0">${list.map((x) => { const s = ptSum(x); return `<button data-x="${esc(x)}">${tag(s.st)}<b>${esc(x)}</b><small>${(PT[x] || []).length} hubs · ${s.tested}/${s.need}${s.failed.length ? ` · <span style="color:#dc2626">${s.failed.length} fail</span>` : ""}</small></button>`; }).join("") || `<div class="empty">مفيش X-Box</div>`}</div></div>
    <div style="padding:0 12px"><button class="btn blue" id="pt-xlsx">⬇ ملف Excel للـ Pretest</button></div>`;
  page.querySelectorAll("[data-x]").forEach((el) => el.onclick = () => pretestX(el.dataset.x));
  page.querySelector("#pt-xlsx").onclick = exportPretest;
  bindX();
}

// ---------- review: numbers that need a second look before you sign ----------
const shortId = (id) => String(id).replace(/^A-[A-Z]+_/, "");
function reviewList() {
  const out = [], inX = (x) => !onlyX || x === onlyX;
  for (const b of B) {
    if (!inX(b.xb)) continue;
    const e = S.b[b.id]; if (!e) continue;
    const s = e.s || "not_started", own = (boxesOf.get(b.h) || []).filter((d) => d.k === "F");
    if (s === "blocked") out.push({ sev: 0, kind: "building", item: b, x: b.xb, what: shortId(b.id), text: "مشكلة مفتوحة" + (e.n ? ": " + e.n : "") });
    if ((s === "done" || s === "duct") && e.c == null) out.push({ sev: 1, kind: "building", item: b, x: b.xb, what: shortId(b.id), text: "الكور خلصت ومفيش عدد كور متسجل" });
    if (check(b)) out.push({ sev: 1, kind: "building", item: b, x: b.xb, what: shortId(b.id), text: `الكور (${e.c}) قد أو أكتر من الأدوار (${e.f || b.fl})` });
    if ((s === "done" || s === "duct") && own.length && !own.some((d) => (S.i[d.key] || {}).s === "installed"))
      out.push({ sev: 1, kind: "building", item: b, x: b.xb, what: shortId(b.id), text: `الكور خلصت والبوكس (${own.map((d) => d.n).join(", ")}) لسه ماتسجلش` });
  }
  for (const d of DV) {
    if (!installable(d) || !inX(d.xb)) continue;
    const i = S.i[d.key]; if (!i) continue;
    if (i.s === "problem") out.push({ sev: 0, kind: "box", item: d, x: d.xb, what: d.n, text: "مشكلة في البوكس" + (i.n ? ": " + i.n : "") });
    if (i.c === "problem") out.push({ sev: 0, kind: "box", item: d, x: d.xb, what: d.n, text: "مشكلة في الكابل" + (i.n ? ": " + i.n : "") });
    if (i.c === "installed" && i.s !== "installed") out.push({ sev: 1, kind: "box", item: d, x: d.xb, what: d.n, text: "الكابل متسجل اتركب والبوكس لسه" });
    const dl = design(d);
    if (i.a != null && dl != null && +i.a !== dl) out.push({ sev: 1, kind: "box", item: d, x: d.xb, what: d.n, text: `الكابل الفعلي ${i.a} م والرسمة ${dl} م` });
  }
  for (const d of faulty()) if (inX(d.xb)) out.push({ sev: 0, kind: "box", item: d, x: d.xb, what: d.n, text: "عطل مفتوح" + (S.f[d.key].n ? ": " + S.f[d.key].n : "") });
  return out.sort((a, b) => a.sev - b.sev || (parseInt(a.x.slice(1)) || 999) - (parseInt(b.x.slice(1)) || 999));
}

// ---------- today's receipt: what you received on a day, as a WhatsApp message and a signed sheet ----------
const dayOf = (t) => { if (!t) return ""; const d = new Date(t); return isNaN(d) ? "" : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const todayStr = () => dayOf(new Date().toISOString());
let receiptDay = null;
function receiptOf(day) {
  const per = new Map(), get = (x) => { if (!per.has(x)) per.set(x, { cores: [], boxes: [], cables: [], problems: [] }); return per.get(x); };
  for (const b of B) {
    const e = S.b[b.id]; if (!e || dayOf(e.t) !== day || (onlyX && b.xb !== onlyX)) continue;
    const g = get(b.xb);
    if (e.s === "done" || e.s === "duct") g.cores.push({ b, n: e.c ?? null, duct: e.s === "duct", note: e.n || "" });
    else if (e.s === "blocked") g.problems.push({ what: shortId(b.id), text: e.n || "مشكلة في العمارة" });
  }
  for (const d of DV) {
    const i = S.i[d.key]; if (!i || !installable(d) || dayOf(i.t) !== day || (onlyX && d.xb !== onlyX)) continue;
    const g = get(d.xb);
    if (i.s === "installed") g.boxes.push({ d, note: i.n || "" });
    if (i.c === "installed") g.cables.push({ d, m: i.a != null ? +i.a : design(d) || 0, design: design(d), typed: i.a != null, note: i.n || "" });
    if (i.s === "problem" || i.c === "problem") g.problems.push({ what: d.n, text: (i.s === "problem" ? "البوكس" : "الكابل") + (i.n ? ": " + i.n : " فيه مشكلة") });
  }
  const xs = [...per.keys()].sort((a, b) => (parseInt(a.slice(1)) || 999) - (parseInt(b.slice(1)) || 999));
  const tot = { bld: 0, cores: 0, boxes: 0, cables: 0, m: 0, problems: 0 };
  for (const x of xs) { const g = per.get(x); tot.bld += g.cores.length; tot.cores += g.cores.reduce((n, c) => n + (c.n || 0), 0); tot.boxes += g.boxes.length; tot.cables += g.cables.length; tot.m += g.cables.reduce((n, c) => n + c.m, 0); tot.problems += g.problems.length; }
  return { day, xs, per, tot };
}
const dayAr = (day) => { const [y, m, d] = day.split("-"); return `${+d}/${+m}/${y}`; };
function receiptText(r) {
  const L = [`📋 استلام ${dayAr(r.day)} — ${D.title.replace(/\.dxf$/i, "").replace(/_LLD.*$/i, "")}`];
  for (const x of r.xs) {
    const g = r.per.get(x); L.push("", `*${x}*`);
    if (g.cores.length) L.push(`• كور: ${g.cores.map((c) => `${shortId(c.b.id)} (${c.n ?? "؟"}${c.duct ? " مواسير" : ""})`).join(" · ")}  ← ${g.cores.length} عمارة · ${g.cores.reduce((n, c) => n + (c.n || 0), 0)} كور`);
    if (g.boxes.length) L.push(`• بوكسات: ${g.boxes.map((b) => b.d.n).join(", ")}  ← ${g.boxes.length}`);
    if (g.cables.length) L.push(`• كابلات: ${g.cables.map((c) => `${c.d.n} ${c.m}م`).join(", ")}  ← ${g.cables.length} · ${c2(g.cables)} م`);
    if (g.problems.length) L.push(`⚠ مشاكل: ${g.problems.map((p) => `${p.what} ${p.text}`).join(" · ")}`);
  }
  const t = r.tot;
  L.push("", `*الإجمالي:* ${t.bld} عمارة · ${t.cores} كور · ${t.boxes} بوكس · ${t.cables} كابل · ${t.m} م${t.problems ? ` · ${t.problems} مشكلة` : ""}`);
  return L.join("\n");
}
const c2 = (cables) => cables.reduce((n, c) => n + c.m, 0);
function shareReceipt(r) { return shareText(receiptText(r)); }
function receiptSheet(r) {
  const rows = [];
  for (const x of r.xs) {
    const g = r.per.get(x); let k = 0;
    const add = (v, fill) => rows.push({ v, shade: false, fill: fill || {}, left: [7], bold: [1] });
    g.cores.forEach((c) => add([x, "كور", c.b.id, c.b.fl ? c.b.fl + " أدوار" : "", c.n ?? "؟", "", [c.duct ? "مواسير" : "", c.note].filter(Boolean).join(" · ")], { 2: "green" }));
    g.boxes.forEach((b) => add([x, "بوكس", b.d.n, (byH.get(b.d.bl) || {}).id || "", 1, "", b.note], { 2: "blue" }));
    g.cables.forEach((c) => add([x, "كابل", c.d.n, (byH.get(c.d.bl) || {}).id || "", 1, c.m, [c.typed && c.design != null && c.m !== c.design ? `الرسمة ${c.design} م` : "", c.note].filter(Boolean).join(" · ")], c.typed && c.design != null && c.m !== c.design ? { 2: "blue", 6: "amber" } : { 2: "blue" }));
    g.problems.forEach((p) => add([x, "مشكلة", p.what, "", "", "", p.text], { 2: "red", 7: "red" }));
    k++;
  }
  const t = r.tot;
  const sh = plainSheet("Receipt " + r.day, `محضر استلام ${dayAr(r.day)} — ${D.title.replace(/\.dxf$/i, "")}`, ["X", "النوع", "العنصر", "العمارة / الأدوار", "العدد / الكور", "الطول (م)", "ملاحظات"],
    [8, 10, 16, 16, 13, 11, 40], rows, { 2: "الإجمالي", 3: `${t.bld} عمارة · ${t.cores} كور`, 4: `${t.boxes} بوكس`, 5: `${t.cables} كابل`, 6: t.m });
  const sign = { f: { b: 1, sz: 12 }, h: "left" };
  sh.rows.push([], [], [["توقيع المهندس: ..............................", sign], "", "", ["توقيع المقاول: ..............................", sign]]);
  sh.heights[sh.rows.length] = 30;
  return sh;
}
function receiptCard() {
  const day = receiptDay || todayStr(), r = receiptOf(day), t = r.tot, any = t.bld + t.boxes + t.cables + t.problems;
  return `<div class="card rc"><div class="rc-h"><b>📋 استلام يوم</b><input type="date" id="rc-day" value="${day}" max="${todayStr()}"></div>
    ${any ? `<div class="rc-n"><span><b>${t.bld}</b>عمارة</span><span><b>${t.cores}</b>كور</span><span><b>${t.boxes}</b>بوكس</span><span><b>${t.cables}</b>كابل · ${t.m} م</span>${t.problems ? `<span class="bad"><b>${t.problems}</b>مشكلة</span>` : ""}</div>
    <div class="two" style="padding:0 12px 12px"><button class="btn green" id="rc-wa">📤 رسالة واتساب</button><button class="btn ghost" id="rc-xl">⬇ محضر Excel</button></div>`
    : `<div class="empty" style="padding:18px 12px">مفيش حاجة اتسجلت في اليوم ده${onlyX ? " على " + esc(onlyX) : ""}</div>`}</div>`;
}
function reviewCard() {
  const list = reviewList(); if (!list.length) return `<div class="card rv ok">✓ مفيش حاجة محتاجة مراجعة${onlyX ? " على " + esc(onlyX) : ""}</div>`;
  const show = reviewAll ? list : list.slice(0, 6);
  return `<div class="card rv"><div class="rc-h"><b>⚠ محتاج مراجعة</b><span class="cnt">${list.length}</span></div>
    <div style="padding:0 12px 6px"><button class="btn green" id="walk-go" style="margin-top:0">🚶 ابدأ جولة الاستلام</button></div>
    ${show.map((it, k) => `<button class="rv-i" data-rv="${k}"><i class="${it.sev ? "a" : "r"}"></i><span><b>${esc(it.what)}</b> <small>${esc(it.x)}</small><br>${esc(it.text)}</span></button>`).join("")}
    ${list.length > 6 ? `<button class="rv-more" id="rv-more">${reviewAll ? "أقل" : `عرض الكل (${list.length})`}</button>` : ""}</div>`;
}
let reviewAll = false;

// ---------- WhatsApp messages with the open problems of one X: one for cores, one for installs ----------
const xNum = (x) => parseInt(x.slice(1)) || 999;
function problemsOf(x) {
  const cores = [], installs = [];
  for (const b of B) {
    if (b.xb !== x) continue;
    const e = S.b[b.id]; if (!e || (e.s || "not_started") !== "blocked") continue;
    cores.push({ what: shortId(b.id), where: ownBoxes(b).map((d) => d.n).join(", "), text: [(e.is || []).join("، "), e.n].filter(Boolean).join(" · ") || "مشكلة في العمارة" });
  }
  for (const d of DV.filter((d) => installable(d) && d.xb === x).sort(byNet)) {
    const i = S.i[d.key] || {}, f = S.f[d.key], parts = [];
    if (i.s === "problem") parts.push("البوكس");
    if (i.c === "problem") parts.push("الكابل");
    const fault = f && f.on;
    if (!parts.length && !fault) continue;
    const bl = (byH.get(d.bl) || {}).id;
    const text = [parts.length ? parts.join(" + ") + (i.n ? ": " + i.n : " فيه مشكلة") : "", fault ? "عطل" + (f.n ? ": " + f.n : "") : ""].filter(Boolean).join(" · ");
    installs.push({ what: d.n, where: [bl ? shortId(bl) : "", d.fl || ""].filter(Boolean).join(" · "), text });
  }
  return { cores, installs };
}
function problemsText(x, kind) {
  const list = problemsOf(x)[kind], site = D.title.replace(/\.dxf$/i, "").replace(/_LLD.*$/i, "");
  const L = [`⚠️ *مشاكل ${kind === "cores" ? "الكور" : "التركيبات"} — ${x}*`, `${site} · ${dayAr(todayStr())}`, ""];
  list.forEach((p, k) => { L.push(`${k + 1}. *${p.what}*${p.where ? `  (${p.where})` : ""}`, `   ${p.text}`); });
  L.push("", `الإجمالي: ${arCount(list.length)}`);
  return L.join("\n");
}
async function shareText(text) {
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); toast("اتنسخت ✓ الصقها في واتساب"); }
  catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast("اتنسخت ✓ الصقها في واتساب"); }
}
const arCount = (n) => n === 1 ? "مشكلة واحدة" : n === 2 ? "مشكلتين" : n <= 10 ? `${n} مشاكل` : `${n} مشكلة`;
const asNum = (v) => (/^\d+$/.test(String(v ?? "")) ? +v : v ?? "");
let probX = null;
function problemsCard() {
  const xs = [...new Set(B.map((b) => b.xb).concat(DV.map((d) => d.xb)))].filter((x) => /^X\d+$/.test(x)).sort((a, b) => xNum(a) - xNum(b));
  if (!xs.length) return "";
  const counts = new Map(xs.map((x) => { const p = problemsOf(x); return [x, p.cores.length + p.installs.length]; }));
  const x = onlyX && xs.includes(onlyX) ? onlyX : probX && xs.includes(probX) ? probX : xs.find((x) => counts.get(x)) || xs[0];
  const p = problemsOf(x);
  return `<div class="card rc"><div class="rc-h"><b>💬 رسالة المشاكل للمقاول</b>
      <select id="pb-x">${xs.map((v) => `<option value="${v}"${v === x ? " selected" : ""}>${v}${counts.get(v) ? ` (${counts.get(v)})` : ""}</option>`).join("")}</select></div>
    <div class="two" style="padding:0 12px 12px">
      <button class="btn ${p.cores.length ? "green" : "ghost"}" id="pb-c" data-x="${x}">🧱 مشاكل الكور · ${p.cores.length}</button>
      <button class="btn ${p.installs.length ? "green" : "ghost"}" id="pb-i" data-x="${x}">📦 مشاكل التركيبات · ${p.installs.length}</button></div></div>`;
}
function bindProblems() {
  const sel = page.querySelector("#pb-x"); if (!sel) return;
  sel.onchange = () => { probX = sel.value; if (onlyX && onlyX !== sel.value) { onlyX = ""; xsel.value = ""; } renderPage(); };
  const go = (kind) => () => { const x = sel.value, n = problemsOf(x)[kind].length;
    if (!n) { toast(`مفيش مشاكل ${kind === "cores" ? "كور" : "تركيبات"} في ${x} ✓`); return; }
    shareText(problemsText(x, kind)); };
  page.querySelector("#pb-c").onclick = go("cores");
  page.querySelector("#pb-i").onclick = go("installs");
}
function bindReceipt() {
  bindProblems();
  const dayEl = page.querySelector("#rc-day");
  if (dayEl) dayEl.onchange = () => { receiptDay = dayEl.value || null; renderPage(); };
  const r = () => receiptOf(receiptDay || todayStr());
  const wa = page.querySelector("#rc-wa"); if (wa) wa.onclick = () => shareReceipt(r());
  const xl = page.querySelector("#rc-xl"); if (xl) xl.onclick = () => { try { const rr = r(); saveFile(xlsx([receiptSheet(rr)]), `استلام_${rr.day}${onlyX ? "_" + onlyX : ""}.xlsx`); } catch (e) { toast("حصلت مشكلة: " + e.message, 6000); } };
  const list = reviewList();
  page.querySelectorAll("[data-rv]").forEach((el) => el.onclick = () => { const it = (reviewAll ? list : list.slice(0, 6))[+el.dataset.rv]; setTab("map"); goTo(it.item); open({ kind: it.kind, item: it.item }); });
  const more = page.querySelector("#rv-more"); if (more) more.onclick = () => { reviewAll = !reviewAll; renderPage(); };
}

let xlKind = "combined";
function pageSummary() {
  const n = Object.fromEntries(STATUSES.map(([id]) => [id, 0])); let cores = 0;
  const bl = B.filter((b) => !onlyX || b.xb === onlyX);
  for (const b of bl) { const s = statusOf(b.id); n[s]++; if (S.b[b.id] && (s === "done" || s === "duct")) cores += S.b[b.id].c || 0; }
  const doneB = n.done + n.duct, base = bl.length - n.no_cores;
  const bx = DV.filter((d) => installable(d) && (!onlyX || d.xb === onlyX)), st = (k) => bx.filter((d) => (S.i[d.key] || {})[k] === "installed").length;
  const f = faulty().filter((d) => !onlyX || d.xb === onlyX);
  const xs = Object.keys(D.colors).filter((x) => !onlyX || x === onlyX);
  page.innerHTML = `<div class="ph"><h1>الملخص <small>${esc(D.title)}</small></h1><div class="tools" style="justify-content:flex-end">${xSelect()}</div></div>
    <div class="tiles">${tileHtml("عماير الكور خلصت", doneB, base)}${tileHtml("كور اتفتحت", cores, null)}${tileHtml("بوكسات اتركبت", st("s"), bx.length)}${tileHtml("كابلات اتركبت", st("c"), bx.length)}</div>
    <div class="cards">${syncCard()}${receiptCard()}${problemsCard()}${reviewCard()}</div>
    <div class="cards"><div class="card" style="padding:4px 12px">
      <table>${STATUSES.map(([id, ar, c]) => `<tr><td><span style="color:${c}">●</span> ${ar}</td><td>${n[id]}</td></tr>`).join("")}
      <tr><td style="color:#dc2626">أعطال مفتوحة</td><td>${f.length}</td></tr></table></div>
      ${xs.length > 1 ? `<div class="card" style="padding:4px 12px"><table><tr><td><b>X</b></td><td style="text-align:center;font-weight:600;color:var(--muted)">الكور</td><td style="text-align:center;font-weight:600;color:var(--muted)">بوكس</td><td>كابل</td></tr>${xs.map((x) => {
        const b2 = B.filter((b) => b.xb === x), d2 = DV.filter((d) => installable(d) && d.xb === x);
        const c2 = b2.filter((b) => ["done", "duct"].includes(statusOf(b.id))).length, nb = b2.length - b2.filter((b) => statusOf(b.id) === "no_cores").length;
        return `<tr data-gx="${x}"><td><b style="color:${D.colors[x]}">${x}</b></td><td style="text-align:center">${pct(c2, nb)}%</td><td style="text-align:center">${pct(d2.filter((d) => (S.i[d.key] || {}).s === "installed").length, d2.length)}%</td><td>${pct(d2.filter((d) => (S.i[d.key] || {}).c === "installed").length, d2.length)}%</td></tr>`; }).join("")}</table></div>` : ""}
      ${f.length ? `<div class="card" style="padding:4px 12px"><div class="list">${f.map((d) => `<button data-box="${d.h}"><span>⚠ <b>${esc(d.key)}</b></span><small>${esc((S.f[d.key].n || "").slice(0, 30))}</small></button>`).join("")}</div></div>` : ""}
    </div>
    <div style="padding:0 12px">
      <div class="sub" style="margin-top:6px">⬇ تنزيل Excel · ${onlyX ? esc(onlyX) + " لوحدها" : "كل الـ X (شيت لكل X)"}</div>
      <div class="xk" id="xk">${[["combined", "الكور + الكابلات"], ["cores", "الكور"], ["cables", "الكابلات"], ["materials", "الماتريال"]].map(([k, t]) => `<button data-k="${k}" class="${k === xlKind ? "on" : ""}">${t}</button>`).join("")}</div>
      <div class="two"><button class="btn blue" id="prog-s">📄 Simple · بسيط</button><button class="btn blue" id="prog">📋 Detailed · مفصل</button></div>
      <div class="sub" style="margin-top:6px;line-height:1.7">فيه الكور والكابلات الفعلية واللي في الرسمة والمشاكل. اختار X من فوق عشان تنزّلها لوحدها.<br>ارفعه على الموقع من صفحة <b>Installation</b> ← <b>رفع Excel الموبايل</b> وكل اللي سجلته هيتنقل.</div>
      <button class="btn ghost" id="csv">⬇ تصدير CSV</button>
      <div class="two"><button class="btn ghost" id="bk-out">💾 نسخة من شغلي</button><button class="btn ghost" id="bk-in">📥 رجّع نسخة</button></div>
      ${window.FTTH_APP ? `<button class="btn ghost" id="app-home">📂 الرسومات · إضافة رسمة جديدة</button>` : D.app_url ? `<a class="btn ghost" href="${esc(D.app_url)}" style="display:block;text-align:center;text-decoration:none">📲 افتح تطبيق FTTH (أسرع ويتثبت على الموبايل)</a>` : ""}
      <p style="font-size:12px;color:var(--muted);direction:rtl">كل اللي بتسجله متحفظ على الموبايل ده بس، جوه المتصفح. التصدير بيطلّعه ملف تقدر تبعته أو تفتحه على Excel.</p></div>`;
  page.querySelectorAll("[data-box]").forEach((el) => el.onclick = () => { const d = DVH.get(el.dataset.box); goTo(d); open({ kind: "box", item: d }); });
  page.querySelectorAll("[data-gx]").forEach((el) => el.onclick = () => { onlyX = el.dataset.gx; xsel.value = onlyX; pageSummary(); });
  page.querySelector("#csv").onclick = exportCsv;
  page.querySelector("#prog").onclick = () => exportSheet(xlKind, "detailed");
  page.querySelector("#prog-s").onclick = () => exportSheet(xlKind, "simple");
  page.querySelectorAll("#xk [data-k]").forEach((b) => b.onclick = () => { xlKind = b.dataset.k; page.querySelectorAll("#xk [data-k]").forEach((o) => o.classList.toggle("on", o === b)); });
  page.querySelector("#bk-out").onclick = backupOut;
  page.querySelector("#bk-in").onclick = backupIn;
  const ah = page.querySelector("#app-home"); if (ah) ah.onclick = () => window.FTTH_APP.home();
  bindReceipt();
  const wg = page.querySelector("#walk-go"); if (wg) wg.onclick = startWalk;
  const sn = page.querySelector("#sync-now"); if (sn) sn.onclick = () => syncNow(true);
  bindX();
}

// ---------- backup: move the field work to another phone, or from the file to the app ----------
function backupOut() {
  const blob = new Blob([JSON.stringify({ ftth_backup: 1, key: D.key, title: D.title, at: new Date().toISOString(), state: { b: S.b, f: S.f, i: S.i, p: S.p } })], { type: "application/json" });
  saveFile(blob, `${(D.title || "drawing").replace(/\.dxf$/i, "")}_شغلي_${new Date().toISOString().slice(0, 10)}.json`);
}
function backupIn() {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json";
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    let o; try { o = JSON.parse(await f.text()); } catch (e) { toast("الملف ده مش نسخة شغل"); return; }
    if (!o || !o.ftth_backup || !o.state) { toast("الملف ده مش نسخة شغل"); return; }
    if (o.key && o.key !== D.key && !confirm(`النسخة دي من رسمة تانية (${o.title || "?"}). أكمّل؟`)) return;
    const n = mergeState(o.state); save(); draw(); badges(); renderPage();
    toast(n ? `اترجّع ${n} تسجيل` : "مفيش حاجة أحدث من اللي على الموبايل");
  };
  inp.click();
}

// ---------- search ----------
const q = document.getElementById("q"), res = document.getElementById("results");
q.oninput = () => {
  const t = q.value.trim().toLowerCase().replace(/\s+/g, ""); if (t.length < 2) { res.style.display = "none"; return; }
  const hits = [];
  for (const b of B) if (b.id.toLowerCase().includes(t) || (b.name || "").toLowerCase().includes(t)) { hits.push(["building", b, b.id, b.xb]); if (hits.length > 12) break; }
  for (const d of DV) if (d.key.toLowerCase().includes(t)) { hits.push(["box", d, d.key, ROLE[d.k]]); if (hits.length > 24) break; }
  res.innerHTML = hits.map(([k, it, a, b], i) => `<button data-i="${i}"><span>${esc(a)}</span><small>${esc(b)}</small></button>`).join("") || `<button><small>مفيش نتايج</small></button>`;
  res.style.display = "block";
  res.querySelectorAll("[data-i]").forEach((el) => el.onclick = () => { const [k, it] = hits[+el.dataset.i]; res.style.display = "none"; q.blur(); goTo(it); open({ kind: k, item: it }); });
};
q.onblur = () => setTimeout(() => (res.style.display = "none"), 200);

// ---------- controls ----------
const xsel = document.getElementById("xsel");
Object.keys(D.colors).forEach((x) => { const o = document.createElement("option"); o.value = o.textContent = x; xsel.appendChild(o); });
xsel.onchange = () => { onlyX = xsel.value; const z = xLabels[onlyX]; if (z) { view.cx = z.c[0]; view.cy = z.c[1]; view.k = clampK(W / 4000); } draw(); };
const setMode = (m) => { mode = m; for (const k of ["status", "install", "x"]) document.getElementById("m-" + k).classList.toggle("on", m === k); draw(); };
document.getElementById("theme").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
document.getElementById("m-status").onclick = () => setMode("status");
document.getElementById("m-install").onclick = () => setMode("install");
document.getElementById("m-x").onclick = () => setMode("x");
document.getElementById("zin").onclick = () => zoomAt(1.6, W / 2, H / 2);
document.getElementById("zout").onclick = () => zoomAt(1 / 1.6, W / 2, H / 2);
document.getElementById("fit").onclick = fit;
document.querySelectorAll("[data-tab]").forEach((el) => el.onclick = () => setTab(el.dataset.tab));

function toast(t, ms = 3500) { const el = document.getElementById("toast"); el.textContent = t; el.style.display = "block"; clearTimeout(toast.t); toast.t = setTimeout(() => (el.style.display = "none"), ms); }


// ---------- walking navigation (offline) ----------
// Building outlines are walls; streets and gaps are walkable. Units: 0.1 m, y = north.
const WALLS = [...D.outlines.map(([, f]) => f), ...D.footprints];
const CELL = 15, MARGIN = 2500, SNAP = 400;
let nav = null, pickStart = null, lastRoute = 0;
function buildGrid(a, b) {
  const x0 = Math.min(a[0], b[0]) - MARGIN, y0 = Math.min(a[1], b[1]) - MARGIN;
  const w = Math.ceil((Math.abs(a[0] - b[0]) + 2 * MARGIN) / CELL), h = Math.ceil((Math.abs(a[1] - b[1]) + 2 * MARGIN) / CELL);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#000"; g.beginPath();
  for (const f of WALLS) { for (let i = 0; i < f.length; i += 2) { const px = (f[i] - x0) / CELL, py = (f[i + 1] - y0) / CELL; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); }
  g.fill("nonzero");
  const data = g.getImageData(0, 0, w, h).data, blocked = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) blocked[i] = data[i * 4 + 3] > 100 ? 1 : 0;
  return { w, h, x0, y0, blocked };
}
function nearestFree(G, cx, cy) {
  const max = Math.ceil(SNAP / CELL);
  for (let r = 0; r <= max; r++) { let best = null, bd = Infinity;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= G.w || y >= G.h || G.blocked[y * G.w + x]) continue;
      const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = y * G.w + x; } }
    if (best !== null) return best; }
  return null;
}
function astar(G, start, goal) {
  const n = G.w * G.h, cost = new Float32Array(n).fill(Infinity), came = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  const gx = goal % G.w, gy = (goal / G.w) | 0;
  const hh = (i) => { const dx = Math.abs((i % G.w) - gx), dy = Math.abs(((i / G.w) | 0) - gy); return Math.max(dx, dy) + 0.4142 * Math.min(dx, dy); };
  const heap = [[hh(start), start]]; cost[start] = 0;
  const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const steps = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
  while (heap.length) {
    const [, cur] = pop(); if (cur === goal) break; if (done[cur]) continue; done[cur] = 1;
    const cx = cur % G.w, cy = (cur / G.w) | 0;
    for (const [dx, dy, c] of steps) {
      const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= G.w || y >= G.h) continue;
      const nx = y * G.w + x; if (G.blocked[nx]) continue;
      if (dx && dy && (G.blocked[cy * G.w + x] || G.blocked[y * G.w + cx])) continue;
      const nc = cost[cur] + c; if (nc < cost[nx]) { cost[nx] = nc; came[nx] = cur; push([nc + hh(nx), nx]); }
    }
  }
  if (came[goal] === -1 && goal !== start) return null;
  const path = [goal]; while (path[path.length - 1] !== start) path.push(came[path[path.length - 1]]);
  return path.reverse();
}
function clearLine(G, a, b) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2));
  for (let i = 0; i <= n; i++) { const x = Math.floor((a[0] + (b[0] - a[0]) * i / n - G.x0) / CELL), y = Math.floor((a[1] + (b[1] - a[1]) * i / n - G.y0) / CELL); if (G.blocked[y * G.w + x]) return false; }
  return true;
}
function walkPath(a, b) {
  const G = buildGrid(a, b), cell = (p) => [Math.floor((p[0] - G.x0) / CELL), Math.floor((p[1] - G.y0) / CELL)];
  const s = nearestFree(G, ...cell(a)), t = nearestFree(G, ...cell(b)); if (s === null || t === null) return null;
  const cells = astar(G, s, t); if (!cells) return null;
  const pts = cells.map((i) => [G.x0 + ((i % G.w) + 0.5) * CELL, G.y0 + (((i / G.w) | 0) + 0.5) * CELL]);
  const out = [pts[0]]; let i = 0;
  while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !clearLine(G, pts[i], pts[j])) j--; out.push(pts[j]); i = j; }
  return [a, ...out, b];
}
const COMPASS = ["الشمال", "الشمال الشرقي", "الشرق", "الجنوب الشرقي", "الجنوب", "الجنوب الغربي", "الغرب", "الشمال الغربي"];
const hdg = (a, b) => (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360;
const turnOf = (h1, h2) => ((h2 - h1 + 540) % 360) - 180;
const r5 = (m) => Math.max(5, Math.round(m / 5) * 5);
function navSteps(path, dest) {
  let legs = [];
  for (let i = 1; i < path.length; i++) { const m = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) / 10; if (m >= 0.5) legs.push({ m, h: hdg(path[i - 1], path[i]) }); }
  const merge = (L) => { const o = []; for (const l of L) { const last = o[o.length - 1]; if (last && Math.abs(turnOf(last.h, l.h)) < 30) { last.h = last.m >= l.m ? last.h : l.h; last.m += l.m; } else o.push({ ...l }); } return o; };
  legs = merge(legs);
  for (let ch = true; ch && legs.length > 2;) { ch = false; for (let i = 1; i < legs.length - 1; i++) if (legs[i].m < 10) { legs[i - 1].m += legs[i].m; legs.splice(i, 1); legs = merge(legs); ch = true; break; } }
  const total = legs.reduce((n, l) => n + l.m, 0);
  if (!legs.length || total < 8) return { steps: [`وصلت عند ${dest}`], total };
  let side = null;
  if (legs.length >= 2 && legs[legs.length - 1].m < 15) { side = turnOf(legs[legs.length - 2].h, legs[legs.length - 1].h) > 0 ? "يمينك" : "شمالك"; legs.pop(); }
  const steps = [], comp = (h) => COMPASS[Math.round(h / 45) % 8];
  if (legs.length > 1 && legs[0].m < 10) { steps.push("اطلع للشارع"); legs.shift(); }
  legs.forEach((l, i) => {
    if (i === 0) { steps.push(`امشي ${r5(l.m)} م ناحية ${comp(l.h)}`); return; }
    const t = turnOf(legs[i - 1].h, l.h); steps.push(`${Math.abs(t) > 150 ? "ارجع ورا" : t > 0 ? "لف يمين" : "لف شمال"} وامشي ${r5(l.m)} م`);
  });
  steps.push(side ? `${dest} هيبقى على ${side}` : `وصلت عند ${dest}`);
  return { steps, total };
}
// the walked part of the route: project "me" on the path
function project(path, p) {
  let best = { d: Infinity, i: 0, q: path[0] };
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i], vx = bx - ax, vy = by - ay, L = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - ax) * vx + (p.y - ay) * vy) / L)), q = [ax + vx * t, ay + vy * t], d = Math.hypot(p.x - q[0], p.y - q[1]);
    if (d < best.d) best = { d, i, q };
  }
  return best;
}
function startNav(item, label) {
  closeSheetQuiet(); if (tab !== "map") setTab("map");
  if (!me) {
    if (!pickStart && "geolocation" in navigator) startGps();
    pickStart = { item, label };
    toast("مستني الـ GPS… أو دوس على مكانك على الخريطة", 6000); return;
  }
  const path = walkPath([me.x, me.y], [item.x, item.y]);
  if (!path) { toast("مش لاقي طريق مشي لحد هناك. جرّب تقرّب الخريطة."); return; }
  nav = { item, label, path, follow: true }; lastRoute = Date.now(); document.getElementById("toast").style.display = "none";
  document.body.classList.add("navving"); document.getElementById("nav").classList.add("show");
  document.getElementById("nav-follow").classList.add("on");
  const xs = path.map((p) => p[0]), ys = path.map((p) => p[1]);
  view.cx = (Math.min(...xs) + Math.max(...xs)) / 2; view.cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  view.k = clampK(Math.min(W / (Math.max(...xs) - Math.min(...xs) + 800), (H - 260) / (Math.max(...ys) - Math.min(...ys) + 800)));
  navUpdate(true);
}
function navUpdate(first) {
  if (!nav || !me) return;
  const pr = project(nav.path, me);
  if (!me.manual && pr.d > 250 && Date.now() - lastRoute > 5000) { // more than 25 m off the route: find a new one
    const p = walkPath([me.x, me.y], [nav.item.x, nav.item.y]); if (p) { nav.path = p; lastRoute = Date.now(); toast("غيّرت الطريق من مكانك"); return navUpdate(); }
  }
  const rest = [[me.x, me.y], pr.q, ...nav.path.slice(pr.i)];
  const { steps, total } = navSteps(rest, nav.label);
  const left = Math.hypot(me.x - nav.item.x, me.y - nav.item.y) / 10;
  if (!first && (left < 12 || total < 8)) { toast(`🎉 وصلت عند ${nav.label}`, 5000); const it = nav.item; stopNav(); open({ kind: DVH.has(it.h) ? "box" : "building", item: it }); return; }
  document.getElementById("nav-next").textContent = steps[0];
  document.getElementById("nav-meta").textContent = `${nav.label} · فاضل ${Math.round(total)} م · حوالي ${Math.max(1, Math.round(total / 80))} دقيقة مشي${me.manual ? " · مكانك متحدد بإيدك" : ""}`;
  document.getElementById("nav-steps").innerHTML = steps.map((t) => `<li>${esc(t)}</li>`).join("");
  if (nav.follow && !first) { view.cx = me.x; view.cy = me.y; }
  draw();
}
function stopNav() { nav = null; document.getElementById("nav").classList.remove("show", "list"); document.body.classList.remove("navving", "list"); draw(); }
document.getElementById("nav-stop").onclick = stopNav;
document.getElementById("nav-list").onclick = () => { const el = document.getElementById("nav"); el.classList.toggle("list"); document.body.classList.toggle("list", el.classList.contains("list")); };
document.getElementById("nav-follow").onclick = (e) => { if (!nav) return; nav.follow = !nav.follow; e.target.classList.toggle("on", nav.follow); if (nav.follow && me) { view.cx = me.x; view.cy = me.y; view.k = Math.max(view.k, clampK(W / 1200)); draw(); } };
// dragging the map stops following
cv.addEventListener("pointermove", () => { if (nav && nav.follow && drag && moved) { nav.follow = false; document.getElementById("nav-follow").classList.remove("on"); } });

// ---------- GPS ----------
function latLonToUtm(lat, lon, zone) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const phi = lat * Math.PI / 180, lam = lon * Math.PI / 180, lam0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2), T = Math.tan(phi) ** 2, C = ep2 * Math.cos(phi) ** 2, A = Math.cos(phi) * (lam - lam0);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * phi - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * phi)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * phi) - (35 * e2 ** 3 / 3072) * Math.sin(6 * phi));
  const x = k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000;
  let y = k0 * (M + N * Math.tan(phi) * (A ** 2 / 2 + (5 - T + 9 * C + 4 * C ** 2) * A ** 4 / 24 + (61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6 / 720));
  if (!D.north) y += 10000000;
  return [x, y];
}
// ---------- my location: smooth dot, compass arrow that turns as you turn, follow mode ----------
// Drawn on its own layer (#melayer) so it can move every frame without redrawing the whole map.
const mcv = document.getElementById("melayer"), mctx = mcv.getContext("2d");
let watching = null, centred = false, follow = false;
const LOC = { x: null, y: null, fx: null, fy: null, t0: 0, from: null, heading: null, shown: null, compass: false, lastCompass: 0, gpsHeading: null, pulse: 0 };
const angDiff = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;          // shortest turn from a to b, -180..180

function onFix(x, y) {
  // glide from where the dot is now to the new fix, no jumps
  LOC.from = LOC.x == null ? { x, y } : { x: LOC.x, y: LOC.y };
  LOC.fx = x; LOC.fy = y; LOC.t0 = performance.now();
  if (LOC.x == null) { LOC.x = x; LOC.y = y; }
  meLoop();
}
let meRaf = 0;
function meLoop() { if (!meRaf) meRaf = requestAnimationFrame(meStep); }
function meStep(now) {
  meRaf = 0;
  if (!me) { drawMe(); return; }
  let busy = false;
  if (LOC.fx != null && !me.manual) {
    const t = Math.min(1, (now - LOC.t0) / 700), e = 1 - Math.pow(1 - t, 3);
    LOC.x = LOC.from.x + (LOC.fx - LOC.from.x) * e; LOC.y = LOC.from.y + (LOC.fy - LOC.from.y) * e;
    if (t < 1) busy = true;
  } else { LOC.x = me.x; LOC.y = me.y; }
  // the arrow follows the compass quickly, without shaking
  const target = LOC.compass && now - LOC.lastCompass < 3000 ? LOC.heading : LOC.gpsHeading;
  if (target != null) {
    if (LOC.shown == null) LOC.shown = target;
    const d = angDiff(LOC.shown, target);
    LOC.shown = (LOC.shown + d * 0.35 + 360) % 360;
    if (Math.abs(d) > 0.3) busy = true;
  }
  me.heading = LOC.shown;
  if (follow && !nav) {
    const tx = LOC.x - view.cx, ty = LOC.y - view.cy;
    if (Math.hypot(tx, ty) * view.k > 0.8) { view.cx += tx * 0.18; view.cy += ty * 0.18; draw(); busy = true; }
  }
  LOC.pulse = (now / 1800) % 1;
  drawMe();
  if (busy || watching !== null) meLoop();
}
function drawMe() {
  mctx.setTransform(dpr, 0, 0, dpr, 0, 0); mctx.clearRect(0, 0, W, H);
  if (!me || tab !== "map") return;
  const X = sx(LOC.x ?? me.x), Y = sy(LOC.y ?? me.y);
  if (X < -200 || Y < -200 || X > W + 200 || Y > H + 200) return;
  const rgb = me.manual ? "124,58,237" : "37,99,235";
  if (!me.manual) {
    // how sure the GPS is
    const acc = Math.max(16, (me.acc || 5) * 10 * view.k);
    mctx.beginPath(); mctx.arc(X, Y, acc, 0, 7); mctx.fillStyle = `rgba(${rgb},.09)`; mctx.fill();
    mctx.lineWidth = 1; mctx.strokeStyle = `rgba(${rgb},.30)`; mctx.stroke();
    // the beam: where the phone points
    if (LOC.shown != null) {
      const a = (LOC.shown - 90) * Math.PI / 180, spread = 0.5, R = 70;
      const g = mctx.createRadialGradient(X, Y, 6, X, Y, R);
      g.addColorStop(0, `rgba(${rgb},.55)`); g.addColorStop(1, `rgba(${rgb},0)`);
      mctx.beginPath(); mctx.moveTo(X, Y); mctx.arc(X, Y, R, a - spread, a + spread); mctx.closePath(); mctx.fillStyle = g; mctx.fill();
    }
    const p = LOC.pulse;
    mctx.beginPath(); mctx.arc(X, Y, 12 + p * 18, 0, 7); mctx.fillStyle = `rgba(${rgb},${0.22 * (1 - p)})`; mctx.fill();
  }
  mctx.save(); mctx.shadowColor = "rgba(15,23,42,.35)"; mctx.shadowBlur = 8; mctx.shadowOffsetY = 2;
  mctx.beginPath(); mctx.arc(X, Y, 12, 0, 7); mctx.fillStyle = "#fff"; mctx.fill(); mctx.restore();
  mctx.beginPath(); mctx.arc(X, Y, 9, 0, 7); mctx.fillStyle = `rgb(${rgb})`; mctx.fill();
  if (LOC.shown != null && !me.manual) {   // white arrow inside the dot
    mctx.save(); mctx.translate(X, Y); mctx.rotate(LOC.shown * Math.PI / 180);
    mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(4.5, 4); mctx.lineTo(0, 2); mctx.lineTo(-4.5, 4); mctx.closePath(); mctx.fillStyle = "#fff"; mctx.fill();
    mctx.restore();
  }
}

// compass: Android Chrome gives an absolute heading, iPhone a webkitCompassHeading
function onOrient(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === "number") h = e.webkitCompassHeading;
  else if (e.absolute && typeof e.alpha === "number") h = 360 - e.alpha;
  if (h == null || !Number.isFinite(h)) return;
  const so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  h = (h + so + 360) % 360;
  LOC.heading = LOC.heading == null ? h : (LOC.heading + angDiff(LOC.heading, h) * 0.7 + 360) % 360;
  LOC.compass = true; LOC.lastCompass = performance.now();
  if (me) meLoop();
}
let compassOn = false;
function startCompass() {
  if (compassOn) return;
  compassOn = true;
  // listen first; the iPhone (and some Chrome builds) also want a yes from the user, asked on this tap
  if ("ondeviceorientationabsolute" in window) addEventListener("deviceorientationabsolute", onOrient, true);
  addEventListener("deviceorientation", onOrient, true);
  try {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function")
      DeviceOrientationEvent.requestPermission().catch(() => {});
  } catch (e) {}
}

function setFollow(on) {
  follow = on;
  document.getElementById("gps").classList.toggle("follow", on);
  if (on && me) meLoop();
}
document.getElementById("tags").onclick = () => {
  SHOW_TAGS = !SHOW_TAGS; tagsBtn(); draw();
  try { localStorage.setItem("ftth-tags", SHOW_TAGS ? "on" : "off"); } catch (e) {}
  toast(SHOW_TAGS ? "المشاكل والملاحظات ظاهرة على الخريطة" : "المشاكل والملاحظات مخفية", 1800);
};
tagsBtn();
document.getElementById("gps").onclick = () => {
  startCompass();
  if (me && !me.manual && watching !== null) {
    if (!follow) { setFollow(true); if (view.k < W / 1500) view.k = clampK(W / 600); toast("بتابعك ✓ — حرّك الخريطة عشان توقف المتابعة"); }
    else { setFollow(false); toast("وقفت المتابعة"); }
    return;
  }
  startGps();
};
function startGps() {
  const btn = document.getElementById("gps");
  startCompass();
  if (watching !== null) return;
  if (!("geolocation" in navigator)) { toast("الموبايل مش بيدعم الـ GPS"); return; }
  btn.classList.add("on"); toast("بدوّر على مكانك…");
  watching = navigator.geolocation.watchPosition((p) => {
    const [E, N] = latLonToUtm(p.coords.latitude, p.coords.longitude, D.zone);
    const x = (E - D.origin[0]) * 10, y = (N - D.origin[1]) * 10;
    if (Number.isFinite(p.coords.heading) && p.coords.speed > 1) LOC.gpsHeading = p.coords.heading;   // walking: the GPS course helps when there is no compass
    me = { x, y, acc: p.coords.accuracy, heading: LOC.shown };
    onFix(x, y);
    const off = Math.hypot(Math.max(-me.x, 0, me.x - D.size[0]), Math.max(-me.y, 0, me.y - D.size[1])) / 10;
    if (off > 1500) toast(`انت على بعد ${(off / 1000).toFixed(1)} كم من الرسمة`);
    else if (pickStart) { const d = pickStart; pickStart = null; startNav(d.item, d.label); return; }
    else if (!centred && !nav) { centred = true; goTo(me); setFollow(true); }
    if (nav) navUpdate(); else drawMe();
  }, (err) => {
    watching = null;
    btn.classList.remove("on");
    toast(err.code === 1 ? "اسمح للمتصفح يستخدم الـ Location. لو الملف مفتوح من الموبايل ومش راضي، افتحه من Chrome." : "مش لاقي إشارة GPS. اطلع مكان مفتوح.", 6000);
  }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}

// ---------- sync with the website (the phone app: same address as the website) ----------
// Uses the login of the website on this phone. What changed here goes up, what changed on the website
// comes down; when both changed the same record, the later one wins. Works whenever there is internet.
const SYNC = { state: "off", pending: 0, last: null, error: "", busy: false, timer: 0 };
S.sy = S.sy || { b: {}, i: {}, p: {} };   // the website's time of each record we have
S.pd = S.pd || {};                        // pretest readings changed here: { "X5#3": 1 }
const syncCfg = () => {
  let c = D.sync || null;
  if (!c || !c.url) { try { c = { ...(JSON.parse(localStorage.getItem("ftth-sync-config")) || {}), ...(c || {}) }; } catch (e) {} }
  return c && c.url && c.key ? c : null;
};
const sbKey = (cfg) => { try { return "sb-" + new URL(cfg.url).hostname.split(".")[0] + "-auth-token"; } catch (e) { return ""; } };
function session(cfg) { try { const s = JSON.parse(localStorage.getItem(sbKey(cfg))); return s && s.access_token ? s : null; } catch (e) { return null; } }
async function token(cfg) {
  let s = session(cfg); if (!s) return null;
  if (s.expires_at && s.expires_at * 1000 < Date.now() + 60000 && s.refresh_token) {
    const r = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: cfg.key, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: s.refresh_token }) });
    if (!r.ok) return null;
    const n = await r.json(); s = { ...s, ...n, expires_at: n.expires_at || Math.floor(Date.now() / 1000) + (n.expires_in || 3600) };
    try { localStorage.setItem(sbKey(cfg), JSON.stringify(s)); } catch (e) {}
  }
  return s.access_token;
}
async function api(cfg, tk, path, opt = {}) {
  const r = await fetch(`${cfg.url}${path}`, { ...opt, headers: { apikey: cfg.key, Authorization: "Bearer " + tk, ...(opt.headers || {}) } });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 120)}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const dirtyParts = () => ({
  b: Object.keys(S.b).filter((k) => S.b[k] && S.b[k].t && S.b[k].t !== S.sy.b[k]),
  i: Object.keys(S.i).filter((k) => S.i[k] && S.i[k].t && S.i[k].t !== S.sy.i[k]),
  p: Object.keys(S.pd),
});
function syncPending() { const d = dirtyParts(); return d.b.length + d.i.length + d.p.length + (PH.pending || 0); }
async function drawingId(cfg, tk) {
  if (D.drawing_id) return D.drawing_id;
  if (S.drawingId) return S.drawingId;
  const rows = await api(cfg, tk, `/rest/v1/drawings?select=id&name=eq.${encodeURIComponent(D.title)}`);
  if (rows && rows.length === 1) { S.drawingId = rows[0].id; save(); return S.drawingId; }
  return null;
}
async function syncNow(manual) {
  if (SYNC.busy) return;
  const cfg = syncCfg();
  SYNC.pending = syncPending();
  if (!cfg) { SYNC.state = "nocfg"; return syncUi(manual); }
  if (!navigator.onLine) { SYNC.state = "offline"; return syncUi(manual); }
  SYNC.busy = true; SYNC.state = "busy"; syncUi();
  try {
    const tk = await token(cfg);
    if (!tk) { SYNC.state = "login"; return; }
    const id = await drawingId(cfg, tk);
    if (!id) { SYNC.state = "nodrawing"; return; }
    const q = `drawing_id=eq.${id}`;
    const [cores, inst, pre] = await Promise.all([
      api(cfg, tk, `/rest/v1/core_entries?${q}&select=building_id,status,cores,actual_floors,note,issues,updated_at`),
      api(cfg, tk, `/rest/v1/box_installs?${q}&select=box_key,status,cable_status,cable_actual,note,updated_at`),
      api(cfg, tk, `/rest/v1/pretest_readings?${q}&select=xbox,fiber,power,updated_at`),
    ]);
    // down: the website's copy when it is newer, or when nothing changed here
    const dirty = dirtyParts(), dB = new Set(dirty.b), dI = new Set(dirty.i);
    let down = 0;
    for (const r of cores || []) {
      const mine = S.b[r.building_id];
      if (S.sy.b[r.building_id] === r.updated_at && mine) continue;
      if (dB.has(r.building_id) && mine.t > r.updated_at) continue;
      S.b[r.building_id] = { s: r.status || "not_started", c: r.cores, f: r.actual_floors, n: r.note || "", is: r.issues || [], t: r.updated_at };
      S.sy.b[r.building_id] = r.updated_at; dB.delete(r.building_id); down++;
    }
    for (const r of inst || []) {
      const mine = S.i[r.box_key];
      if (S.sy.i[r.box_key] === r.updated_at && mine) continue;
      if (dI.has(r.box_key) && mine.t > r.updated_at) continue;
      S.i[r.box_key] = { s: r.status, c: r.cable_status, a: r.cable_actual == null ? null : +r.cable_actual, n: r.note || "", t: r.updated_at };
      S.sy.i[r.box_key] = r.updated_at; dI.delete(r.box_key); down++;
    }
    for (const r of pre || []) {
      const k = `${r.xbox}#${r.fiber}`; if (S.pd[k]) continue;
      S.p[r.xbox] = S.p[r.xbox] || {};
      if (r.power == null) delete S.p[r.xbox][r.fiber]; else if (S.p[r.xbox][r.fiber] !== +r.power) { S.p[r.xbox][r.fiber] = +r.power; down++; }
    }
    // up: what changed here
    let up = 0;
    const post = (table, conflict, rows) => rows.length ? api(cfg, tk, `/rest/v1/${table}?on_conflict=${conflict}`, { method: "POST", headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify(rows) }) : Promise.resolve([]);
    const cb = [...dB].filter((k) => S.b[k]).map((k) => { const e = S.b[k], s = e.s || "not_started";
      return { drawing_id: id, building_id: k, opened: s === "done" || s === "duct", status: s, cores: s === "not_started" ? null : s === "no_cores" ? 0 : e.c ?? null, actual_floors: e.f ?? null, note: e.n || "", issues: s === "blocked" ? e.is || [] : [] }; });
    for (const r of (await post("core_entries", "drawing_id,building_id", cb)) || []) { S.b[r.building_id].t = r.updated_at; S.sy.b[r.building_id] = r.updated_at; up++; }
    const ib = [...dI].filter((k) => S.i[k]).map((k) => { const e = S.i[k]; return { drawing_id: id, box_key: k, status: e.s || null, cable_status: e.c || null, cable_actual: e.a ?? null, note: e.n || null }; });
    for (const r of (await post("box_installs", "drawing_id,box_key", ib)) || []) { S.i[r.box_key].t = r.updated_at; S.sy.i[r.box_key] = r.updated_at; up++; }
    const pb = Object.keys(S.pd).map((k) => { const [x, f] = k.split("#"); const v = (S.p[x] || {})[f]; return { drawing_id: id, xbox: x, fiber: +f, power: v == null ? null : v }; });
    if (pb.length) { await post("pretest_readings", "drawing_id,xbox,fiber", pb); up += pb.length; S.pd = {}; }
    save();
    up += await uploadPhotos(cfg, tk, id);
    SYNC.state = "ok"; SYNC.last = new Date(); SYNC.error = "";
    if (down || up) { draw(); badges(); if (tab !== "map") renderPage(); }
    if (manual || down) toast(down || up ? `اتزامن ✓ ${up ? "طلع " + up : ""}${up && down ? " · " : ""}${down ? "نزل " + down : ""}` : "متزامن ✓ مفيش جديد");
  } catch (e) {
    SYNC.state = "error"; SYNC.error = String(e.message || e);
    if (manual) toast("مقدرتش أزامن: " + SYNC.error, 6000);
  } finally {
    SYNC.busy = false; SYNC.pending = syncPending(); syncUi(manual);
  }
}
function syncSoon() { clearTimeout(SYNC.timer); SYNC.pending = syncPending(); syncUi(); SYNC.timer = setTimeout(() => syncNow(false), 2500); }
function syncUi(manual) {
  const el = document.getElementById("sync"); if (!el) return;
  const n = SYNC.pending, st = SYNC.state;
  const [cls, tip] = st === "ok" && !n ? ["ok", "متزامن مع الموقع"] : st === "busy" ? ["busy", "بيزامن…"] : st === "login" ? ["warn", "سجّل دخول على الموقع من الموبايل ده"]
    : st === "nocfg" ? ["off", "افتح الموقع مرة على الموبايل ده عشان التزامن"] : st === "error" ? ["bad", "مشكلة في التزامن"] : st === "nodrawing" ? ["warn", "الرسمة دي مش متسجلة على الموقع"] : ["wait", n ? `${n} مستني نت` : "مستني نت"];
  el.className = "fab sync " + cls; el.title = tip;
  el.querySelector("b").textContent = n ? (n > 99 ? "99+" : n) : "";
  el.querySelector("b").style.display = n ? "" : "none";
  if (manual && (st === "login" || st === "nocfg" || st === "nodrawing")) toast(tip + (st === "login" || st === "nocfg" ? " — هفتحه دلوقتي" : ""), 5000);
  if (manual && (st === "login" || st === "nocfg") && window.FTTH_APP) setTimeout(() => { location.href = "/"; }, 1500);
}
function syncCard() {
  if (!window.FTTH_APP && location.protocol !== "https:") return `<div class="card rv" style="padding:12px 14px;direction:rtl;font-size:13px;color:var(--muted)">التزامن التلقائي مع الموقع شغال في تطبيق FTTH Field بس. هنا انقل بالـ Excel.</div>`;
  const n = syncPending(), st = SYNC.state;
  const text = st === "ok" && !n ? `✓ متزامن${SYNC.last ? " · " + SYNC.last.toLocaleTimeString("ar-EG", { hour: "numeric", minute: "2-digit" }) : ""}` : st === "login" ? "لازم تسجّل دخول على الموقع من الموبايل ده مرة واحدة"
    : st === "nocfg" ? "افتح الموقع مرة واحدة من الموبايل ده" : st === "nodrawing" ? "الرسمة دي مش لاقيها على الموقع" : st === "error" ? "مشكلة: " + esc(SYNC.error) : `${n} تسجيل مستني نت`;
  return `<div class="card rc"><div class="rc-h"><b>☁️ التزامن مع الموقع</b><span style="font-size:13px;color:var(--muted)">${text}</span></div>
    <div style="padding:0 12px 12px"><button class="btn blue" id="sync-now">زامن دلوقتي</button></div></div>`;
}
addEventListener("online", () => syncNow(false));
document.addEventListener("visibilitychange", () => { if (!document.hidden) syncNow(false); });
setInterval(() => { if (navigator.onLine && syncPending()) syncNow(false); }, 60000);

// ---------- photos: taken here, kept on the phone, sent to the website with the sync ----------
const PH = { db: null, pending: 0, urls: new Map() };
function phDb() {
  return PH.db || (PH.db = new Promise((ok, bad) => { const r = indexedDB.open("ftth-photos", 1);
    r.onupgradeneeded = () => { const st = r.result.createObjectStore("photos", { keyPath: "id" }); st.createIndex("item", ["dk", "item"]); };
    r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); }));
}
async function phTx(mode, fn) { const db = await phDb(); return new Promise((ok, bad) => { const t = db.transaction("photos", mode), r = fn(t.objectStore("photos")); t.oncomplete = () => ok(r && r.result); t.onerror = () => bad(t.error); }); }
const photosOf = (item) => phTx("readonly", (s) => s.index("item").getAll([D.key, item]));
async function phCount() { try { const all = await phTx("readonly", (s) => s.getAll()); PH.pending = all.filter((p) => p.dk === D.key && !p.up).length; } catch (e) { PH.pending = 0; } }
async function shrinkPhoto(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.78));
}
async function addPhoto(item, file) {
  const blob = await shrinkPhoto(file);
  const at = me && !me.manual ? (() => { const g = utmToLatLon(LOC.x ?? me.x, LOC.y ?? me.y); return g; })() : null;
  await phTx("readwrite", (s) => s.put({ id: (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random(), dk: D.key, item, blob, taken: new Date().toISOString(), lat: at ? at[0] : null, lon: at ? at[1] : null, up: false }));
  await phCount(); syncSoon();
}
async function uploadPhotos(cfg, tk, id) {
  let n = 0; const all = (await phTx("readonly", (s) => s.getAll())).filter((p) => p.dk === D.key && !p.up);
  for (const p of all) {
    const path = `${id}/${p.item.replace(/[^\w.-]/g, "_")}/${p.id}.jpg`;
    const r = await fetch(`${cfg.url}/storage/v1/object/photos/${path}`, { method: "POST", headers: { apikey: cfg.key, Authorization: "Bearer " + tk, "Content-Type": "image/jpeg", "x-upsert": "true" }, body: p.blob });
    if (!r.ok) throw new Error("photo " + r.status);
    await api(cfg, tk, "/rest/v1/building_photos?on_conflict=client_id", { method: "POST", headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates" },
      body: JSON.stringify([{ drawing_id: id, building_id: p.item, path, taken_at: p.taken, lat: p.lat, lon: p.lon, client_id: p.id }]) });
    p.up = true; await phTx("readwrite", (s) => s.put(p)); n++;
  }
  await phCount(); return n;
}
async function photoBlock(el, item) {
  // thumbnails + a button that opens the camera
  const list = await photosOf(item).catch(() => []);
  for (const u of PH.urls.values()) URL.revokeObjectURL(u); PH.urls.clear();
  el.innerHTML = `<div class="sec"><span>📷 الصور (${list.length})</span><span>${list.filter((p) => !p.up).length ? "مستنية تترفع" : list.length ? "على الموقع ✓" : ""}</span></div>
    <div class="phs">${list.map((p) => { const u = URL.createObjectURL(p.blob); PH.urls.set(p.id, u); return `<button class="ph-t" data-ph="${p.id}" style="background-image:url(${u})">${p.up ? "" : "<i>⏳</i>"}</button>`; }).join("")}
    <label class="ph-add">＋<input type="file" accept="image/*" capture="environment" hidden></label></div>`;
  el.querySelector("input").onchange = async (ev) => { const f = ev.target.files[0]; if (!f) return; toast("بحفظ الصورة…"); try { await addPhoto(item, f); toast("اتحفظت الصورة ✓"); } catch (e) { toast("مقدرتش أحفظ الصورة"); } photoBlock(el, item); };
  el.querySelectorAll("[data-ph]").forEach((b) => b.onclick = () => {
    const p = list.find((q) => q.id === b.dataset.ph), v = document.createElement("div"); v.className = "ph-view";
    v.innerHTML = `<img src="${PH.urls.get(p.id)}"><div class="ph-cap">${new Date(p.taken).toLocaleString("ar-EG")}${p.up ? " · على الموقع ✓" : " · مستنية تترفع"}</div><button class="ph-del">🗑 مسح</button>`;
    v.onclick = (ev) => { if (ev.target.classList.contains("ph-del")) { if (!confirm("أمسح الصورة؟" + (p.up ? " (هتفضل على الموقع)" : ""))) return; phTx("readwrite", (s) => s.delete(p.id)).then(() => { phCount(); photoBlock(el, item); }); } v.remove(); };
    document.body.appendChild(v);
  });
}
// map units (0.1 m from the drawing origin) -> latitude / longitude, for the photo's place
function utmToLatLon(mx, my) {
  const E = mx / 10 + D.origin[0], N = my / 10 + D.origin[1] - (D.north === false ? 10000000 : 0);
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2), lon0 = ((D.zone - 1) * 6 - 180 + 3) * Math.PI / 180;
  const M = N / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64)), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu);
  const C1 = ep2 * Math.cos(p1) ** 2, T1 = Math.tan(p1) ** 2, N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5, Dd = (E - 500000) / (N1 * k0);
  const lat = p1 - (N1 * Math.tan(p1) / R1) * (Dd * Dd / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * Dd ** 4 / 24);
  const lon = lon0 + (Dd - (1 + 2 * T1 + C1) * Dd ** 3 / 6) / Math.cos(p1);
  return [+(lat * 180 / Math.PI).toFixed(7), +(lon * 180 / Math.PI).toFixed(7)];
}

// ---------- receipt walk: the review list, nearest first, one by one ----------
S.ok = S.ok || {};   // checked by you: { "<kind>:<key>:<text>": time of the record when you checked it }
const rvKey = (it) => `${it.kind}:${it.kind === "box" ? it.item.key : it.item.id}:${it.text}`;
const recT = (it) => (it.kind === "box" ? (S.i[it.item.key] || {}).t : (S.b[it.item.id] || {}).t) || "";
let walk = null;
function startWalk() {
  let list = reviewList().filter((it) => S.ok[rvKey(it)] !== recT(it));
  if (!list.length) { toast("مفيش حاجة محتاجة مراجعة ✓"); return; }
  // nearest next, starting from where you stand (or the first problem)
  const order = []; let cur = me ? { x: LOC.x ?? me.x, y: LOC.y ?? me.y } : list[0].item;
  while (list.length) { let k = 0, best = Infinity; list.forEach((it, i) => { const d = Math.hypot(it.item.x - cur.x, it.item.y - cur.y); if (d < best) { best = d; k = i; } }); const [it] = list.splice(k, 1); order.push(it); cur = it.item; }
  walk = { list: order, i: 0 }; setTab("map"); walkShow();
}
function walkShow() {
  const bar = document.getElementById("walk");
  if (!walk || walk.i >= walk.list.length) { bar.classList.remove("show"); if (walk) toast("خلصت الجولة ✓"); walk = null; return; }
  const it = walk.list[walk.i], d = me ? Math.round(Math.hypot(it.item.x - (LOC.x ?? me.x), it.item.y - (LOC.y ?? me.y)) / 10) : null;
  bar.innerHTML = `<div class="w-top"><b>🚶 جولة الاستلام ${walk.i + 1} / ${walk.list.length}</b>${d != null ? `<span>${d} م</span>` : ""}<button class="w-x">✕</button></div>
    <div class="w-it"><i class="${it.sev ? "a" : "r"}"></i><span><b>${esc(it.what)}</b> <small>${esc(it.x)}</small><br>${esc(it.text)}</span></div>
    <div class="w-acts"><button class="w-open">افتح</button><button class="w-go">🧭 ودّيني</button><button class="w-ok">تمام ✓</button><button class="w-skip">التالي ›</button></div>`;
  bar.classList.add("show");
  goTo(it.item);
  selected = it.item; draw();
  bar.querySelector(".w-x").onclick = () => { walk = null; bar.classList.remove("show"); };
  bar.querySelector(".w-open").onclick = () => open({ kind: it.kind, item: it.item });
  bar.querySelector(".w-go").onclick = () => startNav(it.item, it.what);
  bar.querySelector(".w-ok").onclick = () => { S.ok[rvKey(it)] = recT(it); save(); walk.i++; walkShow(); };
  bar.querySelector(".w-skip").onclick = () => { walk.i++; walkShow(); };
}

window.__syncReady = true;
document.getElementById("sync").onclick = () => syncNow(true);

addEventListener("resize", resize);
setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
if (window.FTTH_APP) { const h = document.getElementById("apphome"); h.hidden = false; h.onclick = () => window.FTTH_APP.home(); }
resize(); fit(); badges();
phCount().then(() => { SYNC.pending = syncPending(); syncUi(); syncNow(false); });
