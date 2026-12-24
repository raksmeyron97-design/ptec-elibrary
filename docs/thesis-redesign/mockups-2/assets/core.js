/* Shared by every screen: language, small helpers, the site frame, the searchable dropdown. */
"use strict";
const KM = document.documentElement.lang === "km";
const SCREEN = document.body.dataset.screen;
const D = window.SAMPLE;
const L = (en, km) => (KM ? km : en);
const N = (o) => (o ? (KM ? o.km : o.en) : "");
/* Escapes, and keeps a year range such as 2024–2025 on one line. */
const esc = (s) => String(s ?? "").replace(/(\d)–(\d)/g, "$1\u2060–\u2060$2").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ic = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${window.ICONS[n]}</svg>`;
const isKm = (s) => /[\u1780-\u17FF]/.test(s || "");
/* A Khmer sentence with one English word is Khmer; an English title is never marked Khmer. */
const lang = (s) => (isKm(s) ? "km" : "en");
const kd = (n) => (KM ? String(n).replace(/\d/g, (d) => "០១២៣៤៥៦៧៨៩"[d]) : String(n));
const page = (name) => `${name}${KM ? "-km" : ""}.html`;
const Q = new URLSearchParams(location.search);
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const link = (name, params) => { const p = new URLSearchParams(params); if (Q.has("bar")) p.set("bar", Q.get("bar")); const q = p.toString(); return page(name) + (q ? "?" + q : ""); };

const PUBLIC = D.theses.filter((t) => t.status === "published");
const byId = (id) => D.theses.find((t) => t.id === id);
const program = (c) => D.programs.find((p) => p.code === c);
const faculty = (c) => D.faculties.find((f) => f.code === c);
const cohortName = (n) => (n ? L(`Cohort ${n}`, `ជំនាន់ទី ${n}`) : "");
const MONTHS = L(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"]);
const date = (iso) => { if (!iso) return ""; const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const TYPES = { thesis: L("Thesis", "និក្ខេបបទ"), research_report: L("Research Report", "របាយការណ៍ស្រាវជ្រាវ"), capstone: L("Capstone Project", "គម្រោងបញ្ចប់ការសិក្សា"), action_research: L("Action Research", "ការស្រាវជ្រាវសកម្មភាព"), other: L("Other", "ផ្សេងទៀត") };
const LANGS = { km: L("Khmer", "ខ្មែរ"), en: L("English", "អង់គ្លេស"), km_en: L("Khmer + English", "ខ្មែរ + អង់គ្លេស") };
const LICENCES = { all_rights_reserved: L("All rights reserved", "រក្សាសិទ្ធិទាំងអស់"), cc_by: "CC BY", cc_by_nc: "CC BY-NC", cc_by_nc_nd: "CC BY-NC-ND" };
const STATUS = { published: L("Published", "បានផ្សាយ"), pending_review: L("Waiting for review", "រង់ចាំត្រួតពិនិត្យ"), draft: L("Draft", "សេចក្ដីព្រាង"), scheduled: L("Scheduled", "បានកំណត់ពេល"), archived: L("Archived", "ក្នុងបណ្ណសារ"), rejected: L("Rejected", "បានបដិសេធ") };
const nTheses = (n) => L(`${n} ${n === 1 ? "thesis" : "theses"}`, `និក្ខេបបទ ${n}`);
const uniq = (a) => [...new Set(a)];
const name = (s) => `<span lang="${lang(s)}">${esc(s)}</span>`;
const names = (list, max) => { const shown = max && list.length > max ? list.slice(0, max) : list; const rest = list.length - shown.length; return shown.map(name).join(", ") + (rest ? " " + L(`and ${rest} more`, `និង ${rest} នាក់ទៀត`) : ""); };

/* Orders of a list, used by the public list, the summary and the admin list. */
const SORTS = [["newest", L("Newest first", "ថ្មីបំផុត")], ["oldest", L("Oldest first", "ចាស់បំផុត")], ["views", L("Most viewed", "មើលច្រើនបំផុត")], ["downloads", L("Most downloaded", "ទាញយកច្រើនបំផុត")], ["title", L("Title A to Z", "ចំណងជើង ក ដល់ អ")]].map(([value, label]) => ({ value, label }));
const sorted = (list, s) => [...list].sort({ newest: (a, b) => (b.published || "").localeCompare(a.published || ""), oldest: (a, b) => (a.published || "").localeCompare(b.published || ""), views: (a, b) => b.views - a.views, downloads: (a, b) => b.downloads - a.downloads, title: (a, b) => a.title.localeCompare(b.title), updated: (a, b) => b.updated.localeCompare(a.updated) }[s] || (() => 0));

/* Focus the same control again after a part of the page is drawn anew. */
function draw(el, html) {
  const id = document.activeElement && el.contains(document.activeElement) ? document.activeElement.id : "";
  el.innerHTML = html;
  if (id) document.getElementById(id)?.focus({ preventScroll: true });
}
function address(params) {
  if (Q.has("bar")) params.set("bar", Q.get("bar"));
  const q = params.toString();
  try { history.replaceState(null, "", location.pathname.split("/").pop() + (q ? "?" + q : "")); } catch { /* some browsers refuse this for a file */ }
  syncLang();
}
/* The language links carry this page's own address. Set as a property, never written into the HTML. */
function syncLang() { $$("#other-lang, [data-otherlang]").forEach((a) => (a.href = otherLang())); }
let toastTimer;
function toast(text) {
  $(".toast")?.remove(); clearTimeout(toastTimer);
  document.body.insertAdjacentHTML("beforeend", `<div class="toast" role="status">${esc(text)}</div>`);
  toastTimer = setTimeout(() => $(".toast")?.remove(), 2600);
}

/* Opens a menu where there is room: below its button, or above it near the bottom of the
   window. The list gets shorter when neither side has room for all of it. */
function fit(menu, btn) {
  const list = $("ul", menu), bar = innerWidth < 1024 ? $(".tabbar, .savebar") : null;
  const place = (bottom) => {
    menu.classList.remove("up"); if (list) list.style.maxHeight = list.style.minHeight = "";
    const b = btn.getBoundingClientRect(), h = menu.offsetHeight, below = bottom - b.bottom - 14, above = b.top - 14;
    const up = below < h && above > below; menu.classList.toggle("up", up);
    if (list) { const room = Math.max(120, (up ? above : below) - (h - list.offsetHeight)); if (list.offsetHeight > room) list.style.maxHeight = room + "px"; if (up) list.style.minHeight = list.offsetHeight + "px"; }
  };
  place(innerHeight - (bar?.offsetHeight || 0));
  /* Inside a frame that is itself cut off, only the browser knows what is really in view. */
  if (menu.classList.contains("up")) return;
  const seen = new IntersectionObserver(([e]) => { seen.disconnect(); if (menu.isConnected && e.intersectionRatio < 0.98) place(e.intersectionRatio ? e.intersectionRect.bottom : btn.getBoundingClientRect().bottom); }, { threshold: 0 });
  seen.observe(menu);
}

/* ── Searchable dropdown: the look and keys of components/ui/search/SearchableSelect.tsx ── */
const SEL = {};
function select(id, label, options, value, { onChange, placeholder, end, invalid } = {}) {
  SEL[id] = { label, options, value, onChange, end };
  const cur = options.find((o) => o.value === value);
  return `<div class="sel" data-sel="${id}"${invalid ? " data-invalid" : ""}><button type="button" id="${id}" class="ff ${cur && cur.value !== "" ? "" : placeholder ? "ph" : ""}" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(label)}: ${esc(cur?.label ?? placeholder ?? "")}"><span${cur && isKm(cur.label) ? ' lang="km"' : ""}>${esc(cur?.label ?? placeholder ?? "")}</span>${ic("chevron-down")}</button></div>`;
}
function closeMenus(focus) {
  $$(".sel .menu").forEach((m) => { const b = $("button", m.parentElement); b.setAttribute("aria-expanded", "false"); m.remove(); if (focus) b.focus(); });
}
function openMenu(box, first) {
  closeMenus(); closePops();
  const s = SEL[box.dataset.sel], btn = $("button", box), lid = box.dataset.sel + "-list";
  let at = first ? 0 : -1, shown = s.options;
  btn.setAttribute("aria-expanded", "true");
  box.insertAdjacentHTML("beforeend", `<div class="menu${s.end ? " end" : ""}"><div class="q shell">${ic("search")}<input type="text" role="combobox" aria-expanded="true" aria-controls="${lid}" aria-autocomplete="list" aria-label="${esc(L("Search: ", "ស្វែងរក៖ ") + s.label)}" placeholder="${L("Search…", "ស្វែងរក…")}"></div><ul role="listbox" id="${lid}" aria-label="${esc(s.label)}"></ul></div>`);
  const input = $("input", box), ul = $("ul", box);
  const paint = () => {
    ul.innerHTML = shown.length ? shown.map((o, i) => `<li role="option" id="${lid}-${i}" data-i="${i}" lang="${lang(o.label)}" class="${i === at ? "on" : ""}" aria-selected="${o.value === s.value}"><span>${esc(o.label)}</span>${o.count != null ? `<span class="num muted">${o.count}</span>` : ""}</li>`).join("") : `<li class="none" role="presentation">${L("No results found", "រកមិនឃើញទេ")}</li>`;
    if (at >= 0) { input.setAttribute("aria-activedescendant", `${lid}-${at}`); ul.children[at]?.scrollIntoView({ block: "nearest" }); } else input.removeAttribute("aria-activedescendant");
  };
  const pick = (o) => { s.value = o.value; const t = $("button > span", box); t.textContent = o.label; t.lang = lang(o.label); btn.classList.toggle("ph", o.value === ""); btn.setAttribute("aria-label", `${s.label}: ${o.label}`); box.removeAttribute("data-invalid"); closeMenus(true); s.onChange?.(o.value); };
  input.addEventListener("input", () => { const q = input.value.trim().toLowerCase(); shown = s.options.filter((o) => o.label.toLowerCase().includes(q)); at = -1; paint(); });
  input.addEventListener("keydown", (e) => {
    const n = shown.length;
    if (e.key === "ArrowDown" && n) at = (at + 1) % n; else if (e.key === "ArrowUp" && n) at = at <= 0 ? n - 1 : at - 1;
    else if (e.key === "Enter") { e.preventDefault(); if (shown[at]) pick(shown[at]); return; }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenus(true); return; }
    else if (e.key === "Tab") { closeMenus(); return; } else return;
    e.preventDefault(); paint();
  });
  ul.addEventListener("click", (e) => { const li = e.target.closest("[data-i]"); if (li) pick(shown[+li.dataset.i]); });
  paint(); input.focus({ preventScroll: true });
  /* Never past the right edge of the window. */
  const m = $(".menu", box), r = m.getBoundingClientRect();
  if (r.right > innerWidth - 8) m.classList.add("end");
  if (m.getBoundingClientRect().left < 8) { m.classList.remove("end"); m.style.width = "100%"; }
  fit(m, btn);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".sel > button");
  if (b) { b.getAttribute("aria-expanded") === "true" ? closeMenus(true) : openMenu(b.parentElement); return; }
  if (!e.target.closest(".menu")) closeMenus();
  const m = e.target.closest("[data-pop]");
  if (m) { const open = m.getAttribute("aria-expanded") === "true"; closePops(); if (!open) openPop(m); return; }
  if (!e.target.closest(".pop")) closePops();
});
document.addEventListener("keydown", (e) => {
  const b = e.target.closest?.(".sel > button");
  if (b && b.getAttribute("aria-expanded") === "false" && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); openMenu(b.parentElement, true); }
});

/* ── Small action menu ("…") ── */
const POPS = {};
function closePops(focus) { $$(".pop").forEach((p) => { const b = $("[data-pop]", p.parentElement); b.setAttribute("aria-expanded", "false"); p.remove(); if (focus) b.focus(); }); }
function openPop(btn) {
  btn.setAttribute("aria-expanded", "true");
  btn.insertAdjacentHTML("afterend", `<div class="pop" role="menu">${POPS[btn.dataset.pop](btn.dataset.arg)}</div>`);
  const pop = btn.nextElementSibling;
  fit(pop, btn);
  const items = $$("a, button", pop); items.forEach((i) => i.setAttribute("role", "menuitem")); items[0]?.focus({ preventScroll: true });
  pop.addEventListener("keydown", (e) => {
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); closePops(true); }
    else if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Tab") closePops();
  });
}

/* ── Dialog ── */
function dialog({ title, body, ok, danger, onOk }) {
  const back = document.activeElement;
  document.body.insertAdjacentHTML("beforeend", `<div class="dlg-bg"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><h2 id="dlg-t">${title}</h2>${body}<div class="bb"><button type="button" class="btn btn-2 ff" data-no>${L("Cancel", "បោះបង់")}</button><button type="button" class="btn ${danger ? "btn-dd" : "btn-1"} ff" data-ok>${ok}</button></div></div></div>`);
  const bg = $(".dlg-bg"), box = $(".dlg", bg);
  if ($(".sel", box)) box.classList.add("sel-open");
  const close = () => { bg.remove(); if (back?.isConnected) back.focus(); };
  bg.addEventListener("click", (e) => { if (e.target === bg || e.target.closest("[data-no]")) close(); else if (e.target.closest("[data-ok]")) { close(); onOk?.(); } });
  bg.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    if (e.key !== "Tab") return;
    const f = $$("button, input, a", box); const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  });
  $("[data-no]", box).focus();
}

/* Arrow keys inside any row of tabs. */
document.addEventListener("keydown", (e) => {
  const tab = e.target.closest?.('[role="tab"]'); if (!tab) return;
  const all = $$('[role="tab"]', tab.closest('[role="tablist"]')), i = all.indexOf(tab);
  const to = { ArrowRight: (i + 1) % all.length, ArrowLeft: (i - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key];
  if (to == null) return; e.preventDefault(); const id = all[to].id; all[to].click(); document.getElementById(id)?.focus();
});

/* ── The mockup's own bar ── */
function otherLang() { const f = location.pathname.split("/").pop(); return (KM ? f.replace("-km.html", ".html") : f.replace(".html", "-km.html")) + location.search + location.hash; }
function mockBar(states) {
  if (Q.get("bar") === "0") document.body.classList.add("nobar");
  const s = (states || []).map(([label, href, on]) => `<a class="ff" href="${href}"${on ? ' aria-current="true"' : ""}>${label}</a>`).join("");
  return `<div class="mock" role="region" aria-label="${L("Mockup controls", "ឧបករណ៍គំរូ")}"><div class="mock-in"><b>${L("Mockup, sample data", "គំរូ ទិន្នន័យសាកល្បង")}</b>${s ? `<div class="mock-states">${s}</div>` : ""}<div class="mock-end"><a class="ff" id="other-lang" href="#" lang="${KM ? "en" : "km"}">${KM ? "English" : "ខ្មែរ"}</a><a class="ff" href="index.html">${L("All screens", "អេក្រង់ទាំងអស់")}</a></div></div></div>`;
}

/* ── The site's frame. The header, footer and phone bar are today's and do not change. ── */
function site(content, { states, dock = "" } = {}) {
  const nav = [["house", L("Home", "ទំព័រដើម")], ["library", L("Digital Library", "បណ្ណាល័យឌីជីថល"), 1], ["landmark", L("Physical Library", "សៀវភៅក្នុងបណ្ណាល័យ")], ["newspaper", L("News & Events", "ព័ត៌មាន និងព្រឹត្តិការណ៍")], ["info", L("About", "អំពីយើង")]];
  const logo = `<a class="logo ff" href="${link("list")}"><img src="assets/img/logo.webp" alt=""><span><span lang="km">បណ្ណាល័យ វ.គ.ភ</span><br>PTEC Library</span></a>`;
  document.body.innerHTML = `${mockBar(states)}
  <div class="top"><div class="page"><span>${ic("clock")}${L("Mon-Fri 7:00–17:00 · Sat 8:00–16:00", "ច-សុ 7:00–17:00 · សៅ 8:00–16:00")}</span><span>${ic("mail")}info@ptec.edu.kh</span><a class="end ff" href="#" data-otherlang lang="${KM ? "en" : "km"}"><span>${ic("globe")}${KM ? "English" : "ខ្មែរ"}</span></a></div></div>
  <header class="head"><div class="page">${logo}<nav aria-label="${L("Primary", "ម៉ឺនុយមេ")}">${nav.map(([i, t, on]) => `<a class="ff" href="${on ? link("list") : "#"}"${on ? ' aria-current="true"' : ""}>${ic(i)}${t}</a>`).join("")}</nav><div class="end"><button type="button" class="iconbtn ff" data-theme-btn aria-label="${L("Switch light or dark theme", "ប្ដូររូបរាងភ្លឺ ឬងងឹត")}">${ic("moon")}</button><span class="find">${ic("search")}${L("Search the library", "ស្វែងរកក្នុងបណ្ណាល័យ")}</span><a class="btn btn-1 ff" href="#">${L("Login", "ចូលគណនី")}</a></div></div></header>
  <header class="phonehead"><div class="page">${logo}<button type="button" class="iconbtn ff" data-theme-btn aria-label="${L("Switch light or dark theme", "ប្ដូររូបរាងភ្លឺ ឬងងឹត")}">${ic("moon")}</button></div></header>
  <main id="main">${content}</main>
  <footer class="foot"><div class="page"><span>${L("PTEC Library · Phnom Penh Teacher Education College", "បណ្ណាល័យ វ.គ.ភ · វិទ្យាស្ថានគរុកោសល្យរាជធានីភ្នំពេញ")}</span><span>${L("The site's footer stays as it is", "ផ្នែកខាងក្រោមនៃគេហទំព័រមិនផ្លាស់ប្ដូរទេ")}</span></div></footer>
  ${dock}
  <nav class="tabbar" aria-label="${L("Main navigation", "ការរុករកមេ")}">${[["house", L("Home", "ទំព័រដើម")], ["compass", L("Explore", "រុករក"), 1], ["search", L("Search", "ស្វែងរក")], ["bookmark", L("Saved", "រក្សាទុក")], ["menu", L("More", "បន្ថែម")]].map(([i, t, on]) => `<a class="ff" href="${on ? link("list") : "#"}"${on ? ' aria-current="true"' : ""}>${ic(i)}${t}</a>`).join("")}</nav>`;
  syncLang();
}
if (Q.get("theme") === "dark") document.documentElement.classList.add("dark");
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-theme-btn]")) document.documentElement.classList.toggle("dark");
  const a = e.target.closest('a[href="#"]'); if (a) { e.preventDefault(); toast(L("This page is not part of the mockup.", "ទំព័រនេះមិនមែនជាផ្នែកនៃគំរូទេ។")); }
});

/* Save, on a row and on a thesis page. Remembered while the window is open. */
let SAVED; try { SAVED = new Set(JSON.parse(sessionStorage.getItem("mock-saved") || "[]")); } catch { SAVED = new Set(); }
const saveBtn = (t) => { const on = SAVED.has(t.id); return `<button type="button" class="btn-q ff" data-save="${t.id}" aria-pressed="${on}">${ic("bookmark")}<span>${on ? L("Saved", "បានរក្សាទុក") : L("Save", "រក្សាទុក")}</span><span class="sr">: ${esc(t.title)}</span></button>`; };
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-save]"); if (!b) return;
  const id = b.dataset.save, on = !SAVED.has(id); on ? SAVED.add(id) : SAVED.delete(id);
  try { sessionStorage.setItem("mock-saved", JSON.stringify([...SAVED])); } catch { /* fine */ }
  $$(`[data-save="${id}"]`).forEach((x) => { x.setAttribute("aria-pressed", on); $("span", x).textContent = on ? L("Saved", "បានរក្សាទុក") : L("Save", "រក្សាទុក"); });
});
