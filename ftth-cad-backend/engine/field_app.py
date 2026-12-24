"""The installable phone app ("FTTH Field") built from the same page as the offline HTML file.

    python -m engine.field_app ../ftth-cad-platform/public/field

writes a small web app (index.html, app.js, sw.js, manifest, icons) that the website serves at
/field/. Opened once in Chrome it can be installed on the phone like any app, then it works with
no internet: drawings are opened from the offline file you download from the website (or shared
to the app from WhatsApp) and kept on the phone, together with everything recorded on site.

The map and the field tools are offline_template.html itself, so the file and the app never drift.
Run this again after changing the template; the version changes and phones offer the update.
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
DATA_LINE = 'const D = JSON.parse(document.getElementById("ftth-data").textContent);'

HOME_CSS = """
  [hidden] { display:none !important; }
  #home { position:fixed; inset:0; z-index:50; background:var(--bg); overflow-y:auto; direction:rtl; display:none;
    padding:0 16px calc(110px + env(safe-area-inset-bottom)); }
  body.at-home #home { display:block; animation:fade .2s ease; }
  body.at-home > :not(#home):not(#upd):not(#toast):not(#busy):not(script) { visibility:hidden; }
  .appbar { position:sticky; top:0; z-index:3; display:flex; align-items:center; gap:12px; margin:0 -16px 6px;
    padding:max(14px, env(safe-area-inset-top)) 16px 12px; background:var(--glass); backdrop-filter:blur(14px); -webkit-backdrop-filter:blur(14px); }
  .appbar img { width:44px; height:44px; border-radius:13px; box-shadow:0 6px 16px rgba(37,99,235,.3); }
  .appbar .ttl { flex:1; min-width:0; } .appbar h1 { margin:0; font-size:21px; letter-spacing:-.01em; } .appbar p { margin:1px 0 0; color:var(--muted); font-size:12.5px; }
  .hth { width:44px; height:44px; border-radius:14px; border:1px solid var(--line); background:var(--card); display:grid; place-items:center; color:var(--ink2); }
  .hcard { background:var(--card); border:1px solid var(--line); border-radius:18px; padding:14px 16px; box-shadow:var(--shadow); margin-top:12px; }
  .hcard h2 { font-size:15px; margin:0 0 4px; } .hcard p { font-size:13px; color:var(--muted); margin:4px 0 0; line-height:1.65; }
  .hwarn { background:var(--amber-soft); border-color:transparent; box-shadow:none; } .hwarn h2 { color:var(--amber-ink); }
  .hbtn { display:flex; align-items:center; justify-content:center; gap:8px; width:100%; border:0; border-radius:14px; padding:13px;
    font-size:15px; font-weight:700; background:var(--blue); color:#fff; margin-top:12px; text-decoration:none; }
  .hbtn.green { background:var(--green); }
  /* the drawing you were on */
  .resume { margin-top:14px; border-radius:22px; padding:18px; color:#fff; position:relative; overflow:hidden;
    background:linear-gradient(135deg, #1e40af 0%, #2563eb 55%, #3b82f6 100%); box-shadow:0 12px 30px rgba(37,99,235,.35); }
  .resume::after { content:""; position:absolute; width:220px; height:220px; border-radius:50%; left:-70px; top:-90px; background:rgba(255,255,255,.08); }
  .resume small.k { font-size:12px; font-weight:700; opacity:.8; }
  .resume h3 { margin:4px 0 2px; font-size:18px; direction:ltr; text-align:right; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .resume .meta { font-size:12.5px; opacity:.8; }
  .stats { display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; margin-top:14px; position:relative; z-index:1; }
  .stat { background:rgba(255,255,255,.14); border-radius:14px; padding:10px; }
  .stat b { display:block; font-size:20px; } .stat span { font-size:11.5px; opacity:.85; }
  .stat .m { height:4px; border-radius:2px; background:rgba(255,255,255,.25); margin-top:6px; overflow:hidden; direction:ltr; }
  .stat .m i { display:block; height:100%; background:#fff; border-radius:2px; }
  .resume .go { position:relative; z-index:1; display:flex; align-items:center; justify-content:center; gap:8px; width:100%; margin-top:14px; border:0;
    border-radius:14px; padding:13px; background:#fff; color:#1d4ed8; font-size:15px; font-weight:800; }
  .sec2 { display:flex; justify-content:space-between; align-items:center; font-size:13px; font-weight:800; color:var(--ink2); margin:22px 4px 10px; }
  .sec2 span:last-child { font-weight:600; color:var(--muted); font-size:12px; }
  /* drawing cards */
  .dw { display:flex; align-items:stretch; background:var(--card); border:1px solid var(--line); border-radius:18px; margin-bottom:10px; box-shadow:var(--shadow); overflow:hidden; }
  .dw.cur { border-color:var(--blue); box-shadow:0 0 0 3px var(--blue-soft), var(--shadow); }
  .dw-main { flex:1; min-width:0; display:flex; gap:12px; align-items:center; border:0; background:none; padding:14px; text-align:right; }
  .dw .ic { width:46px; height:46px; border-radius:14px; background:var(--blue-soft); color:var(--blue); display:grid; place-items:center; flex:none; font-weight:800; font-size:15px; }
  .dw .tx { flex:1; min-width:0; }
  .dw b { display:block; font-size:15px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; direction:ltr; text-align:right; }
  .dw small { display:block; color:var(--muted); font-size:12px; margin-top:2px; }
  .dw .bars { display:flex; gap:6px; margin-top:8px; direction:rtl; }
  .dw .bars span { flex:1; } .dw .bars em { display:block; font-style:normal; font-size:10.5px; color:var(--muted); font-weight:600; margin-bottom:3px; }
  .dw .bars i { display:block; height:5px; border-radius:3px; background:var(--soft); overflow:hidden; direction:ltr; }
  .dw .bars i::before { content:""; display:block; height:100%; width:var(--w); background:var(--c); border-radius:3px; }
  .dw-del { border:0; border-right:1px solid var(--line); background:none; width:50px; color:var(--faint); display:grid; place-items:center; }
  .dw-del:active { color:var(--red); }
  .empty2 { text-align:center; padding:26px 12px 6px; }
  .empty2 .art { width:96px; height:96px; margin:0 auto 12px; border-radius:28px; background:var(--blue-soft); color:var(--blue); display:grid; place-items:center; }
  .empty2 h2 { margin:0; font-size:18px; } .empty2 p { color:var(--muted); font-size:13.5px; line-height:1.7; margin:6px 0 0; }
  .steps { counter-reset:s; list-style:none; padding:0; margin:12px 0 0; text-align:right; }
  .steps li { counter-increment:s; position:relative; padding:8px 40px 8px 0; font-size:13.5px; line-height:1.6; color:var(--ink2); }
  .steps li::before { content:counter(s); position:absolute; right:0; top:7px; width:28px; height:28px; border-radius:50%; background:var(--blue-soft);
    color:var(--blue-ink); font-weight:800; display:grid; place-items:center; font-size:13px; }
  details.help summary { font-weight:700; font-size:14px; cursor:pointer; list-style:none; display:flex; justify-content:space-between; }
  details.help summary::after { content:"⌄"; color:var(--muted); } details.help[open] summary::after { content:"⌃"; }
  .addfab { position:fixed; z-index:4; left:16px; right:16px; bottom:max(16px, env(safe-area-inset-bottom)); display:flex; align-items:center; justify-content:center;
    gap:10px; border-radius:18px; padding:16px; background:var(--blue); color:#fff; font-size:16px; font-weight:800; cursor:pointer;
    box-shadow:0 12px 28px rgba(37,99,235,.4); }
  .addfab:active { transform:scale(.98); }
  .foot { text-align:center; color:var(--faint); font-size:11.5px; margin-top:22px; }
  #h-upd { border:1px solid var(--line, #e2e8f0); background:transparent; color:inherit; font:inherit; border-radius:999px; padding:3px 10px; margin-inline-start:6px; }
  #upd { position:fixed; z-index:99; left:10px; right:10px; top:max(10px, env(safe-area-inset-top)); display:none; align-items:center; gap:10px;
    background:#0f172a; color:#fff; border-radius:16px; padding:10px 12px; direction:rtl; box-shadow:0 8px 24px rgba(15,23,42,.35); font-size:14px; }
  #upd.show { display:flex; } #upd span { flex:1; } #upd button { border:0; border-radius:10px; padding:8px 12px; font-weight:700; background:#22c55e; color:#fff; }
  #upd button.x { background:transparent; color:#94a3b8; padding:8px; }
  #busy { position:fixed; inset:0; z-index:98; background:var(--glass); backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px); display:none;
    place-items:center; font-weight:700; direction:rtl; color:var(--ink); }
  #busy.show { display:grid; }
  .spin { width:34px; height:34px; border-radius:50%; border:3px solid var(--blue-soft); border-top-color:var(--blue); animation:sp .8s linear infinite; margin:0 auto 12px; }
  @keyframes sp { to { transform:rotate(360deg); } }
"""

ICON = lambda d: f'<svg class="i" viewBox="0 0 24 24">{d}</svg>'

HOME_HTML = f"""
<div id="home">
  <header class="appbar"><img src="icon-192.png" alt=""><div class="ttl"><h1>FTTH Field</h1><p>رسوماتك وشغل الموقع، من غير نت</p></div>
    <button class="hth" id="h-theme" title="ليلي / نهاري">{ICON('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/>')}</button></header>
  <div class="hcard hwarn" id="h-chrome" hidden>
    <h2>افتح التطبيق من Chrome</h2>
    <p>المتصفح ده مش هيثبّت التطبيق صح ومش هيشغّل الـ GPS كويس.</p>
    <a class="hbtn" id="h-chrome-go" href="#">افتح في Chrome</a>
  </div>
  <div class="hcard" id="h-install" hidden>
    <h2>📲 ثبّت التطبيق على الموبايل</h2>
    <p id="h-install-tx">بيبقى أيقونة على الشاشة الرئيسية، ويفتح على طول من غير نت ومن غير شريط المتصفح.</p>
    <button class="hbtn green" id="h-install-go" hidden>ثبّت التطبيق</button>
  </div>
  <section id="h-resume"></section>
  <div class="sec2" id="h-list-head"><span>كل الرسومات</span><span id="h-count"></span></div>
  <div id="h-list"></div>
  <div class="empty2" id="h-empty" hidden>
    <div class="art">{ICON('<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>').replace('class="i"', 'class="i" style="width:44px;height:44px"')}</div>
    <h2>ضيف أول رسمة</h2>
    <p>بعد ما تضيفها هتشتغل عليها في الموقع من غير نت.</p>
  </div>
  <details class="hcard help" id="h-help">
    <summary>إزاي أجيب ملف الرسمة؟</summary>
    <ol class="steps">
      <li>من الموقع على الكمبيوتر: افتح الرسمة وبعدين <b>Download ← Offline copy</b>.</li>
      <li>ابعت الملف لنفسك على واتساب.</li>
      <li>هنا دوس <b>إضافة رسمة</b> واختار الملف، أو من واتساب: <b>مشاركة ← FTTH Field</b>.</li>
      <li>ملف أحدث لنفس الرسمة؟ ضيفه عادي: هيتحدّث، واللي سجلته مش هيضيع.</li>
    </ol>
  </details>
  <div class="foot"><span id="h-foot"></span> <button id="h-upd" type="button">🔄 تحديث</button></div>
  <label class="addfab">{ICON('<path d="M12 5v14M5 12h14"/>')} إضافة رسمة<input type="file" id="h-file" hidden></label>
</div>
<div id="upd"><span>اتحمّلت نسخة جديدة من التطبيق</span><button id="upd-go">افتحها</button><button class="x" id="upd-x">✕</button></div>
<div id="busy"><div><div class="spin"></div>بفتح الرسمة…</div></div>
"""

BOOT_JS = r"""
<script>
(() => {
const VERSION = "__VERSION__";
const CUR = "ftth-field:current";
const $ = (id) => document.getElementById(id);
const say = (t, ms) => { const el = $("toast"); el.textContent = t; el.style.display = "block"; clearTimeout(say.t); say.t = setTimeout(() => (el.style.display = "none"), ms || 3500); };

// ---------- drawings kept on the phone (IndexedDB) ----------
let dbp = null;
const db = () => dbp || (dbp = new Promise((ok, bad) => {
  const r = indexedDB.open("ftth-field", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("drawings", { keyPath: "id" });
  r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
}));
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, bad) => {
  const t = d.transaction("drawings", mode), st = t.objectStore("drawings"), r = fn(st);
  t.oncomplete = () => ok(r && r.result); t.onerror = () => bad(t.error); }); };
const all = () => tx("readonly", (s) => s.getAll());
const get = (id) => tx("readonly", (s) => s.get(id));
const put = (rec) => tx("readwrite", (s) => s.put(rec));
const del = (id) => tx("readwrite", (s) => s.delete(id));

// ---------- reading the file from the website ----------
function parseDrawing(text) {
  text = String(text || "");
  const t = text.trimStart();
  if (t[0] === "{") {
    const o = JSON.parse(t);
    if (o.ftth_backup) return { backup: o };
    return { data: o.buildings ? o : o.data };
  }
  const m = /<script type="application\/json" id="ftth-data">([\s\S]*?)<\/script>/.exec(text);
  if (m) return { data: JSON.parse(m[1]) };
  const i = text.indexOf("const D = "), j = text.indexOf(";\nconst STATUSES", i);   // files made before the app
  if (i >= 0 && j > i) return { data: JSON.parse(text.slice(i + 10, j)) };
  throw new Error("no drawing");
}
const valid = (d) => d && Array.isArray(d.buildings) && Array.isArray(d.devices) && d.key && Array.isArray(d.size);

async function importText(text, name) {
  let got;
  try { got = parseDrawing(text); } catch (e) { say("الملف ده مش ملف رسمة. نزّل Offline copy من الموقع.", 5000); return; }
  if (got.backup) {
    const list = await all(), rec = list.find((r) => r.key === got.backup.key);
    if (!rec) { say("دي نسخة شغل لرسمة مش موجودة هنا. افتح ملف الرسمة الأول.", 5000); return; }
    sessionStorage.setItem("ftth-field:restore", JSON.stringify(got.backup));
    return openDrawing(rec.id);
  }
  const d = got.data;
  if (!valid(d)) { say("الملف ده مش ملف رسمة. نزّل Offline copy من الموقع.", 5000); return; }
  const id = (d.title || name || d.key).trim();
  const old = await get(id);
  // same drawing, new file: the field work moves to the new copy
  if (old && old.key !== d.key) {
    const from = localStorage.getItem("ftth-offline:" + old.key), to = localStorage.getItem("ftth-offline:" + d.key);
    if (from && !to) localStorage.setItem("ftth-offline:" + d.key, from);
  }
  const now = new Date().toISOString();
  await put({ id, title: d.title || id, key: d.key, data: JSON.stringify(d), buildings: d.buildings.length, devices: d.devices.length,
    boxes: d.devices.filter((x) => x[1] !== "X").length,
    added: (old && old.added) || now, updated: now, opened: now });
  say(old ? "الرسمة اتحدّثت ✓" : "الرسمة اتضافت ✓");
  return openDrawing(id);
}

// ---------- home ----------
const fmt = (iso) => { try { return new Date(iso).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } };
function statsOf(r) {
  let st = {}; try { st = JSON.parse(localStorage.getItem("ftth-offline:" + r.key) || "{}"); } catch (e) {}
  const i = Object.values(st.i || {}), b = Object.values(st.b || {});
  const boxes = r.boxes || r.devices, pc = (a, n) => (n ? Math.min(100, Math.round((100 * a) / n)) : 0);
  return {
    box: pc(i.filter((e) => e.s === "installed").length, boxes), cable: pc(i.filter((e) => e.c === "installed").length, boxes),
    cores: pc(b.filter((e) => e.s === "done" || e.s === "duct").length, r.buildings), problems: i.filter((e) => e.s === "problem" || e.c === "problem").length,
  };
}
const short = (t) => String(t || "").replace(/\.dxf$/i, "");
const initials = (t) => { const w = (short(t).match(/[A-Za-z][A-Za-z0-9]*/g) || []).filter((x) => !/^(lld|hld|alex|dxf|offline)$/i.test(x));
  return (w.length ? w : ["F"]).slice(0, 2).map((x) => x[0].toUpperCase()).join(""); };
const safe = (t) => String(t || "").replace(/[<&"]/g, "");
async function renderHome() {
  document.body.classList.add("at-home");
  const list = (await all()).sort((a, b) => (b.opened || "").localeCompare(a.opened || ""));
  const cur = list.find((r) => r.id === localStorage.getItem(CUR)) || list[0];
  $("h-empty").hidden = !!list.length; $("h-list-head").hidden = !list.length;
  $("h-help").open = !list.length;
  $("h-count").textContent = list.length ? `${list.length} رسمة` : "";
  if (cur) {
    const t = statsOf(cur), stat = (v, l) => `<div class="stat"><b>${v}%</b><span>${l}</span><div class="m"><i style="width:${v}%"></i></div></div>`;
    $("h-resume").innerHTML = `<div class="resume"><small class="k">آخر رسمة اشتغلت عليها</small><h3>${safe(short(cur.title))}</h3>
      <div class="meta">${cur.buildings.toLocaleString()} عمارة · ${(cur.boxes || cur.devices).toLocaleString()} بوكس${t.problems ? ` · ⚠ ${t.problems} مشكلة` : ""}</div>
      <div class="stats">${stat(t.box, "بوكسات")}${stat(t.cable, "كابلات")}${stat(t.cores, "كور")}</div>
      <button class="go" data-open="${encodeURIComponent(cur.id)}">كمّل الشغل ←</button></div>`;
  } else $("h-resume").innerHTML = "";
  const bar = (l, v, c) => `<span><em>${l} ${v}%</em><i style="--w:${v}%;--c:${c}"></i></span>`;
  $("h-list").innerHTML = list.map((r) => { const t = statsOf(r);
    return `<div class="dw${cur && r.id === cur.id ? " cur" : ""}"><button class="dw-main" data-open="${encodeURIComponent(r.id)}"><span class="ic">${initials(r.title)}</span>
      <span class="tx"><b>${safe(short(r.title))}</b><small>${r.buildings.toLocaleString()} عمارة · اتحدّثت ${fmt(r.updated)}</small>
      <span class="bars">${bar("بوكس", t.box, "var(--green)")}${bar("كابل", t.cable, "var(--blue)")}${bar("كور", t.cores, "var(--amber)")}</span></span></button>
      <button class="dw-del" data-del="${encodeURIComponent(r.id)}" title="مسح"><svg class="i" viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div>`; }).join("");
  document.querySelectorAll("#home [data-open]").forEach((el) => el.onclick = () => openDrawing(decodeURIComponent(el.dataset.open)));
  document.querySelectorAll("#home [data-del]").forEach((el) => el.onclick = () => {
    const id = decodeURIComponent(el.dataset.del);
    if (confirm(`أمسح "${short(id)}" من الموبايل؟\nاللي سجلته عليها هيفضل محفوظ، ولو ضفت نفس الملف تاني هيرجع.`)) del(id).then(() => { if (localStorage.getItem(CUR) === id) localStorage.removeItem(CUR); renderHome(); });
  });
  $("h-foot").textContent = `نسخة ${VERSION}` + (persisted ? " · التخزين ثابت ✓" : "");
}

async function openDrawing(id) {
  const rec = await get(id); if (!rec) return renderHome();
  $("busy").classList.add("show");
  rec.opened = new Date().toISOString(); put(rec);
  localStorage.setItem(CUR, id);
  window.FTTH = JSON.parse(rec.data);
  document.title = (rec.title || "FTTH") + " · FTTH Field";
  document.body.classList.remove("at-home");
  const s = document.createElement("script"); s.src = "app.js?v=" + VERSION;
  s.onload = () => {
    $("busy").classList.remove("show");
    const r = sessionStorage.getItem("ftth-field:restore");
    if (r && window.mergeState) { sessionStorage.removeItem("ftth-field:restore"); const n = mergeState(JSON.parse(r).state); save(); draw(); badges(); say(n ? `اترجّع ${n} تسجيل` : "مفيش حاجة أحدث من اللي على الموبايل"); }
  };
  s.onerror = () => { $("busy").classList.remove("show"); say("مش قادر أفتح التطبيق. افتح النت مرة واحدة وجرب تاني.", 6000); };
  document.body.appendChild(s);
}
window.FTTH_APP = { version: VERSION, home: () => { sessionStorage.setItem("ftth-field:home", "1"); location.reload(); } };

$("h-file").onchange = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; $("busy").classList.add("show");
  try { await importText(await f.text(), f.name.replace(/(_offline)?\.html?$/i, ".dxf")); } catch (err) { say("مش قادر أقرا الملف ده", 5000); } finally { $("busy").classList.remove("show"); } };

// ---------- Chrome, install, storage ----------
const ua = navigator.userAgent, android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua);
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const otherBrowser = /SamsungBrowser|OPR\/|EdgA|; wv\)|MiuiBrowser|HuaweiBrowser|UCBrowser|YaBrowser|Firefox|FxiOS|FB_IAB|FBAN|Instagram|Snapchat/i.test(ua);
const chrome = /Chrome\/\d+/.test(ua) && !otherBrowser;
if (android && !chrome && !standalone) {
  $("h-chrome").hidden = false;
  $("h-chrome-go").href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent("https://play.google.com/store/apps/details?id=com.android.chrome")};end`;
}
let promptEv = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); promptEv = e; $("h-install").hidden = false; $("h-install-go").hidden = false; });
$("h-install-go").onclick = async () => { if (!promptEv) return; promptEv.prompt(); const r = await promptEv.userChoice; promptEv = null; if (r.outcome === "accepted") { $("h-install").hidden = true; say("اتثبّت ✓ هتلاقيه على الشاشة الرئيسية"); } };
addEventListener("appinstalled", () => { $("h-install").hidden = true; });
if (!standalone && ios) { $("h-install").hidden = false; $("h-install-tx").innerHTML = "من <b>Safari</b>: دوس على زرار المشاركة ⬆ وبعدين <b>Add to Home Screen</b>."; }
else if (!standalone && android && chrome) { $("h-install").hidden = false; $("h-install-tx").innerHTML += "<br>لو الزرار مظهرش: من قايمة Chrome ⋮ اختار <b>Install app</b> أو <b>Add to Home screen</b>."; }
let persisted = false;
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then((p) => { persisted = p; if (document.body.classList.contains("at-home")) $("h-foot").textContent = `نسخة ${VERSION}` + (p ? " · التخزين ثابت ✓" : ""); });

// ---------- updates of the app itself ----------
// A new version installs and takes over by itself. On the home screen the app reloads into it
// right away; inside a drawing it asks first, so nothing you are typing is lost.
let SWREG = null;
function checkUpdate(manual) {
  if (!SWREG) { if (manual) say("التحديث بيشتغل من Chrome بس"); return; }
  if (!navigator.onLine) { if (manual) say("مفيش نت دلوقتي"); return; }
  if (manual) $("h-upd").textContent = "بيدوّر…";
  SWREG.update().then(() => {
    if (!manual) return;
    setTimeout(() => { $("h-upd").textContent = "🔄 تحديث"; if (!SWREG.installing && !SWREG.waiting) say("عندك آخر نسخة ✓"); }, 1500);
  }).catch(() => { if (manual) { $("h-upd").textContent = "🔄 تحديث"; say("مقدرتش أوصل للموقع"); } });
}
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    SWREG = reg;
    if (reg.waiting) reg.waiting.postMessage("skip");               // a version left waiting by the old app
    reg.addEventListener("updatefound", () => { const w = reg.installing; if (w) w.addEventListener("statechange", () => { if (w.state === "installed") w.postMessage("skip"); }); });
    checkUpdate(false);
    setInterval(() => checkUpdate(false), 10 * 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) checkUpdate(false); });
    addEventListener("online", () => checkUpdate(false));
  }).catch(() => {});
  let had = !!navigator.serviceWorker.controller, reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!had) { had = true; return; }                                 // first install, nothing to reload
    if (reloading) return;
    if (document.body.classList.contains("at-home")) { reloading = true; location.reload(); return; }
    $("upd").classList.add("show");
    $("upd-go").onclick = () => { reloading = true; $("upd-go").textContent = "…"; location.reload(); };
  });
}
$("h-upd").onclick = () => checkUpdate(true);
$("upd-x").onclick = () => $("upd").classList.remove("show");
$("h-theme").onclick = () => { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("ftth-theme", t); } catch (e) {} };

// ---------- start ----------
(async () => {
  const q = new URLSearchParams(location.search);
  if (q.has("shared")) {
    history.replaceState(null, "", location.pathname);
    try { const c = await caches.open("ftth-share"), r = await c.match("shared-file");
      if (r) { const name = decodeURIComponent(r.headers.get("x-name") || ""); await c.delete("shared-file"); return importText(await r.text(), name.replace(/(_offline)?\.html?$/i, ".dxf")); } } catch (e) {}
  }
  const wantHome = sessionStorage.getItem("ftth-field:home"); sessionStorage.removeItem("ftth-field:home");
  const cur = localStorage.getItem(CUR);
  if (!wantHome && cur && await get(cur)) return openDrawing(cur);
  renderHome();
})();
})();
</script>
"""

SW_JS = r"""// FTTH Field service worker: keeps the app on the phone so it opens with no internet.
const VERSION = "__VERSION__";
const CACHE = "ftth-field-" + VERSION;
const FILES = ["index.html", "app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable.png"];

self.addEventListener("install", (e) => {
  // a new version takes over by itself: no button to press, the drawings stay in IndexedDB
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("ftth-field-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("message", (e) => { if (e.data === "skip") self.skipWaiting(); });

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // a file shared to the app (WhatsApp -> Share -> FTTH Field)
  if (e.request.method === "POST" && url.pathname.endsWith("/share")) {
    e.respondWith((async () => {
      try {
        const form = await e.request.formData(), f = form.get("file");
        if (f && f.size) await (await caches.open("ftth-share")).put("shared-file", new Response(f, { headers: { "x-name": encodeURIComponent(f.name || "") } }));
      } catch (err) {}
      return Response.redirect(new URL("index.html?shared=1", scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== "GET") return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    if (e.request.mode === "navigate") return (await c.match("index.html")) || fetch(e.request);
    return (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request);
  })());
});
"""


def manifest() -> dict:
    return {
        "id": "/field/",
        "name": "FTTH Field",
        "short_name": "FTTH Field",
        "description": "خريطة FTTH والتركيب والكور من غير نت",
        "start_url": "/field/index.html",
        "scope": "/field/",
        "display": "standalone",
        "orientation": "portrait",
        "background_color": "#f1f5f9",
        "theme_color": "#2563eb",
        "lang": "ar",
        "dir": "rtl",
        "icons": [
            {"src": "icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
            {"src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
            {"src": "icon-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ],
        "share_target": {
            "action": "/field/share",
            "method": "POST",
            "enctype": "multipart/form-data",
            "params": {"files": [{"name": "file", "accept": ["text/html", ".html", ".htm", "application/json", ".json"]}]},
        },
    }


def split_template(template: str) -> tuple[str, str]:
    """(page without its script, the map script) of offline_template.html."""
    start = template.index('<script type="application/json" id="ftth-data">')
    js_start = template.index("<script>", start) + len("<script>")
    js_end = template.index("</script>", js_start)
    js = template[js_start:js_end]
    assert DATA_LINE in js, "offline_template.html changed: data line not found"
    js = js.replace(DATA_LINE, "const D = window.FTTH;", 1)
    page = template[:start] + "__BOOT__" + template[js_end + len("</script>"):]
    return page, js


def draw_icon(size: int, maskable: bool = False):
    """Blue tile with a white fibre tree (X-Box -> hubs -> boxes)."""
    from PIL import Image, ImageDraw
    s = 4 * size
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=(37, 99, 235, 255))
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=(37, 99, 235, 255))
    k = 0.72 if maskable else 1.0   # maskable icons keep the drawing inside the safe circle
    c = s / 2
    P = lambda x, y: (c + (x - 0.5) * s * k, c + (y - 0.5) * s * k)
    w = int(s * 0.045 * k)
    root, hubs = P(0.5, 0.26), [P(0.26, 0.55), P(0.5, 0.55), P(0.74, 0.55)]
    for h in hubs:
        d.line([root, h], fill="white", width=w)
        for dx in (-0.08, 0.08):
            leaf = (h[0] + dx * s * k, h[1] + 0.2 * s * k)
            d.line([h, leaf], fill=(191, 219, 254, 255), width=int(w * 0.7))
            r = s * 0.035 * k
            d.ellipse([leaf[0] - r, leaf[1] - r, leaf[0] + r, leaf[1] + r], fill=(191, 219, 254, 255))
        r = s * 0.05 * k
        d.ellipse([h[0] - r, h[1] - r, h[0] + r, h[1] + r], fill="white")
    r = s * 0.085 * k
    d.rounded_rectangle([root[0] - r, root[1] - r, root[0] + r, root[1] + r], radius=int(r * 0.3), fill="white")
    return img.resize((size, size), Image.LANCZOS)


def build_field_app(out_dir: str | Path) -> str:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    template = (HERE / "offline_template.html").read_text(encoding="utf-8")
    page, js = split_template(template)
    version = hashlib.sha1((template + HOME_CSS + HOME_HTML + BOOT_JS + SW_JS).encode()).hexdigest()[:8]

    head_extra = ('<link rel="manifest" href="manifest.webmanifest">\n'
                  '<link rel="icon" href="icon-192.png">\n<link rel="apple-touch-icon" href="icon-192.png">\n'
                  '<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-capable" content="yes">\n'
                  '<meta name="apple-mobile-web-app-title" content="FTTH Field">\n')
    page = page.replace("<title>__TITLE__ · FTTH offline</title>", "<title>FTTH Field</title>\n" + head_extra, 1)
    page = page.replace("</style>", HOME_CSS + "</style>", 1)
    page = page.replace("<body>", '<body class="at-home">', 1)
    page = page.replace("__BOOT__", HOME_HTML + BOOT_JS.replace("__VERSION__", version), 1)
    assert "__" not in page.replace("__proto__", ""), "unfilled placeholder in field app page"

    (out / "index.html").write_text(page, encoding="utf-8")
    (out / "app.js").write_text("// generated from engine/offline_template.html by engine/field_app.py\n" + js, encoding="utf-8")
    (out / "sw.js").write_text(SW_JS.replace("__VERSION__", version), encoding="utf-8")
    (out / "manifest.webmanifest").write_text(json.dumps(manifest(), ensure_ascii=False, indent=2), encoding="utf-8")
    for name, size, mask in (("icon-192.png", 192, False), ("icon-512.png", 512, False), ("icon-maskable.png", 512, True)):
        if not (out / name).exists():
            draw_icon(size, mask).save(out / name)
    return version


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else str(HERE.parent.parent / "ftth-cad-platform" / "public" / "field")
    print("FTTH Field", build_field_app(target), "->", target)
