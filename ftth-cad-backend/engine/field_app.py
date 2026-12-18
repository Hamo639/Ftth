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
  #home { position:fixed; inset:0; z-index:50; background:var(--bg); overflow-y:auto; direction:rtl; display:none;
    padding:max(14px, env(safe-area-inset-top)) 14px 40px; }
  body.at-home #home { display:block; }
  body.at-home > :not(#home):not(#upd):not(#toast):not(script) { visibility:hidden; }
  .hd { display:flex; align-items:center; gap:12px; margin:6px 2px 16px; }
  .hd img { width:46px; height:46px; border-radius:13px; box-shadow:0 4px 14px rgba(37,99,235,.3); }
  .hd h1 { margin:0; font-size:21px; } .hd p { margin:2px 0 0; color:var(--muted); font-size:13px; }
  .hcard { background:#fff; border-radius:16px; padding:14px; box-shadow:0 1px 3px rgba(15,23,42,.07); margin-bottom:10px; }
  .hcard h2 { font-size:14px; margin:0 0 4px; } .hcard p { font-size:13px; color:var(--muted); margin:4px 0 0; line-height:1.6; }
  .hbtn { display:flex; align-items:center; justify-content:center; gap:8px; width:100%; border:0; border-radius:13px; padding:14px;
    font-size:16px; font-weight:700; background:var(--blue); color:#fff; margin-top:10px; text-decoration:none; font-family:inherit; }
  .hbtn.light { background:#eff6ff; color:#1d4ed8; } .hbtn.green { background:#16a34a; } .hbtn.small { padding:10px; font-size:14px; }
  .warn { background:#fff7ed; border:1px solid #fed7aa; } .warn h2 { color:#9a3412; }
  .dw { display:flex; align-items:center; gap:10px; width:100%; border:0; background:#fff; border-radius:16px; padding:14px; margin-bottom:8px;
    box-shadow:0 1px 3px rgba(15,23,42,.07); text-align:right; font-family:inherit; color:var(--ink); }
  .dw .ic { width:42px; height:42px; border-radius:12px; background:#eff6ff; color:#2563eb; display:grid; place-items:center; font-size:20px; flex:none; }
  .dw .tx { flex:1; min-width:0; } .dw b { display:block; font-size:15px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; direction:ltr; text-align:right; }
  .dw small { color:var(--muted); font-size:12px; } .dw .del { border:0; background:none; font-size:18px; color:#94a3b8; padding:8px; }
  .dw.cur { outline:2px solid var(--blue); }
  .sec2 { font-size:12px; font-weight:700; color:var(--muted); margin:18px 4px 8px; }
  .foot { text-align:center; color:#94a3b8; font-size:11.5px; margin-top:22px; }
  #upd { position:fixed; z-index:99; left:10px; right:10px; top:max(10px, env(safe-area-inset-top)); display:none; align-items:center; gap:10px;
    background:#0f172a; color:#fff; border-radius:14px; padding:10px 12px; direction:rtl; box-shadow:0 8px 24px rgba(15,23,42,.35); font-size:14px; }
  #upd.show { display:flex; } #upd span { flex:1; } #upd button { border:0; border-radius:10px; padding:8px 12px; font-weight:700; background:#22c55e; color:#fff; font-family:inherit; }
  #upd button.x { background:transparent; color:#94a3b8; padding:8px; }
  #busy { position:fixed; inset:0; z-index:98; background:rgba(241,245,249,.85); display:none; place-items:center; font-weight:700; direction:rtl; }
  #busy.show { display:grid; }
"""

HOME_HTML = """
<div id="home">
  <div class="hd"><img src="icon-192.png" alt=""><div><h1>FTTH Field</h1><p>الخريطة والتركيب والكور، من غير نت</p></div></div>
  <div class="hcard warn" id="h-chrome" hidden>
    <h2>افتح التطبيق من Chrome</h2>
    <p>المتصفح ده مش هيثبّت التطبيق صح ومش هيشغّل الـ GPS كويس.</p>
    <a class="hbtn" id="h-chrome-go" href="#">افتح في Chrome</a>
  </div>
  <div class="hcard" id="h-install" hidden>
    <h2>ثبّت التطبيق على الموبايل</h2>
    <p id="h-install-tx">بيبقى أيقونة على الشاشة الرئيسية، ويفتح على طول من غير نت ومن غير شريط المتصفح.</p>
    <button class="hbtn green" id="h-install-go" hidden>📲 ثبّت التطبيق</button>
  </div>
  <div class="sec2" id="h-list-title">الرسومات على الموبايل</div>
  <div id="h-list"></div>
  <label class="hbtn" style="cursor:pointer">📂 افتح ملف رسمة<input type="file" id="h-file" accept=".html,.htm,.json,text/html,application/json" hidden></label>
  <p style="font-size:12.5px;color:#64748b;line-height:1.7;margin:10px 4px">
    الملف هو اللي بتنزّله من الموقع: <b>Download ← Offline copy</b>. ابعته لنفسك على واتساب، وبعدين افتحه من هنا،
    أو من واتساب اعمل <b>مشاركة ← FTTH Field</b>.<br>
    لو نزّلت ملف أحدث لنفس الرسمة، افتحه عادي: هيتحدّث، واللي سجلته في الموقع مش هيضيع.
  </p>
  <div class="foot" id="h-foot"></div>
</div>
<div id="upd"><span>في نسخة جديدة من التطبيق</span><button id="upd-go">حدّث دلوقتي</button><button class="x" id="upd-x">✕</button></div>
<div id="busy">بفتح الرسمة…</div>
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
    added: (old && old.added) || now, updated: now, opened: now });
  say(old ? "الرسمة اتحدّثت ✓" : "الرسمة اتضافت ✓");
  return openDrawing(id);
}

// ---------- home ----------
const fmt = (iso) => { try { return new Date(iso).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } };
async function renderHome() {
  document.body.classList.add("at-home");
  const list = (await all()).sort((a, b) => (b.opened || "").localeCompare(a.opened || ""));
  const cur = localStorage.getItem(CUR);
  $("h-list-title").hidden = !list.length;
  $("h-list").innerHTML = list.map((r) => {
    let done = 0; try { const s = JSON.parse(localStorage.getItem("ftth-offline:" + r.key) || "{}"); done = Object.values(s.i || {}).filter((e) => e.s === "installed").length; } catch (e) {}
    return `<button class="dw${r.id === cur ? " cur" : ""}" data-id="${encodeURIComponent(r.id)}"><span class="ic">🗺</span><span class="tx"><b>${r.title.replace(/[<&]/g, "")}</b>
      <small>${r.buildings.toLocaleString()} عمارة · ${r.devices.toLocaleString()} بوكس · اتركب ${done} · ${fmt(r.updated)}</small></span><span class="del" data-del="${encodeURIComponent(r.id)}">🗑</span></button>`; }).join("");
  $("h-list").querySelectorAll("[data-id]").forEach((el) => el.onclick = (e) => {
    const d = e.target.closest("[data-del]");
    if (d) { e.stopPropagation(); const id = decodeURIComponent(d.dataset.del);
      if (confirm("أمسح الرسمة دي من الموبايل؟ اللي سجلته عليها هيفضل محفوظ لو فتحت نفس الملف تاني.")) del(id).then(renderHome); return; }
    openDrawing(decodeURIComponent(el.dataset.id));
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
  try { await importText(await f.text(), f.name.replace(/(_offline)?\.html?$/i, ".dxf")); } finally { $("busy").classList.remove("show"); } };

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
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then((reg) => {
    const offer = (w) => { $("upd").classList.add("show"); $("upd-go").onclick = () => { $("upd-go").textContent = "…"; w.postMessage("skip"); }; };
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener("updatefound", () => { const w = reg.installing; if (w) w.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offer(w); }); });
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
    setInterval(check, 30 * 60 * 1000); document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  }).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloading && $("upd").classList.contains("show")) { reloading = true; location.reload(); } });
}
$("upd-x").onclick = () => $("upd").classList.remove("show");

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
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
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
