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
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("مش قادر أحفظ على الموبايل"); } };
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
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px"; draw();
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
  if (me) {
    const X = sx(me.x), Y = sy(me.y), acc = Math.max(8, me.acc * 10 * view.k);
    ctx.beginPath(); ctx.arc(X, Y, acc, 0, 7); ctx.fillStyle = "rgba(37,99,235,.12)"; ctx.fill();
    if (me.heading != null) { const a = (me.heading - 90) * Math.PI / 180; ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * 20, Y + Math.sin(a) * 20); ctx.lineTo(X + Math.cos(a + 2.5) * 10, Y + Math.sin(a + 2.5) * 10); ctx.lineTo(X + Math.cos(a - 2.5) * 10, Y + Math.sin(a - 2.5) * 10); ctx.closePath(); ctx.fillStyle = "#2563eb"; ctx.fill(); }
    ctx.beginPath(); ctx.arc(X, Y, 8, 0, 7); ctx.fillStyle = me.manual ? "#7c3aed" : P.me; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = P.halo; ctx.stroke();
  }
  if (selected) {
    const X = sx(selected.x), Y = sy(selected.y);
    ctx.beginPath(); ctx.arc(X, Y, 14, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = P.ink; ctx.stroke();
  }
  legend();
}
setInterval(() => { if (tab === "map" && faulty().length) { blink = !blink; draw(); } }, 600);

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
  if (moved) { view.cx = drag.cx - (e.clientX - drag.x) / view.k; view.cy = drag.cy + (e.clientY - drag.y) / view.k; draw(); }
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
  if (pickStart) { const dest = pickStart; pickStart = null; me = { x: wx(X), y: wy(Y), acc: 3, manual: true }; draw(); startNav(dest.item, dest.label); return; }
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
      S.p[x] = S.p[x] || {}; if (v == null) delete S.p[x][el.dataset.f]; else { S.p[x][el.dataset.f] = v; el.value = v; } S.pt = new Date().toISOString(); save(); refresh(); };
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
  // sheet: { name, rows, widths, hidden?, rtl?, freeze? (rows kept on top, default 1), filter? (default true),
  //          merges?: ["A1:K1"], heights?: {row: pt} }. A cell is a value or [value, style].
  const x = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const col = (i) => { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  // a cell style can also be an object: { f: {b, i, sz, c}, bg: "hex", line: "row" | "head" | "box", h: "center" | "right", wrap }
  const dyn = new Map();
  const sid = (st) => { if (typeof st !== "object") return st; const k = JSON.stringify(st); if (!dyn.has(k)) dyn.set(k, { st, id: 18 + dyn.size }); return dyn.get(k).id; };
  const sheetXml = (sh) => {
    const fz = sh.freeze ?? 1;
    const pane = fz ? `<pane ySplit="${fz}" topLeftCell="A${fz + 1}" activePane="bottomLeft" state="frozen"/>` : "";
    const rows = sh.rows.map((row, r) => `<row r="${r + 1}"${sh.heights && sh.heights[r + 1] ? ` ht="${sh.heights[r + 1]}" customHeight="1"` : ""}>${row.map((cell, c) => {
      if (cell == null) return ""; const [v, st1] = Array.isArray(cell) ? cell : [cell, 0]; const st0 = sid(st1); const ref = col(c) + (r + 1), st = st0 ? ` s="${st0}"` : "";
      if (v === "" || v == null) return st0 ? `<c r="${ref}"${st}/>` : "";
      return typeof v === "number" ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    }).join("")}</row>`).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"${sh.rtl ? ' rightToLeft="1"' : ""}${sh.rtl ? ' showGridLines="0"' : ""}>${pane}</sheetView></sheetViews><cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData>${sh.filter === false ? "" : `<autoFilter ref="A${fz || 1}:${col(sh.widths.length - 1)}${Math.max(sh.rows.length, (fz || 1) + 1)}"/>`}${sh.merges && sh.merges.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : ""}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  };
  const fill = (c) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
  const font = (o) => `<font>${o.b ? "<b/>" : ""}${o.i ? "<i/>" : ""}<sz val="${o.sz || 11}"/>${o.c ? `<color rgb="FF${o.c}"/>` : ""}<name val="Calibri"/></font>`;
  const FONTS = [{}, { b: 1, c: "FFFFFF" }, { c: "94A3B8" }, { b: 1 }, { b: 1, sz: 15, c: "1E3A8A" }, { i: 1, c: "64748B", sz: 10 }, { i: 1, c: "94A3B8" }];
  const FILLS = ["D1FAE5", "FEE2E2", "FEF3C7", "F1F5F9", "1E3A8A", "E0ECFB", "334155", "DBEAFE"];   // fill ids 2..9
  // style id -> [font, fill, border, horizontal]
  const XF = [
    [0, 0, 0, ""],        // 0 plain
    [1, 6, 1, "center"],  // 1 header: white on navy
    [0, 2, 1, "center"],  // 2 green
    [0, 3, 1, "center"],  // 3 red
    [0, 4, 1, "center"],  // 4 amber
    [0, 5, 1, "center"],  // 5 grey
    [2, 0, 1, "center"],  // 6 muted text
    [3, 0, 1, "center"],  // 7 bold
    [3, 7, 1, "right"],   // 8 building row, bold
    [1, 8, 1, "right"],   // 9 dark band
    [3, 9, 1, "center"],  // 10 total, bold on blue
    [4, 0, 0, "right"],   // 11 title
    [5, 0, 0, "right"],   // 12 note
    [0, 7, 1, "center"],  // 13 building row
    [0, 0, 1, "center"],  // 14 table cell
    [0, 0, 1, "right"],   // 15 table text (notes)
    [6, 0, 1, "center"],  // 16 assumed length: grey italic
    [0, 7, 1, "right"],   // 17 building row text
  ];
  const sheetFiles = sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]);   // first: collects the style objects
  const BORDERS = ["", `${["left", "right", "top", "bottom"].map((e) => `<${e} style="thin"><color rgb="FFCBD5E1"/></${e}>`).join("")}`,
    `<left/><right/><top/><bottom style="thin"><color rgb="FFE2E8F0"/></bottom>`, `<left/><right/><top/><bottom style="medium"><color rgb="FFCBD5E1"/></bottom>`];
  for (const { st } of dyn.values()) {
    const fi = FONTS.length; FONTS.push(st.f || {});
    let fl = 0; if (st.bg) { fl = FILLS.length + 2; FILLS.push(st.bg); }
    XF.push([fi, fl, { box: 1, row: 2, head: 3 }[st.line] || 0, st.h || "center"]);
  }
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="${FONTS.length}">${FONTS.map(font).join("")}</fonts>
<fills count="${FILLS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILLS.map(fill).join("")}</fills>
<borders count="${BORDERS.length}">${BORDERS.map((b) => `<border>${b || "<left/><right/><top/><bottom/>"}<diagonal/></border>`).join("")}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${XF.length}">${XF.map(([f, fi, b, h]) => `<xf numFmtId="0" fontId="${f}" fillId="${fi}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1"${h ? ` applyAlignment="1"><alignment horizontal="${h}" vertical="center" wrapText="1"/></xf>` : "/>"}`).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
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
// ---------- the Excel of the site: one sheet per X with everything ----------
// Same layout as the website's "X report": totals, building by building with its boxes under it,
// open problems, pretest, and the X materials (needed / installed / missing). Plus the hidden _sync
// sheet the website reads back.
const ALLX = () => [...new Set(DV.filter(installable).map((d) => d.xb).concat(B.map((b) => b.xb)))].filter((x) => /^X\d+$/.test(x))
  .sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)));
const CORE_STYLE = { done: 2, duct: 13, no_cores: 5, blocked: 3, in_progress: 4 };
const IN_AR = { installed: ["اتركب", 2], problem: ["مشكلة", 3] }, inAr = (v) => IN_AR[v] || ["لسه", 5];
const W11 = [17, 16, 14, 14, 9, 10, 10, 11, 11, 9, 44];

function xStats(x) {
  const bl = B.filter((b) => b.xb === x), bx = DV.filter((d) => installable(d) && d.xb === x);
  const done = bl.filter((b) => ["done", "duct"].includes(statusOf(b.id)));
  const noC = bl.filter((b) => statusOf(b.id) === "no_cores").length;
  const cabled = bx.filter((d) => (S.i[d.key] || {}).c === "installed");
  const used = (d) => { const a = (S.i[d.key] || {}).a; return a != null ? +a : design(d) || 0; };
  const ps = PT[x] ? ptSum(x) : null;
  return {
    bl, bx, buildings: bl.length, coresDone: done.length, needCores: bl.length - noC, cores: done.reduce((n, b) => n + ((S.b[b.id] || {}).c || 0), 0),
    boxes: bx.length, boxIn: bx.filter((d) => (S.i[d.key] || {}).s === "installed").length, cableIn: cabled.length,
    designDone: cabled.reduce((n, d) => n + (design(d) || 0), 0), actual: cabled.reduce((n, d) => n + used(d), 0),
    left: bx.reduce((n, d) => n + (design(d) || 0), 0) - cabled.reduce((n, d) => n + (design(d) || 0), 0),
    problems: bx.filter((d) => [(S.i[d.key] || {}).s, (S.i[d.key] || {}).c].includes("problem")).length + bl.filter((b) => statusOf(b.id) === "blocked").length,
    pretest: ps ? ST[ps.st][0] : "—", ptStyle: ps ? { pass: 2, fail: 3, part: 4 }[ps.st] || 5 : 14,
  };
}
const TOT_HEAD = ["X", "العماير", "الكور خلصت", "فتحات الكور", "البوكسات اتركبت", "الكابلات اتركبت", "متر الرسمة (للي اتركب)", "المتر الفعلي", "الفرق (م)", "المتبقي من الرسمة (م)", "مشاكل · Pretest"];
const totRow = (x, t, st = 14) => [[x, st === 14 ? 7 : st], [t.buildings, st], [`${t.coresDone} / ${t.needCores}  (${pct(t.coresDone, t.needCores)}%)`, st], [t.cores, st],
  [`${t.boxIn} / ${t.boxes}  (${pct(t.boxIn, t.boxes)}%)`, st], [`${t.cableIn} / ${t.boxes}  (${pct(t.cableIn, t.boxes)}%)`, st],
  [Math.round(t.designDone), st], [Math.round(t.actual), st], [Math.round(t.actual - t.designDone), st], [Math.round(t.left), st],
  [t.problems ? `${t.problems} مشكلة · Pretest ${t.pretest}` : `Pretest ${t.pretest}`, t.problems ? 3 : t.ptStyle ?? st]];

function xSheet(x) {
  const t = xStats(x), rows = [], merges = [], heights = {};
  const band = (text, style = 9) => { rows.push([[text, style], ...Array(10).fill(["", style])]); merges.push(`A${rows.length}:K${rows.length}`); heights[rows.length] = 22; };
  const head = (names) => { rows.push(names.map((n) => [n, 1])); heights[rows.length] = 32; };
  rows.push([[`تقرير ${x} — الكور والبوكسات والكابلات والماتريال`, 11]]); merges.push("A1:K1"); heights[1] = 24;
  rows.push([[`${D.title} · ${new Date().toISOString().slice(0, 10)} · من الموبايل`, 12]]); merges.push("A2:K2");
  rows.push([]);
  band("الملخص", 1); head(TOT_HEAD); rows.push(totRow(x, t)); rows.push([]);
  head(["العمارة / البوكس", "الاسم / الدور", "النوع", "حالة الكور", "فتحات الكور", "البوكس", "الكابل", "كابل الرسمة (م)", "الكابل الفعلي (م)", "الفرق (م)", "ملاحظات / المشاكل"]);
  band(`${x}  ·  ${t.buildings} عمارة  ·  الكور ${t.coresDone}/${t.needCores}  ·  بوكسات ${t.boxIn}/${t.boxes}  ·  كابلات ${t.cableIn}/${t.boxes}  ·  فعلي ${Math.round(t.actual)} م من ${Math.round(t.designDone)} م رسمة`);
  const boxLine = (d) => {
    const i = S.i[d.key] || {}, dl = design(d), assumed = i.c === "installed" && i.a == null;
    const act = i.c === "installed" ? (i.a ?? dl) : i.a, diff = i.a != null && dl != null ? i.a - dl : null;
    rows.push([["   " + d.n, 15], [d.fl || "", 15], [d.kind || ROLE[d.k], 14], ["", 14], ["", 14], inAr(i.s), inAr(i.c), [dl ?? "", 14],
      [act ?? "", assumed ? 16 : 14], [diff || "", diff ? 4 : 14], [i.n || "", 15]]);
  };
  const first = (b) => ((boxesOf.get(b.h) || []).filter(installable).map((d) => d.n).sort((p, q) => p.localeCompare(q, "en", { numeric: true }))[0]) || "~";
  const placed = new Set();
  for (const b of [...t.bl].sort((p, q) => first(p).localeCompare(first(q), "en", { numeric: true }))) {
    const own = (boxesOf.get(b.h) || []).filter(installable).sort((p, q) => p.n.localeCompare(q.n, "en", { numeric: true }));
    own.forEach((d) => placed.add(d.key));
    const e = S.b[b.id] || {}, st = statusOf(b.id), cab = own.filter((d) => (S.i[d.key] || {}).c === "installed");
    const bin = own.filter((d) => (S.i[d.key] || {}).s === "installed").length;
    const dsum = own.reduce((n, d) => n + (design(d) || 0), 0), used = cab.reduce((n, d) => n + ((S.i[d.key].a ?? design(d)) || 0), 0);
    const dDone = cab.reduce((n, d) => n + (design(d) || 0), 0);
    const part = (n) => (!own.length ? 13 : n === own.length ? 2 : n ? 4 : 13);
    rows.push([[b.id, 8], [b.name || "", 17], [[b.fl ? b.fl + " أدوار" : "", b.users ? "PON " + b.users : ""].filter(Boolean).join(" · "), 13],
      [SA[st] || st, CORE_STYLE[st] || 13], [["done", "duct"].includes(st) ? (e.c ?? "") : "", 8], [own.length ? `${bin} / ${own.length}` : "—", part(bin)],
      [own.length ? `${cab.length} / ${own.length}` : "—", part(cab.length)], [dsum || "", 13], [used || "", 13], [cab.length ? used - dDone || "" : "", 13],
      [[st === "blocked" ? "مشكلة" : "", e.n || ""].filter(Boolean).join(" · "), st === "blocked" ? 3 : 17]]);
    own.forEach(boxLine);
  }
  const rest = t.bx.filter((d) => !placed.has(d.key));
  if (rest.length) { band("هابات وكلوجرات وبوكسات برا العماير", 5); rest.forEach(boxLine); }

  // open problems
  const probs = [];
  for (const b of t.bl) if (statusOf(b.id) === "blocked") probs.push([b.id, "عمارة", (S.b[b.id] || {}).n || "—"]);
  for (const d of t.bx) { const i = S.i[d.key] || {}; if (i.s === "problem") probs.push([d.n, "بوكس", i.n || "—"]); if (i.c === "problem") probs.push([d.n, "كابل", i.n || "—"]); }
  rows.push([]); band(`المشاكل المفتوحة (${probs.length})`, 9);
  if (probs.length) { head(["العنصر", "النوع", "", "", "", "", "", "", "", "", "التفاصيل / السبب"]); for (const [a, k, n] of probs) rows.push([[a, 14], [k, 3], ...Array(8).fill(["", 14]), [n, 15]]); }
  else rows.push([["مفيش مشاكل مفتوحة ✓", 7]]);

  // pretest
  if (PT[x] && Object.keys(S.p[x] || {}).length) {
    rows.push([]); band(`Pretest  (ناجح = ${PASS_MIN} أو أكتر)`, 1); head(["Fiber", "Port · Hub", "Links", "القراءة", "النتيجة", "", "", "", "", "", ""]);
    const need = required(x), r = S.p[x] || {};
    for (let f = 1; f <= 24; f++) {
      const v = r[f], pl = fplan(f); if (v == null && !need.includes(f)) continue;
      const res = v == null ? ["لسه", 4] : v >= PASS_MIN ? ["Pass", 2] : ["Fail", 3];
      rows.push([["F" + f, 14], [pl.port ? `P${pl.port} · H${pl.hub}` : "Spare", 14], [pl.links.replace("–", "-"), 14], [v ?? "", 14], res]);
    }
  }

  // materials of this X
  const mat = new Map(), add = (k, done, bad) => { const m = mat.get(k) || { need: 0, done: 0, bad: 0 }; m.need++; m.done += done; m.bad += bad; mat.set(k, m); };
  for (const d of t.bx) {
    const i = S.i[d.key] || {};
    add("📦 " + (d.kind || ROLE[d.k]), i.s === "installed", i.s === "problem");
    const dl = design(d); if (dl) add(`🔌 كابل ${d.k === "H" ? "QLC 4 core" : "Single-core"} · ${dl} م`, i.c === "installed", i.c === "problem");
  }
  rows.push([]); band("الماتريال — المطلوب من الرسمة واللي اتركب والناقص", 1);
  head(["الصنف", "", "المطلوب", "اتركب", "مشاكل", "الباقي", "الإنجاز", "الحالة", "", "", ""]);
  const keys = [...mat.keys()].sort((a, b) => a.localeCompare(b, "ar", { numeric: true }));
  for (const k of keys) {
    const m = mat.get(k), left = m.need - m.done, word = k.startsWith("🔌") ? "كابل" : "بوكس";
    const st = left <= 0 ? ["تم ✓", 2] : m.done ? [`ناقص ${left} ${word}`, 4] : [`لسه (${m.need} ${word})`, 5];
    rows.push([[k, 15], ["", 15], [m.need, 7], [m.done, 14], [m.bad || "", m.bad ? 3 : 14], [left, 14], [`${pct(m.done, m.need)}%`, 14], st]);
    merges.push(`A${rows.length}:B${rows.length}`);
  }
  rows.push([]); rows.push([["المتر الفعلي = الطول اللي اتكتب في الموقع؛ الكابل اللي اتعلّم «اتركب» من غير طول بيتحسب بطول الرسمة (رمادي).", 12]]); merges.push(`A${rows.length}:K${rows.length}`);
  return { name: x, rows, widths: W11, rtl: true, freeze: 0, filter: false, merges, heights };
}

// ---------- easy-to-read version: big numbers, a row per building, soft colours ----------
const TONE = { green: ["DCFCE7", "166534"], amber: ["FEF3C7", "92400E"], red: ["FEE2E2", "991B1B"], grey: ["F1F5F9", "475569"],
  blue: ["DBEAFE", "1E40AF"], violet: ["EDE9FE", "5B21B6"], none: ["F8FAFC", "1E3A8A"] };
const CORE_TONE = { done: ["خلصت ✓", "green"], duct: ["خلصت بمواسير ✓", "blue"], in_progress: ["شغالة", "amber"], blocked: ["مشكلة", "red"],
  no_cores: ["لا يتم فتح كور", "violet"], not_started: ["لسه", "grey"] };
const fracTone = (a, b) => (!b ? null : a >= b ? "green" : a ? "amber" : "grey");
const SS = {
  title: { f: { b: 1, sz: 20, c: "1E3A8A" }, h: "right" }, sub: { f: { sz: 11, c: "94A3B8" }, h: "right" },
  note: { f: { sz: 11, c: "475569" }, h: "right" },
  head: { f: { b: 1, sz: 12, c: "475569" }, bg: "EEF2F7", line: "head" },
  cell: (stripe, opt = {}) => ({ f: { sz: 12, c: opt.muted ? "475569" : "1F2937", b: opt.b ? 1 : 0 }, bg: stripe ? "F8FAFC" : undefined, line: "row", h: opt.right ? "right" : "center" }),
  tone: (t, sz = 12) => ({ f: { b: 1, sz, c: TONE[t][1] }, bg: TONE[t][0], line: sz === 12 ? "row" : undefined }),
  cardLabel: (t) => ({ f: { b: 1, sz: 11, c: "475569" }, bg: TONE[t][0] }),
  cardSub: (t) => ({ f: { sz: 11, c: "475569" }, bg: TONE[t][0] }),
};
function simpleCards(rows, merges, heights, cards) {
  const r0 = rows.length;
  const line = (k) => cards.flatMap(([label, value, sub, tone]) => { const t = tone || "none";
    const c = k === 0 ? [label, SS.cardLabel(t)] : k === 1 ? [value, SS.tone(t, 22)] : [sub, SS.cardSub(t)]; return [c, ["", c[1]]]; });
  for (let k = 0; k < 3; k++) rows.push(line(k));
  cards.forEach((_, i) => { for (let k = 0; k < 3; k++) { const a = String.fromCharCode(65 + 2 * i), b = String.fromCharCode(66 + 2 * i); merges.push(`${a}${r0 + k + 1}:${b}${r0 + k + 1}`); } });
  heights[r0 + 1] = 22; heights[r0 + 2] = 36; heights[r0 + 3] = 22;
}
function simpleXSheet(x) {
  const t = xStats(x), rows = [], merges = [], heights = {}, W = [18, 10, 18, 10, 12, 12, 13, 46];
  rows.push([[`${x} — ملخص الشغل`, SS.title]]); merges.push("A1:H1"); heights[1] = 34;
  rows.push([[`${D.title} · ${new Date().toISOString().slice(0, 10)} · من الموبايل`, SS.sub]]); merges.push("A2:H2");
  rows.push([]);
  simpleCards(rows, merges, heights, [
    ["الكور", `${t.coresDone} / ${t.needCores}`, `${pct(t.coresDone, t.needCores)}% · ${t.cores} فتحة`, fracTone(t.coresDone, t.needCores)],
    ["البوكسات", `${t.boxIn} / ${t.boxes}`, `${pct(t.boxIn, t.boxes)}%`, fracTone(t.boxIn, t.boxes)],
    ["الكابلات", `${t.cableIn} / ${t.boxes}`, `${Math.round(t.actual)} م فعلي`, fracTone(t.cableIn, t.boxes)],
    ["المشاكل", t.problems, `Pretest: ${t.pretest}`, t.problems ? "red" : "green"],
  ]);
  rows.push([[`متر الكابل: ${Math.round(t.actual)} م فعلي من ${Math.round(t.designDone)} م في الرسمة للي اتركب · المتبقي من الرسمة ${Math.round(t.left)} م`, SS.note]]);
  merges.push(`A${rows.length}:H${rows.length}`);
  rows.push([]);
  rows.push(["العمارة", "الأدوار", "الكور", "فتحات الكور", "البوكسات", "الكابلات", "متر الكابل الفعلي", "ملاحظات"].map((n) => [n, SS.head])); heights[rows.length] = 30;
  const freeze = rows.length;
  const first = (b) => ((boxesOf.get(b.h) || []).filter(installable).map((d) => d.n).sort((p, q) => p.localeCompare(q, "en", { numeric: true }))[0]) || "~";
  [...t.bl].sort((p, q) => first(p).localeCompare(first(q), "en", { numeric: true })).forEach((b, k) => {
    const own = (boxesOf.get(b.h) || []).filter(installable), e = S.b[b.id] || {}, st = statusOf(b.id);
    const bin = own.filter((d) => (S.i[d.key] || {}).s === "installed").length, cab = own.filter((d) => (S.i[d.key] || {}).c === "installed");
    const used = cab.reduce((n, d) => n + ((S.i[d.key].a ?? design(d)) || 0), 0);
    const bad = own.filter((d) => [(S.i[d.key] || {}).s, (S.i[d.key] || {}).c].includes("problem"));
    const notes = [e.n || "", ...bad.map((d) => `${d.n}: مشكلة${S.i[d.key].n ? " (" + S.i[d.key].n + ")" : ""}`)].filter(Boolean).join(" · ");
    const z = k % 2 === 1, [ct, tn] = CORE_TONE[st] || [st, "grey"], ft = (n) => (own.length ? SS.tone(fracTone(n, own.length)) : SS.cell(z));
    rows.push([[b.id, SS.cell(z, { b: 1 })], [b.fl || "", SS.cell(z)], [ct, SS.tone(tn)], [["done", "duct"].includes(st) ? (e.c ?? "") : "", SS.cell(z)],
      [own.length ? `${bin} / ${own.length}` : "—", ft(bin)], [own.length ? `${cab.length} / ${own.length}` : "—", ft(cab.length)],
      [used || "", SS.cell(z)], [notes, st === "blocked" || bad.length ? SS.tone("red") : SS.cell(z, { right: 1, muted: 1 })]]);
    heights[rows.length] = 24;
  });
  // materials of this X, short
  const mat = new Map(), add = (k, done) => { const m = mat.get(k) || { need: 0, done: 0 }; m.need++; m.done += done; mat.set(k, m); };
  for (const d of t.bx) { const i = S.i[d.key] || {}; add("بوكس " + (d.kind || ROLE[d.k]), i.s === "installed"); const dl = design(d); if (dl) add(`كابل ${d.k === "H" ? "QLC" : "Single-core"} · ${dl} م`, i.c === "installed"); }
  rows.push([]); rows.push([["الماتريال", { f: { b: 1, sz: 15, c: "1E3A8A" }, h: "right" }]]); merges.push(`A${rows.length}:H${rows.length}`); heights[rows.length] = 26;
  rows.push(["الصنف", "", "المطلوب", "اتركب", "الناقص", "الحالة"].map((n) => [n, SS.head])); merges.push(`A${rows.length}:B${rows.length}`);
  [...mat.keys()].sort((a, b) => a.localeCompare(b, "ar", { numeric: true })).forEach((k, i) => {
    const m = mat.get(k), left = m.need - m.done, z = i % 2 === 1, word = k.startsWith("كابل") ? "كابل" : "بوكس";
    rows.push([[k, SS.cell(z, { b: 1, right: 1 })], ["", SS.cell(z)], [m.need, SS.cell(z, { b: 1 })], [m.done, SS.cell(z)], [left || "", SS.cell(z)],
      [left <= 0 ? "تم ✓" : m.done ? `ناقص ${left} ${word}` : "لسه", SS.tone(left <= 0 ? "green" : m.done ? "amber" : "grey")]]);
    merges.push(`A${rows.length}:B${rows.length}`); heights[rows.length] = 22;
  });
  return { name: x, rows, widths: W, rtl: true, freeze: 0, filter: false, merges, heights, _freeze: freeze };
}
function simpleSummary(xs) {
  const rows = [], merges = [], heights = {}, W = [12, 16, 12, 16, 16, 16, 12, 16];
  rows.push([["كل الـ X — ملخص الشغل", SS.title]]); merges.push("A1:H1"); heights[1] = 34;
  rows.push([[`${D.title} · ${new Date().toISOString().slice(0, 10)} · من الموبايل`, SS.sub]]); merges.push("A2:H2"); rows.push([]);
  const all = xs.map((x) => [x, xStats(x)]), sum = (k) => all.reduce((n, [, t]) => n + t[k], 0);
  simpleCards(rows, merges, heights, [
    ["الكور", `${sum("coresDone")} / ${sum("needCores")}`, `${pct(sum("coresDone"), sum("needCores"))}%`, fracTone(sum("coresDone"), sum("needCores"))],
    ["البوكسات", `${sum("boxIn")} / ${sum("boxes")}`, `${pct(sum("boxIn"), sum("boxes"))}%`, fracTone(sum("boxIn"), sum("boxes"))],
    ["الكابلات", `${sum("cableIn")} / ${sum("boxes")}`, `${Math.round(sum("actual"))} م فعلي`, fracTone(sum("cableIn"), sum("boxes"))],
    ["المشاكل", sum("problems"), "", sum("problems") ? "red" : "green"],
  ]);
  rows.push([]);
  rows.push(["X", "الكور", "نسبة الكور", "البوكسات", "الكابلات", "متر الكابل الفعلي", "المشاكل", "Pretest"].map((n) => [n, SS.head])); heights[rows.length] = 30;
  all.forEach(([x, t], k) => { const z = k % 2 === 1;
    rows.push([[x, SS.cell(z, { b: 1 })], [`${t.coresDone} / ${t.needCores}`, SS.tone(fracTone(t.coresDone, t.needCores) || "grey")], [`${pct(t.coresDone, t.needCores)}%`, SS.cell(z)],
      [`${t.boxIn} / ${t.boxes}`, SS.tone(fracTone(t.boxIn, t.boxes) || "grey")], [`${t.cableIn} / ${t.boxes}`, SS.tone(fracTone(t.cableIn, t.boxes) || "grey")],
      [Math.round(t.actual), SS.cell(z)], [t.problems || "", t.problems ? SS.tone("red") : SS.cell(z)], [t.pretest, SS.cell(z)]]);
    heights[rows.length] = 24; });
  return { name: "الملخص", rows, widths: W, rtl: true, freeze: 0, filter: false, merges, heights };
}

// ---------- the team's X sheet (X17_TE format): a row per box, design vs actual cable ----------
function teType(kind, ports) {
  const k = String(kind || "").toLowerCase(), n = String(ports || 8).trim() || "8", m = /(\d):(\d)/.exec(k);
  if (k.startsWith("hub")) return "HW-Hubbox";
  if (k.startsWith("closure")) { let [a, b] = m ? [m[1], m[2]] : ["5", "5"]; if (a === "7" && b === "3") [a, b] = ["3", "7"]; return `Full FastConnect closure（${a}0：${b}0）`; }
  if (k.startsWith("end")) return `HW-QuickODN-FAT(${n}C Endbox)`;
  const sp = /(\d+:\d+)/.exec(k); return `HW-QuickODN-FAT(${n}C Subbox${sp ? " " + sp[1] : ""})`;
}
const netKey = (name) => { const m = /^H(\d+)(?:L(\d+)(?:(C)|B(\d+))?)?$/i.exec(name || ""); return m ? [+m[1], +(m[2] || 0), m[2] && !m[3] ? 1 : 0, +(m[4] || 0)] : [1e9, 0, 0, 0]; };
function teSheet(x) {
  const HEAD = { f: { b: 1 }, bg: "BDD6EE", line: "box" };
  const rows = [["HUB", "FAT Name", "building id", "Design no. of floors", "FAT Type AS dis", "design cables", "actual cables", "Notes"].map((h) => [h, HEAD]),
    [[`البيانات الخاصه ب ${x}`, HEAD], ...Array(7).fill(["", HEAD])]];
  const boxes = DV.filter((d) => installable(d) && d.xb === x).sort((a, b) => { const p = netKey(a.n), q = netKey(b.n); for (let i = 0; i < 4; i++) if (p[i] !== q[i]) return p[i] - q[i]; return a.n.localeCompare(b.n); });
  let hubNo = -1, last = null, ds = 0, as = 0; const heights = { 1: 26, 2: 26 };
  for (const d of boxes) {
    const hub = (/^H\d+/i.exec(d.n) || [d.n])[0]; if (hub !== last) { hubNo++; last = hub; }
    const i = S.i[d.key] || {}, dl = design(d), act = i.a != null ? +i.a : i.c === "installed" ? dl : null;
    const notes = [i.s === "problem" ? "البوكس فيه مشكلة" : "", i.c === "problem" ? "الكابل فيه مشكلة" : "", i.n || ""].filter(Boolean).join(" · ");
    const bg = hubNo % 2 ? "F3F7FC" : undefined, cs = (o = {}) => ({ f: { b: o.b ? 1 : 0 }, bg: o.bg || bg, line: "row", h: o.h || "center" });
    rows.push([[hub, cs()], [d.n, cs({ b: d.n === hub })], [(byH.get(d.bl) || {}).id || "", cs()], [d.fl || "", cs()], [teType(d.kind || ROLE[d.k], d.ports), cs()],
      [dl ?? "", cs()], [act ?? "", cs(act != null && dl != null && act !== dl ? { bg: "FFF2CC" } : {})],
      [notes, cs({ h: "right", bg: i.s === "problem" || i.c === "problem" ? "FCE4E4" : undefined })]]);
    heights[rows.length] = 22; ds += dl || 0; as += act || 0;
  }
  const T = { f: { b: 1 }, bg: "BDD6EE", line: "box" };
  rows.push(["", "", "", "", ["Total", T], [ds, T], [as, T], ""]); heights[rows.length] = 24;
  return { name: x, rows, widths: [7, 12, 15, 12, 36, 12, 12, 40], freeze: 2, filter: false, merges: ["A2:H2"], heights };
}

function exportProgress(style = "detailed") {
  try {
    const xs = onlyX ? [onlyX] : ALLX();
    if (!xs.length) { toast("مفيش X في الرسمة"); return; }
    const sheets = [];
    if (style === "simple") {
      for (const x of xs) sheets.push(teSheet(x));
    } else if (xs.length > 1) {
      const rows = [[["تقرير كل الـ X — الملخص", 11]], [[`${D.title} · ${new Date().toISOString().slice(0, 10)} · من الموبايل`, 12]], [], TOT_HEAD.map((n) => [n, 1])];
      const tot = { buildings: 0, coresDone: 0, needCores: 0, cores: 0, boxes: 0, boxIn: 0, cableIn: 0, designDone: 0, actual: 0, left: 0, problems: 0, pretest: "", ptStyle: 10 };
      for (const x of xs) { const t = xStats(x); rows.push(totRow(x, t)); for (const k of Object.keys(tot)) if (typeof t[k] === "number" && k !== "ptStyle") tot[k] += t[k]; }
      rows.push(totRow("الإجمالي", tot, 10));
      sheets.push({ name: "الملخص", rows, widths: W11, rtl: true, freeze: 4, filter: false, merges: ["A1:K1", "A2:K2"], heights: { 1: 24, 4: 32 } });
    }
    if (style !== "simple") for (const x of xs) sheets.push(xSheet(x));
    sheets.push(syncSheet(xs));
    const name = D.title.replace(/\.dxf$/i, "") + "_" + (onlyX || "all_X") + (style === "simple" ? "_TE_" : "_مفصل_") + new Date().toISOString().slice(0, 10) + ".xlsx";
    saveFile(xlsx(sheets), name);
  } catch (e) {
    console.error(e); toast("حصلت مشكلة في عمل الملف: " + (e && e.message ? e.message : e), 6000);
  }
}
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
      <div class="sub" style="margin-top:4px">⬇ تنزيل Excel · ${onlyX ? esc(onlyX) + " لوحدها" : "كل الـ X"}</div>
      <div class="two"><button class="btn blue" id="prog-s">📄 شيت الـ X (بوكس بوكس)</button><button class="btn blue" id="prog">📋 مفصل · كل حاجة</button></div>
      <div class="sub" style="margin-top:6px;line-height:1.7">فيه الكور والكابلات الفعلية واللي في الرسمة والمشاكل. اختار X من فوق عشان تنزّلها لوحدها.<br>ارفعه على الموقع من صفحة <b>Installation</b> ← <b>رفع Excel الموبايل</b> وكل اللي سجلته هيتنقل.</div>
      <button class="btn ghost" id="csv">⬇ تصدير CSV</button>
      <div class="two"><button class="btn ghost" id="bk-out">💾 نسخة من شغلي</button><button class="btn ghost" id="bk-in">📥 رجّع نسخة</button></div>
      ${window.FTTH_APP ? `<button class="btn ghost" id="app-home">📂 الرسومات · إضافة رسمة جديدة</button>` : D.app_url ? `<a class="btn ghost" href="${esc(D.app_url)}" style="display:block;text-align:center;text-decoration:none">📲 افتح تطبيق FTTH (أسرع ويتثبت على الموبايل)</a>` : ""}
      <p style="font-size:12px;color:var(--muted);direction:rtl">كل اللي بتسجله متحفظ على الموبايل ده بس، جوه المتصفح. التصدير بيطلّعه ملف تقدر تبعته أو تفتحه على Excel.</p></div>`;
  page.querySelectorAll("[data-box]").forEach((el) => el.onclick = () => { const d = DVH.get(el.dataset.box); goTo(d); open({ kind: "box", item: d }); });
  page.querySelectorAll("[data-gx]").forEach((el) => el.onclick = () => { onlyX = el.dataset.gx; xsel.value = onlyX; pageSummary(); });
  page.querySelector("#csv").onclick = exportCsv;
  page.querySelector("#prog").onclick = () => exportProgress("detailed");
  page.querySelector("#prog-s").onclick = () => exportProgress("simple");
  page.querySelector("#bk-out").onclick = backupOut;
  page.querySelector("#bk-in").onclick = backupIn;
  const ah = page.querySelector("#app-home"); if (ah) ah.onclick = () => window.FTTH_APP.home();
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
let watching = null, centred = false;
document.getElementById("gps").onclick = () => {
  if (me && !me.manual) { goTo(me, false); return; }
  startGps();
};
function startGps() {
  const btn = document.getElementById("gps");
  if (watching !== null) return;
  if (!("geolocation" in navigator)) { toast("الموبايل مش بيدعم الـ GPS"); return; }
  btn.classList.add("on"); toast("بدوّر على مكانك…");
  watching = navigator.geolocation.watchPosition((p) => {
    const [E, N] = latLonToUtm(p.coords.latitude, p.coords.longitude, D.zone);
    me = { x: (E - D.origin[0]) * 10, y: (N - D.origin[1]) * 10, acc: p.coords.accuracy,
      heading: Number.isFinite(p.coords.heading) && p.coords.speed > 0.5 ? p.coords.heading : (me && me.heading) ?? null };
    const off = Math.hypot(Math.max(-me.x, 0, me.x - D.size[0]), Math.max(-me.y, 0, me.y - D.size[1])) / 10;
    if (off > 1500) toast(`انت على بعد ${(off / 1000).toFixed(1)} كم من الرسمة`);
    else if (pickStart) { const d = pickStart; pickStart = null; startNav(d.item, d.label); return; }
    else if (!centred && !nav) { centred = true; goTo(me); }
    if (nav) navUpdate(); else draw();
  }, (err) => {
    watching = null;
    btn.classList.remove("on");
    toast(err.code === 1 ? "اسمح للمتصفح يستخدم الـ Location. لو الملف مفتوح من الموبايل ومش راضي، افتحه من Chrome." : "مش لاقي إشارة GPS. اطلع مكان مفتوح.", 6000);
  }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
}

addEventListener("resize", resize);
setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
if (window.FTTH_APP) { const h = document.getElementById("apphome"); h.hidden = false; h.onclick = () => window.FTTH_APP.home(); }
resize(); fit(); badges();
