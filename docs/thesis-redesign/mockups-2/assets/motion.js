/* Motion that CSS alone cannot do: it watches what an action changed and shows where things went.
   Taking this file away changes nothing else: every screen works the same without it. */
"use strict";
const EASE = "cubic-bezier(.22, 1, .36, 1)";
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const move = (el, frames, duration = 180) => { if (el && !still()) el.animate(frames, { duration, easing: EASE, fill: "backwards" }); };
const rise = (el, duration = 200, y = 4) => move(el, [{ opacity: 0, transform: `translateY(${y}px)` }, {}], duration);
const fade = (el, from = 0, duration = 180) => move(el, [{ opacity: from }, {}], duration);
const NOW = '[aria-selected="true"], [aria-pressed="true"], [aria-current]';

/* One marker glides from the old tab (or section) to the new one. */
function glide(box, old) {
  const to = $(NOW, box); if (!to || !old || still()) return;
  $(".marker", box)?.remove();
  const b = box.getBoundingClientRect(), n = to.getBoundingClientRect(), side = box.matches(".toc");
  if (!n.width || (old.left === n.left && old.top === n.top)) return;
  const x = (r) => r.left - b.left - box.clientLeft + box.scrollLeft, y = (r) => r.top - b.top - box.clientTop + box.scrollTop;
  const m = document.createElement("span"); m.className = "marker"; m.setAttribute("aria-hidden", "true");
  m.style.cssText = side ? `width:2px;height:${n.height}px` : `height:2px;width:${n.width}px`;
  box.append(m); box.classList.add("gliding");
  const at = (r) => (side ? `translate(${x(r)}px, ${y(r)}px) scaleY(${r.height / n.height})` : `translate(${x(r)}px, ${y(n) + n.height - 2}px) scaleX(${r.width / n.width})`);
  const a = m.animate([{ transform: at(old) }, { transform: at(n) }], { duration: 220, easing: EASE, fill: "both" });
  a.onfinish = () => { m.remove(); if (!$(".marker", box)) box.classList.remove("gliding"); };
}
/* Where the line is now: on the gliding marker if one is still on its way. */
const lineAt = (box) => { const m = $(".marker", box), t = $(NOW, box); if (!t) return null; const r = t.getBoundingClientRect(); if (!m) return r; const k = m.getBoundingClientRect(); return box.matches(".toc") ? { left: r.left, top: k.top, height: k.height, width: r.width } : { left: k.left, top: r.top, height: r.height, width: k.width }; };

/* "On this page" follows the reader. */
$$(".toc, .sectabs > div").forEach((box) => {
  let last = lineAt(box), el = $(NOW, box);
  new MutationObserver(() => { const now = $(NOW, box); if (!now || now === el) return; const from = $(".marker", box) ? lineAt(box) : el.getBoundingClientRect(); el = now; last = from; glide(box, last); }).observe(box, { subtree: true, attributeFilter: ["aria-current"] });
});

/* Look before the click, look again before the next picture is drawn, and move what changed. */
document.addEventListener("click", (e) => {
  const b = e.target.closest("button, a"); if (!b || still()) return;
  const x = b.dataset, after = (fn) => requestAnimationFrame(fn);
  const tabs = b.closest(".ttabs, .scrollx, .tabs");
  if (tabs && b.matches('[role="tab"], [data-abs]')) {
    const from = lineAt(tabs), was = $(NOW, tabs)?.textContent, again = tabs.id || tabs.className.split(" ")[0];
    after(() => { const box = tabs.isConnected ? tabs : $("." + again); if (!box || $(NOW, box)?.textContent === was) return; glide(box, from); if (box.matches(".tabs")) rise($("#tabp")); else fade($(box.matches(".ttabs") ? "#abs" : "#ctp")); });
  }
  if (x.save) after(() => { if (b.getAttribute("aria-pressed") === "true") { b.classList.remove("swell"); void b.offsetWidth; b.classList.add("swell"); } });
  if (b.id === "copy") { const svg = b.querySelector("svg"), old = svg.outerHTML; if (b.classList.contains("tick")) return; b.style.minWidth = b.offsetWidth + "px"; svg.outerHTML = ic("check"); b.classList.add("tick"); setTimeout(() => { b.querySelector("svg").outerHTML = old; b.classList.remove("tick"); }, 1800); }
  if (b.id === "more-btn") after(() => fade($("#more-authors")));
  if (b.id === "kwbtn") after(() => fade($("#kws")));
  if (b.id === "readall") after(() => fade($("#abs"), 0.5));
  if (b.id === "allrefs") after(() => $$("[data-more]").forEach((li) => fade(li)));
  if (b.id === "fopen" || b.id === "fclose") after(() => { const f = $("#filters.open"); f && rise(f, 200, -8); });
  if (b.id === "more") after(() => rise($("#morebox"), 200, -4));
  if (x.goto) after(() => { const el = document.activeElement?.closest(".erow, .filebox, .sel, .in, .stackf > div") ; el && light(el); });
  if (b.id === "addc" || x.ay) after(() => rise($(".addf"), 200, -4));
  /* A row that changes place slides there, and is tinted for a moment. */
  if (x.mv || x.del) {
    const sel = x.mv === "contents" || x.del === "contents" ? ".toce:not(.lh)" : ".erow", rows = $$(sel, b.closest(".stackf")), tops = rows.map((r) => r.getBoundingClientRect().top), i = +x.i, j = i + +(x.by || 0), y0 = scrollY;
    after(() => { const now = $$(sel, $("#tabp")).filter((r) => !x.del || true); now.forEach((r, k) => { const from = x.del ? tops[k < i ? k : k + 1] : tops[k === j ? i : k === i ? j : k]; if (from == null) return; const d = from - r.getBoundingClientRect().top - (scrollY - y0); if (Math.abs(d) > 1) move(r, [{ transform: `translateY(${d}px)` }, { transform: "none" }], 240); }); if (x.mv && now[j]) light(now[j]); });
  }
  if (x.add) after(() => { const r = $$(x.add === "contents" ? ".toce:not(.lh)" : ".erow.many", $("#tabp")).pop(); r && rise(r, 200, -4); });
}, true);
function light(el) { el.classList.remove("lit"); void el.offsetWidth; el.classList.add("lit"); setTimeout(() => el.classList.remove("lit"), 1600); }

/* New results take the old ones' place: a short dim, never a blank page. */
const results = $("#listing") || $("#out") || $("#list");
if (results) {
  const sign = () => $$(".tl .t, .ygroup .t, tbody .at", results).map((a) => a.textContent).join("|");
  let last = sign(), bar = !!$(".bulk"), chips = $$(".applied button", results).length;
  new MutationObserver(() => {
    const now = sign(); if (now !== last) { last = now; $$(".tl, .ygroup, tbody, .cards", results).forEach((el) => fade(el, 0.4)); }
    const b = $(".bulk"); if (b && !bar) rise(b, 200, 12); bar = !!b;
    const c = $$(".applied button", results).length; if (c > chips) { const all = $$("[data-rm]", results); fade(all[all.length - 1]); } chips = c;
  }).observe(results, { childList: true });
}
