// Design reference only: the script that plays the motion in the mockup. Read it for timing, distance
// and order. Do not copy it into the app: it edits the DOM directly, and React must own the DOM there.
motion(root) {
const T = __T__, km = __KM__, E = 'cubic-bezier(.22,1,.36,1)';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const go = (el, frames, ms, opt = {}) => calm() ? null : el.animate(frames, { duration: ms, easing: E, fill: 'backwards', ...opt });
const after = (a, fn) => { if (a) a.onfinish = fn; else fn(); };
const all = (s, r = root) => [...r.querySelectorAll(s)];
const fade = (el, y = 6) => go(el, [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: 'none' }], 180);
const lift = (nodes, change) => { const was = new Map(nodes.map((n) => [n, n.offsetParent ? n.getBoundingClientRect().top : null])); change(); nodes.forEach((n) => { if (!n.offsetParent) return; const w = was.get(n), d = w === null ? 0 : w - n.getBoundingClientRect().top; if (w === null) fade(n); else if (d) go(n, [{ transform: `translateY(${d}px)` }, { transform: 'none' }], 240); }); };
const TICK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="m5 12.5 4.500 4.500L19 7.500"></path></svg>';
const say = document.createElement('p'); say.setAttribute('role', 'status'); say.style.cssText = 'position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%)'; root.append(say);
const tick = (b) => { const p = b.querySelector('path'); if (p && !calm()) { p.setAttribute('stroke-dasharray', '24'); go(p, [{ strokeDashoffset: 24 }, { strokeDashoffset: 0 }], 240); } };

const marked = (box, items, side, paint, chosen) => {
  const bar = document.createElement('span'); bar.setAttribute('aria-hidden', 'true'); bar.dataset.marker = side;
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  bar.style.cssText = 'position:absolute;background:#1E3A8A;pointer-events:none;'; box.append(bar);
  let on = Math.max(0, items.findIndex((x) => x.style.fontWeight === '600'));
  const at = (i) => { const o = box.getBoundingClientRect(), r = items[i].getBoundingClientRect(); return side === 'left' ? { left: r.left - o.left + box.scrollLeft - box.clientLeft, top: r.top - o.top - box.clientTop, width: 2, height: r.height } : { left: r.left - o.left + box.scrollLeft - box.clientLeft, top: r.bottom - o.top - 2 - box.clientTop, width: r.width, height: 2 }; };
  const put = (i) => { const a = at(i); for (const k in a) bar.style[k] = a[k] + 'px'; return a; };
  const set = (i) => { if (i === on || i < 0) return; const a = at(on); on = i; items.forEach((x, k) => paint(x, k === i)); const b = put(i); go(bar, [{ transformOrigin: '0 0', transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(${a.width / b.width},${a.height / b.height})` }, { transformOrigin: '0 0', transform: 'none' }], 220); };
  items.forEach((x, k) => { paint(x, k === on); x.addEventListener('click', (e) => { e.preventDefault(); set(k); chosen(k); }); });
  put(on); document.fonts?.ready.then(() => put(on)); addEventListener('resize', () => put(on)); return set;
};

all('[role=group]').forEach((g) => {
  const b = all('button[aria-pressed]', g); if (b.length < 2) return;
  const sec = g.closest('section'), cite = b[0].textContent === 'APA', p = cite ? g.parentElement.nextElementSibling : g.parentElement.nextElementSibling, alt = p.cloneNode(false); alt.style.display = 'none'; p.after(alt);
  marked(g, b, 'under', (x, on) => { x.setAttribute('aria-pressed', on); x.style.boxShadow = 'none'; x.style.color = on ? '#1E3A8A' : '#59677E'; x.style.fontWeight = on ? 600 : 400; }, (k) => {
    if (k) { alt.innerHTML = cite ? T.cite[k - 1] : T.abs; if (!cite) alt.lang = 'km'; alt.style.whiteSpace = cite && k > 2 ? 'pre-wrap' : ''; }
    alt.style.display = k ? '' : 'none'; p.style.display = k ? 'none' : '';
    go(k ? alt : p, [{ opacity: 0 }, { opacity: 1 }], 180);
  });
});

all('nav').forEach((nav) => {
  const links = all('a', nav), rail = links.some((a) => /(^| )2px 0px 0px/.test(a.style.boxShadow) || a.style.boxShadow.includes('inset 2px 0')), tabs = nav.getAttribute('aria-label') === T.sections;
  if (!rail && !tabs) return;
  if (rail) { const side = nav.closest('aside'); if (side) { side.style.position = 'sticky'; side.style.top = '24px'; side.style.alignSelf = 'flex-start'; } }
  if (tabs) { nav.style.position = 'sticky'; nav.style.top = '0'; nav.style.zIndex = 5; nav.style.background = '#F3F4F6'; }
  const heads = all('article h2,main section h2,h1'), target = (a) => heads.find((h) => h.textContent.trim().startsWith(a.textContent.trim())) || (links.indexOf(a) === 0 ? heads.find((h) => h.localName === 'h1') : null);
  let hold = 0;
  const set = marked(nav, links, rail ? 'left' : 'under', (x, on) => { x.style.boxShadow = rail ? 'inset 1px 0 0 #DDE1E7' : 'none'; x.style.color = on ? '#1E3A8A' : rail ? '#475569' : '#59677E'; x.style.fontWeight = on ? 600 : 400; on ? x.setAttribute('aria-current', 'location') : x.removeAttribute('aria-current'); }, (k) => {
    const h = target(links[k]); if (!h) return; hold = Date.now() + 900; h.style.scrollMarginTop = '72px'; h.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  });
  addEventListener('scroll', () => { if (Date.now() < hold) return; let c = 0; links.forEach((a, k) => { const h = target(a); if (h && h.getBoundingClientRect().top < 160) c = k; }); set(c); }, { passive: true });
});

all('main button,main a').forEach((b) => {
  const t = b.textContent.trim(), word = b.lastChild; if (word?.nodeType !== 3) return;
  if (t === T.save && b.localName === 'button' && b.querySelector('svg')) b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true', i = b.querySelector('svg'); b.setAttribute('aria-pressed', on); i.style.fill = on ? '#DDB022' : 'none'; word.data = on ? T.saved : T.save; go(i, [{ transform: 'scale(.7)' }, { transform: 'scale(1.15)', offset: .6 }, { transform: 'none' }], 240); });
  if (t === T.copy) b.addEventListener('click', (e) => { e.preventDefault(); if (b.dataset.busy) return; b.dataset.busy = 1; b.style.minWidth = b.offsetWidth + 'px'; const i = b.querySelector('svg'), s = document.createElement('span'); s.style.display = 'flex'; s.innerHTML = TICK; i.style.display = 'none'; b.prepend(s); tick(s); word.data = T.copied; say.textContent = T.copied; setTimeout(() => { s.remove(); i.style.display = ''; word.data = T.copy; say.textContent = ''; delete b.dataset.busy; }, 1800); });
  if (t === T.change && b.localName === 'button' && !b.querySelector('svg')) b.addEventListener('click', () => { if (b.dataset.busy) return; b.dataset.busy = 1; b.style.minWidth = b.offsetWidth + 'px'; word.data = T.saving; const s = document.createElement('span'); s.style.cssText = 'width:13px;height:13px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%'; b.prepend(s); go(s, [{ transform: 'none' }, { transform: 'rotate(1turn)' }], 800, { easing: 'linear', iterations: Infinity }); setTimeout(() => { s.getAnimations().forEach((a) => a.cancel()); s.style.cssText = 'display:flex'; s.innerHTML = TICK; tick(s); word.data = T.saved2; say.textContent = T.saved2; }, 900); setTimeout(() => { s.remove(); word.data = T.change; say.textContent = ''; delete b.dataset.busy; }, 2900); });
});

const box = root.querySelector('article [role=dialog]');
if (box && box.style.position === 'absolute' && !root.querySelector('[data-full]')) {
  const nums = all('article a[aria-label]').filter((a) => /^\d+$/.test(a.textContent.trim())), list = all('article ol>li'), title = box.querySelector('strong'), body = box.querySelector('p'), pre = title.textContent.replace(/\d+\s*$/, '');
  let cur = nums.find((n) => n.nextElementSibling === box); box.tabIndex = -1; box.style.transformOrigin = '24px 0';
  let pin = false, timer = 0;
  const paint = (n, on) => { n.style.background = on ? '#1E3A8A' : '#E8ECF6'; n.style.color = on ? '#FFFFFF' : '#1E3A8A'; };
  const shut = (focus) => { clearTimeout(timer); if (!cur) return; const c = cur; cur = null; pin = false; paint(c, false); after(go(box, [{ opacity: 1 }, { opacity: 0 }], 100), () => { if (!cur) box.style.display = 'none'; }); if (focus) c.focus({ preventScroll: true }); };
  const show = (n) => {
    clearTimeout(timer); if (cur === n) return; nums.forEach((x) => paint(x, x === n)); cur = n; pin = false;
    const k = +n.textContent, src = list[k - 1]; title.textContent = pre + k; if (src) body.innerHTML = src.querySelector('span span')?.innerHTML ?? body.innerHTML;
    box.style.display = ''; const o = box.offsetParent.getBoundingClientRect(), r = n.getBoundingClientRect(), lim = root.querySelector('article').getBoundingClientRect(), left = Math.max(lim.left, Math.min(r.left - 24, lim.right - box.offsetWidth)); box.style.left = left - o.left + 'px'; box.style.top = r.bottom - o.top + 8 + 'px'; box.style.transformOrigin = r.left - left + 8 + 'px 0';
    go(box, [{ opacity: 0, transform: 'scale(.97) translateY(-4px)' }, { opacity: 1, transform: 'none' }], 160);
  };
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  const leave = (e) => { if (e.pointerType === 'mouse' && !pin) later(() => shut(false), 250); };
  nums.forEach((n) => {
    n.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !(pin && cur !== n)) later(() => show(n), cur ? 60 : 120); });
    n.addEventListener('pointerleave', leave);
    n.addEventListener('click', (e) => { e.preventDefault(); if (cur === n && pin) return shut(true); show(n); pin = true; box.focus({ preventScroll: true }); });
  });
  box.addEventListener('pointerenter', () => clearTimeout(timer)); box.addEventListener('pointerleave', leave);
  document.addEventListener('pointerdown', (e) => { if (cur && !box.contains(e.target) && !nums.includes(e.target)) shut(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) shut(pin); });
  nums.forEach((x) => paint(x, false)); cur = null; box.style.display = 'none'; const gap = box.closest('section').lastElementChild; if (gap.style.height === '176px') gap.style.display = 'none';
  box.querySelector('button').addEventListener('click', () => shut(true));
  /* "Show in the list": the entry is lit for a moment */
  const links = all('a', box); links[links.length - 1].addEventListener('click', (e) => { e.preventDefault(); const li = list[parseInt(title.textContent.match(/\d+/)[0]) - 1]; shut(false); li.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'center' }); if (calm()) { li.style.background = '#FBF3D6'; setTimeout(() => { li.style.background = ''; }, 1600); } else go(li, [{ backgroundColor: '#FBF3D6' }, { backgroundColor: '#FBF3D6', offset: .4 }, { backgroundColor: 'transparent' }], 1600, { easing: 'ease' }); });
}

all('figure a').filter((a) => a.textContent.trim() === T.full).forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault(); e.stopPropagation(); const fig = a.closest('figure'), pic = fig.querySelector('table') || [...fig.children].find((x) => x.localName === 'svg');
  const veil = document.createElement('div'), pan = document.createElement('div'), cap = fig.querySelector('figcaption').cloneNode(true), x = document.createElement('button'), im = pic.cloneNode(true);
  veil.dataset.full = 1; veil.style.cssText = 'position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:24px;box-sizing:border-box'; const bg = document.createElement('div'); bg.style.cssText = 'position:absolute;inset:0;background:rgba(11,21,48,.7)';
  pan.setAttribute('role', 'dialog'); pan.setAttribute('aria-modal', 'true'); pan.setAttribute('aria-label', cap.textContent); pan.style.cssText = 'position:relative;box-sizing:border-box;width:min(1100px,100%);background:#FFFFFF;border-radius:12px;padding:20px 24px 24px;color:#0B1530';
  x.type = 'button'; x.setAttribute('aria-label', T.close); x.innerHTML = TICK.replace('m5 12.5 4.500 4.500L19 7.500', 'M6 6l12 12M18 6 6 18'); x.style.cssText = 'position:absolute;right:10px;top:10px;width:44px;height:44px;border:0;background:transparent;cursor:pointer;color:#59677E;display:grid;place-items:center';
  cap.style.margin = '0 48px 16px 0'; if (im.localName === 'svg') { im.style.width = '100%'; im.style.height = 'auto'; im.style.maxHeight = '68vh'; }
  pan.append(cap, im, x); veil.append(bg, pan); root.append(veil);
  const f = fig.getBoundingClientRect(), g = pan.getBoundingClientRect(), from = { transformOrigin: '0 0', transform: `translate(${f.left - g.left}px,${f.top - g.top}px) scale(${f.width / g.width},${f.height / g.height})`, opacity: .4 }, to = { transformOrigin: '0 0', transform: 'none', opacity: 1 };
  go(bg, [{ opacity: 0 }, { opacity: 1 }], 200); go(pan, [from, to], 260); x.focus({ preventScroll: true });
  let done = false; const end = () => { if (done) return; done = true; go(bg, [{ opacity: 1 }, { opacity: 0 }], 180, { fill: 'both' }); after(go(pan, [to, { ...from, opacity: 0 }], 180, { fill: 'both' }), () => { veil.remove(); a.focus({ preventScroll: true }); }); };
  x.onclick = end; bg.onclick = end; veil.onkeydown = (k) => { if (k.key === 'Escape') end(); if (k.key === 'Tab') { k.preventDefault(); x.focus(); } };
}));

const res = all('section').find((s) => s.getAttribute('aria-label') === T.results), sets = all('aside fieldset');
if (res && sets.length) {
  const ol = res.querySelector('ol'), rows = [...ol.children], n = res.querySelector('p'), full = n.textContent, pages = all('nav', res).pop(), pager = pages && (pages.parentElement === res ? pages : pages.parentElement), none = document.createElement('p'); none.textContent = T.none; none.style.cssText = 'display:none;padding:32px 0;color:#59677E'; ol.after(none); let run = 0;
  const label = (i) => i.closest('label').querySelector('span').textContent.trim();
  const keep = (li) => sets.every((f, k) => { const on = all('input:checked', f); return !on.length || on.some((i) => k === 0 ? li.querySelector('strong') : k === sets.length - 1 ? li.querySelector('span').textContent.split(' · ')[0].trim() === label(i) : li.textContent.includes(label(i))); });
  sets.forEach((f) => f.addEventListener('change', () => {
    const me = ++run; ol.style.opacity = .5; ol.style.transition = calm() ? '' : 'opacity 120ms ease';
    setTimeout(() => { if (me !== run) return; const any = all('aside fieldset input:checked').length; lift(rows, () => rows.forEach((li) => { li.style.display = keep(li) ? '' : 'none'; })); const c = rows.filter((li) => li.style.display !== 'none').length; none.style.display = c ? 'none' : ''; ol.style.opacity = 1; n.textContent = any ? full.replace(/\d+/, c).replace(/^1 articles/, '1 article') : full; n.setAttribute('role', 'status'); if (pager) pager.style.display = any ? 'none' : ''; }, calm() ? 0 : 200);
  }));
}

all('[role=switch]').forEach((s) => s.addEventListener('click', () => { const on = s.getAttribute('aria-checked') !== 'true', k = s.firstElementChild; s.setAttribute('aria-checked', on); s.style.background = on ? '#4F46E5' : '#94A3B8'; s.style.justifyContent = on ? 'flex-end' : 'flex-start'; go(k, [{ transform: `translateX(${on ? -16 : 16}px)` }, { transform: 'none' }], 160); }));
all('main ol').forEach((ol) => { const rows = () => [...ol.children]; if (!rows().every((r) => r.querySelectorAll('button[aria-label]').length === 2) || !rows().length) return;
  const tidy = () => rows().forEach((r, i, a) => { r.firstElementChild.textContent = i + 1; const [u, d] = r.querySelectorAll('button'); u.disabled = !i; d.disabled = i === a.length - 1; [u, d].forEach((b) => { b.style.opacity = 1; b.style.color = b.disabled ? '#CBD5E1' : '#0B1530'; b.style.cursor = b.disabled ? 'default' : 'pointer'; }); [u, d].forEach((b) => b.setAttribute('aria-label', b.getAttribute('aria-label').replace(/\d+/, i + 1))); });
  ol.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const li = b.closest('li'), up = b === li.querySelector('button'); lift(rows(), () => { up ? li.previousElementSibling?.before(li) : li.nextElementSibling?.after(li); tidy(); }); go(li, [{ backgroundColor: '#EEF2FF' }, { backgroundColor: 'transparent' }], 700, { easing: 'ease' }); (b.disabled ? li.querySelector('button:not([disabled])') : b).focus({ preventScroll: true }); }); });
const look = all('main button').find((b) => b.textContent.trim() === T.look), found = look && look.closest('section')?.nextElementSibling;
if (found) look.addEventListener('click', () => { if (look.dataset.busy) return; look.dataset.busy = 1; const rows = all('tr', found), word = look.lastChild; look.style.minWidth = look.offsetWidth + 'px'; word.data = T.looking; found.style.opacity = .35; setTimeout(() => { delete look.dataset.busy; word.data = T.look; found.style.opacity = ''; go(found, [{ opacity: .35 }, { opacity: 1 }], 180); rows.forEach((r, i) => go(r, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 200, { delay: i * 40 })); }, 800); });
}
