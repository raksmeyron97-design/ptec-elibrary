/* The public screens: thesis, its six button areas, list, year or programme, summary. */
"use strict";
const COLLEGE = L("Phnom Penh Teacher Education College", "វិទ្យាស្ថានគរុកោសល្យរាជធានីភ្នំពេញ");
const crumb = (items, cls = "") => `<nav class="crumb ${cls}" aria-label="${L("Breadcrumb", "ផ្លូវរុករក")}">${items.map(([t, h], i) => (h ? `<a class="ff" href="${h}">${t}</a><i aria-hidden="true">/</i>` : `<span aria-current="page">${t}</span>`)).join("")}</nav>`;
const THESES = L("Theses", "និក្ខេបបទ");
const facts = (t) => [cohortName(t.cohort), N(faculty(t.faculty)?.name) || N(program(t.program).name), t.year].filter(Boolean).map(esc).join(" · ");
const usage = (t) => L(`${t.views.toLocaleString("en")} views · ${t.downloads} downloads`, `មើល ${t.views.toLocaleString("en")} ដង · ទាញយក ${t.downloads} ដង`);

/* ══ Thesis ══ */
/* What this reader may do. In the app the server decides this (lib/theses/access.ts); the page only draws the answer. */
function accessOf(t, viewer) {
  if (!t.file) return "no_file";
  if (t.override === "block") return "blocked";
  if (t.rank && t.rank <= 10 && t.override !== "allow") return "top10";
  return viewer;
}
const ACCESS = {
  sign_in: { name: L("Sign in", "ចូលគណនី"), main: [L("Sign in to read", "ចូលគណនីដើម្បីអាន"), "lock", 1], note: () => L("Reading and downloading are free. Sign in first.", "ការអាន និងការទាញយកគឺឥតគិតថ្លៃ។ សូមចូលគណនីជាមុនសិន។") },
  profile: { name: L("Profile incomplete", "ប្រវត្តិរូបមិនទាន់ពេញ"), main: [L("Read online", "អានតាមអនឡាញ"), "book-open-text", 1, "read"], second: [L("Complete profile to download", "បំពេញប្រវត្តិរូបដើម្បីទាញយក"), "user-round-pen"], note: () => L("You can read it now. Downloading needs your profile, which takes about a minute.", "អ្នកអាចអានបានឥឡូវនេះ។ ការទាញយកត្រូវការប្រវត្តិរូបរបស់អ្នក ដែលចំណាយពេលប្រហែលមួយនាទី។") },
  open: { name: L("Open", "អាចអាន និងទាញយក"), main: [L("Read online", "អានតាមអនឡាញ"), "book-open-text", 1, "read"], second: [L("Download PDF", "ទាញយក PDF"), "download", "download"], note: (t) => L(`Read it here, or download the PDF (${t.file?.size} MB).`, `អាននៅទីនេះ ឬទាញយកឯកសារ PDF (${t.file?.size} MB)។`) },
  top10: { name: L("Top 10", "កំពូល ១០"), main: [L("Contact the library", "ទាក់ទងបណ្ណាល័យ"), "mail", 0], note: (t) => L(`One of the 10 most downloaded theses (#${t.rank}), so its full text is not shared online. Ask at the library desk for the print copy.`, `និក្ខេបបទនេះស្ថិតក្នុងចំណោមនិក្ខេបបទ ១០ ដែលទាញយកច្រើនបំផុត (លេខ ${kd(t.rank)}) ដូច្នេះអត្ថបទពេញមិនចែករំលែកតាមអនឡាញទេ។ សូមសួររកច្បាប់បោះពុម្ពនៅតុបណ្ណាល័យ។`) },
  blocked: { name: L("Library block", "បណ្ណាល័យបានកំណត់"), main: [L("Contact the library", "ទាក់ទងបណ្ណាល័យ"), "mail", 0], note: () => L("The library has restricted online access to this thesis. Ask at the library desk for a copy.", "បណ្ណាល័យបានកំណត់ការអាននិក្ខេបបទនេះតាមអនឡាញ។ សូមសួររកច្បាប់ចម្លងនៅតុបណ្ណាល័យ។") },
  no_file: { name: L("No file", "គ្មានឯកសារ"), main: [L("Request a copy", "ស្នើសុំច្បាប់ចម្លង"), "mail", 0], note: () => L("The full text has not been added yet. The library can tell you if it holds a print copy.", "អត្ថបទពេញមិនទាន់បានបញ្ចូលនៅឡើយទេ។ បណ្ណាល័យអាចប្រាប់អ្នកថាមានច្បាប់បោះពុម្ពឬទេ។") },
};
function panel(t, state) {
  const a = ACCESS[state];
  const b = ([label, icon, primary, act]) => `<button type="button" class="btn ${primary === 1 ? "btn-1" : "btn-2"} ff" data-act="${act || (typeof primary === "string" ? primary : "leave")}">${ic(icon)}${label}</button>`;
  return `<div class="panel-btns">${b(a.main)}${a.second ? b(a.second) : ""}</div><p class="panel-note">${a.note(t)}</p>
  <div class="quiet3">${saveBtn(t)}<button type="button" class="btn-q ff" data-act="share">${ic("share")}${L("Share", "ចែករំលែក")}</button><a class="btn-q ff" href="#cite">${ic("quote")}${L("Cite", "ដកស្រង់")}</a></div>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const act = b.dataset.act;
  if (act === "share") toast(L("Link copied", "បានចម្លងតំណ"));
  if (act === "download") toast(L("The PDF downloads here.", "ឯកសារ PDF នឹងទាញយកនៅទីនេះ។"));
  if (act === "leave") toast(L("This opens the page the site has today.", "ប៊ូតុងនេះបើកទំព័រដែលគេហទំព័រមានស្រាប់។"));
  if (act === "read") { const s = $("#full-text"); if (s) { $(".readerbox", s).hidden = false; s.scrollIntoView(); } else toast(L("The reader opens here.", "កម្មវិធីអានបើកនៅទីនេះ។")); }
});
const cover = (t) => t.cover
  ? `<div class="cover" aria-hidden="true"><div class="art"><img src="assets/img/logo.webp" alt=""><p class="k" lang="km">${esc(isKm(t.title) ? t.title : t.titleKm || "")}</p>${isKm(t.title) ? "" : `<p class="e" lang="en">${esc(t.title)}</p>`}<p class="y">${esc(t.year)}</p></div></div>`
  : `<div class="cover" aria-hidden="true"><div class="none"><img src="assets/img/logo.webp" alt=""><span>${TYPES[t.type]}</span></div></div>`;

function citations(t) {
  const y = (t.published || "").slice(0, 4), a = t.authors, title = t.title, inst = "Phnom Penh Teacher Education College", url = t.doi ? "https://doi.org/" + t.doi : "https://library.ptec.edu.kh/theses/" + t.slug;
  const inv = (n) => { if (isKm(n)) return n; const p = n.split(" "); const last = p.pop(); return `${last}, ${p.map((x) => x[0] + ".").join(" ")}`; };
  const apa = a.length > 20 ? a.slice(0, 19).map(inv).join(", ") + ", … " + inv(a[a.length - 1]) : a.length > 1 ? a.slice(0, -1).map(inv).join(", ") + ", & " + inv(a[a.length - 1]) : inv(a[0]);
  const short = a.length > 2 ? a[0] + ", et al" : a.join(" and ");
  return [["APA", `${apa} (${y}). ${title}. ${inst}. ${url}`], ["MLA", `${short}. ${title}. ${inst}, ${y}, ${url}.`], ["Chicago", `${short}. “${title}.” ${inst}, ${y}. ${url}.`], ["IEEE", `${a.length > 6 ? inv(a[0]) + " et al." : a.map(inv).join(", ")}, “${title},” ${inst}, ${y}. [Online]. Available: ${url}`],
    ["BibTeX", `@mastersthesis{sample${y},\n  title  = {${title}},\n  author = {${a.join(" and ")}},\n  school = {${inst}},\n  year   = {${y}},\n  url    = {${url}}\n}`, 1], ["RIS", `TY  - THES\n${a.map((n) => "AU  - " + n).join("\n")}\nTI  - ${title}\nPB  - ${inst}\nPY  - ${y}\nUR  - ${url}\nER  -`, 1]];
}
function related(t) {
  return PUBLIC.filter((o) => o !== t).map((o) => [o, (o.advisor === t.advisor) * 3 + (o.faculty && o.faculty === t.faculty) * 2 + (o.cohort === t.cohort && o.program === t.program)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => x[0]);
}
function thesisScreen() {
  const t = byId(Q.get("id")) || byId("t01");
  const state = accessOf(t, ["profile", "open"].includes(Q.get("viewer")) ? Q.get("viewer") : "sign_in");
  const readable = state === "open" || state === "profile";
  const rel = related(t), cites = citations(t);
  const secs = [["overview", L("Overview", "ទិដ្ឋភាពទូទៅ")], t.abstract && ["abstract", L("Abstract", "សេចក្ដីសង្ខេប")], t.contents.length && ["contents", L("Contents", "មាតិកា"), t.contents.length], t.references.length && ["references", L("References", "ឯកសារយោង"), t.references.length], ["details", L("Details", "ព័ត៌មានលម្អិត")], ["cite", L("Cite this thesis", "ដកស្រង់និក្ខេបបទនេះ"), null, L("Cite", "ដកស្រង់")], rel.length && ["related", L("Related theses", "និក្ខេបបទពាក់ព័ន្ធ"), null, L("Related", "ពាក់ព័ន្ធ")]].filter(Boolean);
  const person = (n) => `<a class="link ff" href="${link("list", { author: n })}" lang="${lang(n)}">${esc(n)}</a>`;
  const first = 3, extra = t.authors.length - first;
  const reports = t.contents.some((c) => c.authors);
  const sec = (id, title, right, inner) => `<section class="sec" id="${id}" aria-labelledby="${id}-h"><div class="sechead"><h2 class="h2" id="${id}-h">${title}</h2>${right || ""}</div>${inner}</section>`;
  const doi = t.doi && "https://doi.org/" + t.doi;
  const rows = [
    [L("Type", "ប្រភេទ"), TYPES[t.type]], [L("Degree", "សញ្ញាបត្រ"), `<a class="link ff" href="${link("browse", { program: t.program })}">${N(program(t.program).name)}</a>`],
    t.faculty && [L("Faculty / Major", "មហាវិទ្យាល័យ / ជំនាញ"), `<a class="link ff" href="${link("list", { faculty: t.faculty })}">${N(faculty(t.faculty).name)}</a>`],
    [L("Cohort", "ជំនាន់"), cohortName(t.cohort)], [L("Academic year", "ឆ្នាំសិក្សា"), `<a class="link ff" href="${link("browse", { year: t.year })}">${t.year}</a>`],
    [L("Institution", "គ្រឹះស្ថាន"), COLLEGE], [L("Language", "ភាសា"), LANGS[t.language]], t.published && [L("Published", "ថ្ងៃបោះពុម្ព"), date(t.published)], t.defended && [L("Defended", "ថ្ងៃការពារ"), date(t.defended)], t.submitted && [L("Submitted", "ថ្ងៃដាក់ស្នើ"), date(t.submitted)],
    [L("Licence", "អាជ្ញាបណ្ណ"), LICENCES[t.license]],
    [L("Full text", "អត្ថបទពេញ"), { no_file: L("Not added yet", "មិនទាន់បានបញ្ចូល"), top10: L("Print copy at the library", "ច្បាប់បោះពុម្ពនៅបណ្ណាល័យ"), blocked: L("Print copy at the library", "ច្បាប់បោះពុម្ពនៅបណ្ណាល័យ") }[state] || L(`PDF, ${t.file.pages} pages, free for signed-in readers`, `PDF ${t.file.pages} ទំព័រ ឥតគិតថ្លៃសម្រាប់អ្នកអានដែលបានចូលគណនី`)],
    [L("Usage", "ការប្រើប្រាស់"), usage(t)], doi && ["DOI", `<a class="link ff" href="#">${doi}</a>`], [L("Permanent link", "តំណអចិន្ត្រៃយ៍"), `<a class="link ff" href="${link("thesis", { id: t.id })}">https://library.ptec.edu.kh/theses/${t.slug}</a>`],
    [L("Record status", "ស្ថានភាពកំណត់ត្រា"), (t.verified ? L(`Verified by the library on ${date(t.verified)}`, `ផ្ទៀងផ្ទាត់ដោយបណ្ណាល័យនៅ ${date(t.verified)}`) : L("Not yet verified by the library. Check the authors, year and publisher before citing.", "មិនទាន់ផ្ទៀងផ្ទាត់ដោយបណ្ណាល័យទេ។ សូមពិនិត្យអ្នកនិពន្ធ ឆ្នាំ និងអ្នកបោះពុម្ព មុននឹងដកស្រង់។")) + ` <a class="link ff" href="#">${L("Report incorrect details", "រាយការណ៍ព័ត៌មានមិនត្រឹមត្រូវ")}</a>`],
  ].filter(Boolean);

  const v = Q.get("viewer") || "sign_in", st = (label, id, viewer) => [label, link("thesis", viewer ? { id, viewer } : { id }), (Q.get("id") || "t01") === id && (id !== "t01" || (viewer || "sign_in") === v)];
  site(`<article class="page"><nav class="crumb thesis" aria-label="${L("Breadcrumb", "ផ្លូវរុករក")}"><a class="back ff" href="${link("list")}">${ic("arrow-left")}${THESES}</a><a class="ff" href="#">${L("Home", "ទំព័រដើម")}</a><i aria-hidden="true">/</i><a class="ff" href="${link("list")}">${THESES}</a><i aria-hidden="true">/</i><span aria-current="page">${TYPES[t.type]}</span></nav>
  <div class="grid" style="margin-top:20px">
    <div class="rail" id="thesis-access" style="grid-row:1 / span 2">${cover(t)}${panel(t, state)}
      <nav class="toc" aria-label="${L("On this page", "នៅលើទំព័រនេះ")}"><p>${L("On this page", "នៅលើទំព័រនេះ")}</p>${secs.map(([id, label, n], i) => `<a class="ff" href="#${id}" data-sec="${id}"${i ? "" : ' aria-current="location"'}><span>${label}</span>${n ? `<span class="num">${kd(n)}</span>` : ""}</a>`).join("")}</nav></div>
    <header class="headblock" id="overview"><p class="kind">${TYPES[t.type]} · ${N(program(t.program).name)}</p>
      <h1 class="h1 ${t.title.length > 200 ? "long" : ""}" lang="${lang(t.title)}">${esc(t.title)}</h1>
      ${t.titleKm ? `<p class="par" lang="km">${esc(t.titleKm)}</p>` : ""}
      <p class="by"><span class="muted">${L("by", "ដោយ")} </span>${t.authors.slice(0, extra > 1 ? first : undefined).map(person).join(", ")}${extra > 1 ? `<span id="more-authors" hidden>, ${t.authors.slice(first).map(person).join(", ")}</span> <button type="button" class="tlink ff" id="more-btn" aria-expanded="false" aria-controls="more-authors">${L(`and ${extra} more`, `និង ${kd(extra)} នាក់ទៀត`)}</button>` : ""}</p>
      ${t.advisor ? `<p class="facts"><span class="muted">${L("Advisor", "សាស្ត្រាចារ្យណែនាំ")} </span>${person(t.advisor)}${t.coAdvisor ? `<span class="muted"> · ${L("Co-advisor", "សាស្ត្រាចារ្យណែនាំរង")} </span>${person(t.coAdvisor)}` : ""}</p>` : ""}
      <p class="facts muted">${COLLEGE} · ${facts(t)}</p>
      ${t.rank ? `<p class="rank">${ic("award")}${L(`Top 10 · #${t.rank} most downloaded`, `កំពូល ១០ · លេខ ${kd(t.rank)} ទាញយកច្រើនបំផុត`)}</p>` : ""}
    </header>
    <div class="body">
      <nav class="sectabs" aria-label="${L("On this page", "នៅលើទំព័រនេះ")}"><div>${secs.slice(1).map(([id, label, n, short], i) => `<a class="ff" href="#${id}" data-sec="${id}"${i ? "" : ' aria-current="location"'}>${short || label}${n ? ` <span class="num">${kd(n)}</span>` : ""}</a>`).join("")}</div></nav>
      ${t.abstract ? sec("abstract", L("Abstract", "សេចក្ដីសង្ខេប"), t.abstractKm ? `<div class="ttabs" role="group" aria-label="${L("Abstract language", "ភាសានៃសេចក្ដីសង្ខេប")}"><button type="button" class="ttab ff" data-abs="en" lang="en" aria-pressed="${!KM}">English</button><button type="button" class="ttab ff" data-abs="km" lang="km" aria-pressed="${KM}">ខ្មែរ</button></div>` : "",
        `<div class="prose clamp" id="abs"></div><button type="button" class="tlink readall ff" id="readall" aria-expanded="false" aria-controls="abs">${L("Read full abstract", "អានសេចក្ដីសង្ខេបពេញ")}</button>
        <p class="kw"><b>${L("Keywords", "ពាក្យគន្លឹះ")}</b><span id="kws"></span></p>`) : ""}
      ${t.contents.length ? sec("contents", L("Contents", "មាតិកា"), `<p class="small">${reports ? L(`${t.contents.length} reports`, `របាយការណ៍ ${kd(t.contents.length)}`) : L(`${t.contents.length} entries`, `${kd(t.contents.length)} ចំណុច`)} · ${L("page numbers as printed", "លេខទំព័រតាមការបោះពុម្ព")}</p>`,
        `<ol class="rows cont">${t.contents.map((c) => `<li class="${c.level === 2 ? "lv2" : ""}"><span class="n num">${kd(c.number || "")}</span><div><p class="t" lang="${lang(c.title)}">${esc(c.title)}</p>${c.authors ? `<p class="a">${esc(c.authors)}</p>` : ""}</div><span class="p num">${L("p. ", "ទំ. ")}${kd(c.page)}</span></li>`).join("")}</ol>`) : ""}
      ${readable ? sec("full-text", L("Full text", "អត្ថបទពេញ"), "", `<p style="margin-top:10px">${L("The reader opens here, on this page.", "កម្មវិធីអានបើកនៅទីនេះ លើទំព័រនេះ។")}</p><div class="readerbox" hidden>${L("Today's PDF reader opens in this place. It does not change.", "កម្មវិធីអាន PDF បច្ចុប្បន្នបើកនៅកន្លែងនេះ។ វាមិនផ្លាស់ប្ដូរទេ។")}</div>`) : ""}
      ${t.references.length ? sec("references", L("References", "ឯកសារយោង"), "", `<ol class="rows refs">${t.references.map(([r, d], i) => `<li${i >= 10 ? " hidden data-more" : ""}><span class="n num">${kd(i + 1)}</span><div><p class="rt" lang="${lang(r)}">${esc(r)}</p>${d || !isKm(r) ? `<p class="l">${d ? `<a class="link ff" href="#">https://doi.org/${d}</a>` : ""}${isKm(r) ? "" : `<a class="link ff" href="#">Google Scholar</a>`}</p>` : ""}</div></li>`).join("")}</ol>${t.references.length > 10 ? `<button type="button" class="tlink ff" id="allrefs" aria-expanded="false" style="min-height:44px">${L(`Show all ${t.references.length} references`, `បង្ហាញឯកសារយោងទាំង ${kd(t.references.length)}`)}</button>` : ""}`) : ""}
      ${sec("details", L("Details", "ព័ត៌មានលម្អិត"), "", `<dl class="det">${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl>`)}
      ${sec("cite", L("Cite this thesis", "ដកស្រង់និក្ខេបបទនេះ"), "", `<div class="scrollx" role="tablist" aria-label="${L("Citation format", "ទម្រង់ដកស្រង់")}" style="margin-top:12px">${cites.map(([f], i) => `<button type="button" role="tab" class="ttab ff" id="ct-${i}" data-cite="${i}" aria-controls="ctp" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${f}</button>`).join("")}</div><p class="cite" id="ctp" role="tabpanel" lang="${lang(t.title)}"></p><div class="row-btns"><button type="button" class="btn btn-2 ff" id="copy">${ic("copy")}<span>${L("Copy citation", "ចម្លងការដកស្រង់")}</span></button><button type="button" class="btn-q ff" id="exp">${ic("download")}<span></span></button></div>`)}
      ${rel.length ? sec("related", L("Related theses", "និក្ខេបបទពាក់ព័ន្ធ"), `<a class="tlink ff small" style="color:var(--brand)" href="${link("list")}">${L("Browse all theses", "មើលនិក្ខេបបទទាំងអស់")}</a>`, `<ul class="rows">${rel.map((o) => `<li class="srow" style="display:block"><h3 class="t" lang="${lang(o.title)}"><a class="ff" href="${link("thesis", { id: o.id })}">${esc(o.title)}</a></h3><p>${names(o.authors, 1)} · ${o.year}</p></li>`).join("")}</ul>`) : ""}
    </div></div></article>`,
  { states: [st(L("Sign in", "ចូលគណនី"), "t01"), st(L("Profile incomplete", "ប្រវត្តិរូបមិនទាន់ពេញ"), "t01", "profile"), st(L("Open", "អាចអាន"), "t01", "open"), st(L("Top 10", "កំពូល ១០"), "t04"), st(L("Library block", "បណ្ណាល័យបានកំណត់"), "t07"), st(L("No file", "គ្មានឯកសារ"), "t06"), st(L("Very long title", "ចំណងជើងវែង"), "t02"), st(L("Khmer title only", "ចំណងជើងខ្មែរ"), "t03")],
    dock: `<div class="dock" id="dock" inert>${ACCESS[state].main[2] ? `<button type="button" class="btn btn-1 ff" data-act="${ACCESS[state].main[3] || "leave"}">${ic(ACCESS[state].main[1])}${ACCESS[state].main[0]}</button>` : `<a class="btn btn-2 ff" href="#cite">${ic("quote")}${L("Cite", "ដកស្រង់")}</a>`}<button type="button" class="iconbtn ff" data-save="${t.id}" aria-pressed="${SAVED.has(t.id)}" aria-label="${L("Save", "រក្សាទុក")}">${ic("bookmark")}<span class="sr"></span></button><a class="iconbtn ff" href="#" aria-label="${L("Ask about this thesis", "សួរអំពីនិក្ខេបបទនេះ")}">${ic("sparkles")}</a></div>` });

  /* Abstract language, clamp on a phone, keywords */
  const setAbs = (l) => { const text = l === "km" && t.abstractKm ? t.abstractKm : t.abstract; const el = $("#abs"); if (!el) return; el.lang = lang(text[0]); el.innerHTML = text.map((p) => `<p>${esc(p)}</p>`).join(" "); $$("[data-abs]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.abs === l)); el.classList.add("clamp"); const r = $("#readall"); r.textContent = L("Read full abstract", "អានសេចក្ដីសង្ខេបពេញ"); r.setAttribute("aria-expanded", "false"); r.hidden = innerWidth < 1024 && el.scrollHeight <= el.clientHeight + 2; };
  setAbs(KM && t.abstractKm ? "km" : "en"); document.fonts.ready.then(() => { const el = $("#abs"); if (el && innerWidth < 1024 && el.classList.contains("clamp")) $("#readall").hidden = el.scrollHeight <= el.clientHeight + 2; });
  let allKw = false; const paintKw = () => { const list = allKw ? t.keywords : t.keywords.slice(0, 8), more = t.keywords.length - 8; draw($("#kws"), list.map((k) => `<a class="link ff" lang="${lang(k)}" href="${link("list", { keyword: k })}">${esc(k)}</a>`).join(", ") + (more > 0 ? ` <button type="button" class="tlink ff" id="kwbtn" aria-expanded="${allKw}">${allKw ? L("Show fewer", "បង្ហាញតិចជាងនេះ") : L(`and ${more} more`, `និង ${kd(more)} ទៀត`)}</button>` : "")); };
  if (t.abstract) paintKw();
  let cur = 0; const paintCite = () => { const [f, text, code] = cites[cur]; const p = $("#ctp"); p.textContent = text; p.classList.toggle("code", !!code); $$("[data-cite]").forEach((b, i) => { b.setAttribute("aria-selected", i === cur); b.tabIndex = i === cur ? 0 : -1; }); $("#exp span").textContent = L("Download", "ទាញយក") + ({ BibTeX: " .bib", RIS: " .ris" }[f] || " .txt"); };
  paintCite();
  $("#main").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.abs) setAbs(b.dataset.abs);
    if (b.id === "more-btn") { const m = $("#more-authors"), on = m.hidden; m.hidden = !on; b.setAttribute("aria-expanded", on); b.textContent = on ? L("Show fewer", "បង្ហាញតិចជាងនេះ") : L(`and ${extra} more`, `និង ${kd(extra)} នាក់ទៀត`); }
    if (b.id === "kwbtn") { allKw = !allKw; paintKw(); }
    if (b.id === "readall") { const on = $("#abs").classList.toggle("clamp"); b.setAttribute("aria-expanded", !on); b.textContent = on ? L("Read full abstract", "អានសេចក្ដីសង្ខេបពេញ") : L("Show less", "បង្ហាញតិចជាងនេះ"); }
    if (b.id === "allrefs") { const on = b.getAttribute("aria-expanded") === "false"; $$("[data-more]").forEach((li) => (li.hidden = !on)); b.setAttribute("aria-expanded", on); b.textContent = on ? L("Show fewer", "បង្ហាញតិចជាងនេះ") : L(`Show all ${t.references.length} references`, `បង្ហាញឯកសារយោងទាំង ${kd(t.references.length)}`); }
    if (b.dataset.cite) { cur = +b.dataset.cite; paintCite(); }
    if (b.id === "copy") { navigator.clipboard?.writeText(cites[cur][1]).catch(() => {}); $("span", b).textContent = L("Copied", "បានចម្លង"); setTimeout(() => ($("span", b).textContent = L("Copy citation", "ចម្លងការដកស្រង់")), 1800); }
    if (b.id === "exp") toast(L("The file downloads here.", "ឯកសារនឹងទាញយកនៅទីនេះ។"));
  });
  /* "On this page" follows the reader; the phone dock comes in once the button has scrolled away. */
  const spy = () => {
    let now = secs[0][0]; for (const [id] of secs) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top <= 170) now = id; }
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) now = secs[secs.length - 1][0];
    $$("[data-sec]").forEach((a) => { const on = a.dataset.sec === now || (now === "overview" && a.closest(".sectabs") && a.dataset.sec === secs[1][0]); on ? a.setAttribute("aria-current", "location") : a.removeAttribute("aria-current"); if (on && a.closest(".sectabs")) { const box = a.parentElement; box.scrollLeft = Math.max(0, a.offsetLeft - box.offsetLeft - 40); } });
    const btn = $("#thesis-access .panel-btns").getBoundingClientRect(), foot = $(".foot").getBoundingClientRect(); $("#dock").inert = !(btn.bottom < 60 && foot.top > innerHeight - 40);
  };
  addEventListener("scroll", () => requestAnimationFrame(spy), { passive: true }); spy();
}
function statesScreen() {
  const list = [["sign_in", "t01"], ["profile", "t01"], ["open", "t01"], ["top10", "t04"], ["blocked", "t07"], ["no_file", "t06"]];
  site(`<div class="page">${crumb([[THESES, link("list")], [L("Six button areas", "តំបន់ប៊ូតុងទាំងប្រាំមួយ")]])}<h1 class="h1" style="margin-top:12px">${L("The thesis page's button area, in all six states", "តំបន់ប៊ូតុងនៃទំព័រនិក្ខេបបទ ក្នុងស្ថានភាពទាំងប្រាំមួយ")}</h1><p class="intro-line">${L("One main button, one sentence on what this reader may do, then Save, Share and Cite. When the file may not be shared, the button is outlined and nothing offers a PDF.", "ប៊ូតុងមេមួយ ប្រយោគមួយប្រាប់អ្វីដែលអ្នកអានអាចធ្វើបាន បន្ទាប់មក រក្សាទុក ចែករំលែក និងដកស្រង់។ ពេលមិនអាចចែករំលែកឯកសារ គ្មានអ្វីផ្ដល់ PDF ទេ។")}</p>
  <div class="six">${list.map(([s, id]) => `<section><h2>${ACCESS[s].name}</h2>${panel(byId(id), s)}<a class="link small ff" href="${link("thesis", s === "profile" || s === "open" ? { id, viewer: s } : { id })}">${L("Open the page in this state", "បើកទំព័រក្នុងស្ថានភាពនេះ")}</a></section>`).join("")}</div></div>`);
}

/* ══ List ══ */
const KEYS = ["program", "faculty", "cohort", "year", "pdf"];
const val = (t, k) => ({ program: t.program, faculty: t.faculty, cohort: t.cohort && String(t.cohort), year: t.year, pdf: t.file ? "1" : null, author: null }[k]);
function matches(t, f, skip) {
  for (const k of KEYS) if (k !== skip && f[k].length && !f[k].includes(val(t, k))) return false;
  if (f.author && !t.authors.includes(f.author)) return false;
  if (f.advisor && t.advisor !== f.advisor && t.coAdvisor !== f.advisor) return false;
  if (f.keyword && !t.keywords.includes(f.keyword)) return false;
  if (f.q) { const hay = [t.title, t.titleKm, ...t.authors, t.advisor, t.coAdvisor, ...t.keywords, t.doi].join(" ").toLowerCase(); if (!f.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false; }
  return true;
}
const thesisRow = (t) => `<li class="trow"><h3 class="t" lang="${lang(t.title)}"><a class="ff" href="${link("thesis", { id: t.id })}">${esc(t.title)}</a></h3>
  <p class="au">${names(t.authors, 3)}</p><p class="fa">${facts(t)}</p>${t.advisor ? `<p class="fa"><span class="muted">${L("Advisor", "សាស្ត្រាចារ្យណែនាំ")}</span> ${name(t.advisor)}</p>` : ""}
  ${t.abstract ? `<p class="ab" lang="${lang((KM && t.abstractKm ? t.abstractKm : t.abstract)[0])}">${esc((KM && t.abstractKm ? t.abstractKm : t.abstract)[0])}</p>` : ""}
  <div class="ft"><p class="us">${usage(t)}</p><span class="sv">${saveBtn(t)}</span></div></li>`;
function groupCount(key) { const m = {}; PUBLIC.forEach((t) => { const v = val(t, key); if (v) m[v] = (m[v] || 0) + 1; }); return m; }
function browseLines() {
  const y = groupCount("year"), p = groupCount("program");
  const row = (label, list) => `<p><span class="muted">${label}</span> ${list.join(" · ")}</p>`;
  return `<div class="after"><p>${L("This collection is growing.", "បណ្ដុំនេះកំពុងរីកចម្រើន។")} <b>${L("Finished your own thesis?", "បានបញ្ចប់និក្ខេបបទរបស់អ្នកហើយ?")}</b> <a class="ff" href="#">${L("Deposit your thesis", "ដាក់និក្ខេបបទរបស់អ្នក")}</a></p>
  ${row(L("Browse by year:", "មើលតាមឆ្នាំ៖"), Object.keys(y).sort().reverse().map((k) => `<span class="nowrap"><a class="ff" href="${link("browse", { year: k })}">${k}</a> (${y[k]})</span>`))}
  ${row(L("Browse by programme:", "មើលតាមកម្មវិធីសិក្សា៖"), Object.keys(p).map((k) => `<span><a class="ff" href="${link("browse", { program: k })}">${N(program(k).name)}</a> (${p[k]})</span>`))}
  <p><a class="ff" href="${link("summary")}">${L("One index of every thesis", "បញ្ជីសង្ខេបនៃនិក្ខេបបទទាំងអស់")}</a></p></div>`;
}
function listScreen() {
  const PER = 10;
  const f = { q: Q.get("q") || "", author: Q.get("author") || "", advisor: Q.get("advisor") || "", keyword: Q.get("keyword") || "", sort: Q.get("sort") || "newest", page: +Q.get("page") || 1 };
  KEYS.forEach((k) => (f[k] = Q.getAll(k)));
  let open = Q.get("filters") === "open", error = Q.get("state") === "error";
  const on = (test) => test;
  const states = [[L("All", "ទាំងអស់"), link("list"), !location.search.replace(/[?&]bar=0/, "")], [L("Filters applied", "បានត្រង"), link("list") + "?faculty=primary&faculty=math&year=2024-2025&year=2025-2026", on(Q.has("faculty") && !open)], [L("Phone filters open", "តម្រងទូរសព្ទបើក"), link("list") + "?faculty=primary&filters=open", open], [L("No results", "គ្មានលទ្ធផល"), link("list", { q: "astronomy" }), Q.has("q")], [L("One thesis", "និក្ខេបបទមួយ"), link("list", { author: "Kimsan Sample" }), Q.has("author")], [L("Could not load", "ផ្ទុកមិនបាន"), link("list", { state: "error" }), error]];
  site(`<section class="hero" aria-labelledby="lt"><div class="ph"></div><div class="veil"></div><div class="page">${crumb([[L("Home", "ទំព័រដើម"), "#"], [L("Digital Library", "បណ្ណាល័យឌីជីថល"), "#"], [THESES]])}
    <h1 id="lt">${L("Theses and <em>research</em>", "និក្ខេបបទ និង<em>ការស្រាវជ្រាវ</em>")}</h1><p class="intro">${L("Research by PTEC student teachers. Read it online once you sign in.", "ស្នាដៃស្រាវជ្រាវរបស់គរុនិស្សិត វ.គ.ភ។ អានតាមអនឡាញបាន ពេលអ្នកចូលគណនី។")}</p>
    <form class="sframe" role="search" id="sf"><div class="sbar">${ic("search")}<input type="search" name="q" id="q" value="${esc(f.q)}" autocomplete="off" aria-label="${L("Search theses", "ស្វែងរកនិក្ខេបបទ")}" placeholder="${L("Title, author, advisor or keyword", "ចំណងជើង អ្នកនិពន្ធ ឬពាក្យគន្លឹះ")}"><button type="submit" class="ff">${ic("search")}<span>${L("Search", "ស្វែងរក")}</span></button></div></form></div></section>
    <div class="page"><div id="listing"></div></div>`, { states });

  const LABEL = { program: L("Programme", "កម្មវិធីសិក្សា"), faculty: L("Faculty / Major", "មហាវិទ្យាល័យ / ជំនាញ"), cohort: L("Cohort", "ជំនាន់"), year: L("Academic year", "ឆ្នាំសិក្សា"), pdf: L("Full text", "អត្ថបទពេញ"), author: L("Author", "អ្នកនិពន្ធ"), advisor: L("Advisor", "សាស្ត្រាចារ្យណែនាំ"), keyword: L("Keyword", "ពាក្យគន្លឹះ"), q: L("Search", "ស្វែងរក") };
  const show = (k, v) => ({ program: () => N(program(v)?.name), faculty: () => N(faculty(v)?.name), cohort: () => cohortName(v), pdf: () => L("PDF in the library", "មាន PDF ក្នុងបណ្ណាល័យ") }[k]?.() || v);
  const go = () => {
    const p = new URLSearchParams(); if (f.q) p.set("q", f.q); KEYS.forEach((k) => f[k].forEach((v) => p.append(k, v))); ["author", "advisor", "keyword"].forEach((k) => f[k] && p.set(k, f[k])); if (f.sort !== "newest") p.set("sort", f.sort); if (f.page > 1) p.set("page", f.page);
    address(p); paint();
  };
  function paint() {
    const found = sorted(PUBLIC.filter((t) => matches(t, f)), f.sort), pages = Math.ceil(found.length / PER) || 1; f.page = Math.min(f.page, pages);
    const rows = found.slice((f.page - 1) * PER, f.page * PER);
    /* The counts use the same test as the results, without the group's own ticks. */
    const group = (k) => {
      const all = uniq(PUBLIC.map((t) => val(t, k)).filter(Boolean)); if (all.length < 2 && k !== "pdf") return "";
      if (k === "pdf" && PUBLIC.every((t) => t.file)) return "";
      const order = { year: () => all.sort().reverse(), cohort: () => all.sort((a, b) => b - a), program: () => D.programs.map((p) => p.code).filter((c) => all.includes(c)), faculty: () => D.faculties.map((p) => p.code).filter((c) => all.includes(c)), pdf: () => ["1"] }[k]();
      return `<fieldset class="fgroup"><legend>${LABEL[k]}</legend><ul>${order.map((v) => { const n = PUBLIC.filter((t) => matches(t, f, k) && val(t, k) === v).length; return `<li><label class="opt"><input type="checkbox" id="f-${k}-${v}" data-k="${k}" value="${v}"${f[k].includes(v) ? " checked" : ""}><span>${esc(show(k, v))}</span><span class="num muted">${n}</span></label></li>`; }).join("")}</ul></fieldset>`;
    };
    const people = (k, any, get) => { const m = {}; PUBLIC.forEach((t) => uniq(get(t).filter(Boolean)).forEach((v) => (m[v] = (m[v] || 0) + 1))); return select("s-" + k, LABEL[k], [{ value: "", label: any }, ...Object.keys(m).sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v, count: m[v] }))], f[k], { placeholder: any, onChange: (v) => { f[k] = v; f.page = 1; go(); } }); };
    const chips = [f.q && ["q", f.q], ...KEYS.flatMap((k) => f[k].map((v) => [k, v])), ...["author", "advisor", "keyword"].map((k) => f[k] && [k, f[k]])].filter(Boolean);
    const ticks = chips.filter(([k]) => k !== "q").length;
    const setSort = (v) => { f.sort = v; f.page = 1; go(); };
    if (error) { draw($("#listing"), `<div class="empty"><h3>${L("The list could not be loaded", "មិនអាចផ្ទុកបញ្ជីបានទេ")}</h3><p>${L("Nothing is wrong with your search. Please try again in a moment.", "ការស្វែងរករបស់អ្នកមិនមានបញ្ហាទេ។ សូមព្យាយាមម្ដងទៀតបន្តិចក្រោយ។")}</p><div class="row-btns"><button type="button" class="btn btn-2 ff" id="retry">${L("Try again", "ព្យាយាមម្ដងទៀត")}</button></div></div>`); return; }
    draw($("#listing"), `<div class="listing"><div class="phonebar"><button type="button" class="btn btn-2 ff" id="fopen" aria-expanded="${open}" aria-controls="filters">${ic("sliders-horizontal")}${L("Filters", "តម្រង")}${ticks ? ` (${ticks})` : ""}</button>${select("sort2", L("Sort by", "តម្រៀបតាម"), SORTS, f.sort, { onChange: setSort, end: true })}</div>
      <aside class="filters ${open ? "open" : ""}" id="filters" aria-label="${L("Filters", "តម្រង")}"><h2>${L("Filter theses", "ត្រងនិក្ខេបបទ")}</h2>${KEYS.map(group).join("")}
        <div class="fgroup"><p class="lg">${L("People and topics", "បុគ្គល និងប្រធានបទ")}</p><div class="stack">${people("author", L("Any author", "អ្នកនិពន្ធណាមួយ"), (t) => t.authors)}${people("advisor", L("Any advisor", "សាស្ត្រាចារ្យណាមួយ"), (t) => [t.advisor, t.coAdvisor])}${people("keyword", L("Any keyword", "ពាក្យគន្លឹះណាមួយ"), (t) => t.keywords)}</div></div>
        <button type="button" class="btn btn-1 wide ff phoneonly" id="fclose">${found.length ? L(`Show ${nTheses(found.length)}`, `បង្ហាញនិក្ខេបបទ ${found.length}`) : L("Close", "បិទ")}</button></aside>
      <section aria-labelledby="cnt"><div class="listbar"><h2 class="count" id="cnt" aria-live="polite">${chips.length && found.length !== PUBLIC.length ? L(`${found.length} of ${PUBLIC.length} theses`, `និក្ខេបបទ ${found.length} ក្នុងចំណោម ${PUBLIC.length}`) : nTheses(found.length)}</h2><div class="sortwrap"><span aria-hidden="true">${L("Sort by", "តម្រៀបតាម")}</span>${select("sort1", L("Sort by", "តម្រៀបតាម"), SORTS, f.sort, { onChange: setSort, end: true })}</div></div>
        ${chips.length ? `<div class="applied">${chips.map(([k, v]) => `<button type="button" class="ff" data-rm="${k}" data-v="${esc(v)}"><span>${LABEL[k]}${L(": ", "៖ ")}<b lang="${lang(show(k, v))}">${esc(show(k, v))}</b></span>${ic("x")}<span class="sr">${L("Remove filter", "ដកតម្រង")}</span></button>`).join("")}<button type="button" class="tlink ff" id="clear">${L("Clear all", "សម្អាតទាំងអស់")}</button></div>` : ""}
        ${rows.length ? `<ul class="rows tl">${rows.map(thesisRow).join("")}</ul>${pages > 1 ? `<nav class="pager" aria-label="${L("Pages", "ទំព័រ")}"><span class="num">${L(`${(f.page - 1) * PER + 1}–${(f.page - 1) * PER + rows.length} of ${found.length}`, `${(f.page - 1) * PER + 1}–${(f.page - 1) * PER + rows.length} ក្នុងចំណោម ${found.length}`)}</span><div>${f.page > 1 ? `<button type="button" class="btn btn-2 ff" data-p="${f.page - 1}">${L("Previous", "មុន")}</button>` : ""}${Array.from({ length: pages }, (_, i) => `<button type="button" class="btn btn-2 ff" data-p="${i + 1}"${i + 1 === f.page ? ' aria-current="page"' : ""}>${i + 1}</button>`).join("")}${f.page < pages ? `<button type="button" class="btn btn-2 ff" data-p="${f.page + 1}">${L("Next", "បន្ទាប់")}</button>` : ""}</div></nav>` : ""}`
        : `<div class="tl empty"><h3>${L("No theses found", "រកមិនឃើញនិក្ខេបបទ")}</h3><p>${f.q ? L(`Nothing matches “${esc(f.q)}”. Check the spelling, or try a shorter word.`, `គ្មានអ្វីត្រូវនឹង “${esc(f.q)}” ទេ។ សូមពិនិត្យអក្ខរាវិរុទ្ធ ឬសាកពាក្យខ្លីជាងនេះ។`) : L("No thesis has all of these. Remove a filter to see more.", "គ្មាននិក្ខេបបទដែលត្រូវនឹងតម្រងទាំងនេះទេ។ សូមដកតម្រងមួយចេញ។")}</p><div class="row-btns"><button type="button" class="btn btn-2 ff" id="clear2">${L("Show all theses", "បង្ហាញនិក្ខេបបទទាំងអស់")}</button><a class="link ff" href="#">${L("Ask a librarian", "សួរបណ្ណារក្ស")}</a></div></div>`}
        ${browseLines()}</section></div>`);
  }
  paint();
  $("#sf").addEventListener("submit", (e) => { e.preventDefault(); f.q = $("#q").value.trim(); f.page = 1; error = false; go(); });
  const clear = () => { KEYS.forEach((k) => (f[k] = [])); f.q = f.author = f.advisor = f.keyword = ""; $("#q").value = ""; f.page = 1; go(); };
  $("#listing").addEventListener("change", (e) => { const k = e.target.dataset.k; if (!k) return; const v = e.target.value; f[k] = f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v]; f.page = 1; go(); });
  $("#listing").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "fopen") { open = !open; paint(); }
    if (b.id === "fclose") { open = false; paint(); $("#fopen").focus(); }
    if (b.dataset.rm) { const k = b.dataset.rm; if (KEYS.includes(k)) f[k] = f[k].filter((x) => x !== b.dataset.v); else { f[k] = ""; if (k === "q") $("#q").value = ""; } f.page = 1; go(); ($("[data-rm]") || $("#cnt")).focus?.(); }
    if (b.id === "clear" || b.id === "clear2") clear();
    if (b.id === "retry") { error = false; go(); }
    if (b.dataset.p) { f.page = +b.dataset.p; go(); $("#listing").scrollIntoView(); }
  });
}

/* ══ Year or programme ══ */
function browseScreen() {
  const prog = program(Q.get("program")), year = prog ? null : Q.get("year") || "2024-2025";
  const rows = sorted(PUBLIC.filter((t) => (prog ? t.program === prog.code : t.year === year)), "newest");
  const y = groupCount("year"), p = groupCount("program");
  const title = prog ? N(prog.name) : L(`Theses from ${year}`, `និក្ខេបបទឆ្នាំសិក្សា ${year}`);
  site(`<div class="page">${crumb([[L("Home", "ទំព័រដើម"), "#"], [THESES, link("list")], [prog ? N(prog.name) : year]])}
    <h1 class="h1" style="margin-top:12px">${prog ? L(`${title}: theses and research reports`, `${title}៖ និក្ខេបបទ និងរបាយការណ៍ស្រាវជ្រាវ`) : title}</h1>
    <p class="intro-line">${prog ? L(`${rows.length} theses and research reports by PTEC student teachers in this programme.`, `និក្ខេបបទ និងរបាយការណ៍ស្រាវជ្រាវ ${rows.length} របស់គរុនិស្សិត វ.គ.ភ ក្នុងកម្មវិធីសិក្សានេះ។`) : L(`${rows.length} theses and research reports by PTEC student teachers from ${year}.`, `និក្ខេបបទ និងរបាយការណ៍ស្រាវជ្រាវ ${rows.length} របស់គរុនិស្សិត វ.គ.ភ ឆ្នាំសិក្សា ${year}។`)}</p>
    <div class="grid browsegrid"><nav class="sidelist" aria-label="${L("Other years and programmes", "ឆ្នាំ និងកម្មវិធីផ្សេងទៀត")}"><h2>${L("By academic year", "តាមឆ្នាំសិក្សា")}</h2><ul>${Object.keys(y).sort().reverse().map((k) => `<li><a class="ff" href="${link("browse", { year: k })}"${k === year ? ' aria-current="page"' : ""}><span>${k}</span><span class="num muted">${y[k]}</span></a></li>`).join("")}</ul>
      <h2>${L("By programme", "តាមកម្មវិធីសិក្សា")}</h2><ul>${D.programs.map((k) => `<li><a class="ff" href="${link("browse", { program: k.code })}"${k === prog ? ' aria-current="page"' : ""}><span>${N(k.name)}</span><span class="num muted">${p[k.code]}</span></a></li>`).join("")}</ul></nav>
      <ul class="rows tl">${rows.map(thesisRow).join("")}</ul></div></div>`,
  { states: [[L("A year", "ឆ្នាំមួយ"), link("browse", { year: "2024-2025" }), !prog], [L("A programme", "កម្មវិធីមួយ"), link("browse", { program: "bachelor_plus_1" }), !!prog]] });
}

/* ══ Summary ══ */
function summaryScreen() {
  const f = { q: Q.get("q") || "", year: Q.get("year") || "", cohort: "", program: "", sort: "newest", pdf: false };
  const years = uniq(PUBLIC.map((t) => t.year)).sort().reverse();
  site(`<div class="page">${crumb([[L("Home", "ទំព័រដើម"), "#"], [THESES, link("list")], [L("Summary index", "បញ្ជីសង្ខេប")]])}
    <h1 class="h1" style="margin-top:12px">${L("Summary index of theses", "បញ្ជីសង្ខេបនិក្ខេបបទ")}</h1><p class="intro-line">${L("Every thesis in one index, grouped by academic year and cohort.", "និក្ខេបបទទាំងអស់ក្នុងបញ្ជីតែមួយ រៀបតាមឆ្នាំសិក្សា និងជំនាន់។")}</p>
    <p class="small" style="margin-top:6px">${L(`${PUBLIC.length} theses · ${years.length} academic years · ${D.programs.length} programmes · last added ${date(sorted(PUBLIC, "newest")[0].published)}`, `និក្ខេបបទ ${PUBLIC.length} · ឆ្នាំសិក្សា ${years.length} · កម្មវិធីសិក្សា ${D.programs.length} · បន្ថែមចុងក្រោយ ${date(sorted(PUBLIC, "newest")[0].published)}`)}</p>
    <form class="sform" id="sf" role="search"></form><div id="out"></div></div>`, { states: [[L("All", "ទាំងអស់"), link("summary"), !f.q && !f.year], [L("One year", "ឆ្នាំមួយ"), link("summary", { year: "2023-2024" }), !!f.year], [L("No results", "គ្មានលទ្ធផល"), link("summary", { q: "astronomy" }), !!f.q]] });
  const opt = (any, list) => [{ value: "", label: any }, ...list];
  const sel = (id, label, options) => `<div><span class="lab">${label}</span>${select("m-" + id, label, options, f[id], { onChange: (v) => { f[id] = v; paint(); }, end: id === "sort" })}</div>`;
  const form = () => ($("#sf").innerHTML = `<div><label class="lab" for="sq">${L("Search", "ស្វែងរក")}</label><div class="field shell">${ic("search")}<input type="search" id="sq" name="q" value="${esc(f.q)}" placeholder="${L("Title, author, advisor or keyword", "ចំណងជើង អ្នកនិពន្ធ ឬពាក្យគន្លឹះ")}"></div></div>
    ${sel("year", L("Academic year", "ឆ្នាំសិក្សា"), opt(L("All years", "គ្រប់ឆ្នាំ"), years.map((v) => ({ value: v, label: v }))))}${sel("cohort", L("Cohort", "ជំនាន់"), opt(L("All cohorts", "គ្រប់ជំនាន់"), uniq(PUBLIC.map((t) => t.cohort)).sort((a, b) => b - a).map((v) => ({ value: String(v), label: cohortName(v) }))))}${sel("program", L("Programme", "កម្មវិធីសិក្សា"), opt(L("All programmes", "គ្រប់កម្មវិធីសិក្សា"), D.programs.map((p) => ({ value: p.code, label: N(p.name) }))))}${sel("sort", L("Sort by", "តម្រៀបតាម"), SORTS)}
    <button type="submit" class="btn btn-1 ff go">${L("Search", "ស្វែងរក")}</button><label class="opt pdf"><input type="checkbox" id="pdf"${f.pdf ? " checked" : ""}><span>${L("Only theses with a PDF in the library", "តែនិក្ខេបបទដែលមាន PDF ក្នុងបណ្ណាល័យ")}</span></label>`);
  function paint() {
    const p = new URLSearchParams(); ["q", "year", "cohort", "program"].forEach((k) => f[k] && p.set(k, f[k])); address(p);
    const found = sorted(PUBLIC.filter((t) => matches(t, { q: f.q, program: f.program ? [f.program] : [], faculty: [], cohort: f.cohort ? [f.cohort] : [], year: f.year ? [f.year] : [], pdf: f.pdf ? ["1"] : [] })), f.sort);
    const ys = uniq(found.map((t) => t.year)).sort(); if (f.sort !== "oldest") ys.reverse();
    draw($("#out"), found.length ? (found.length < PUBLIC.length ? `<p class="count" style="margin-top:26px" role="status">${L(`${found.length} of ${PUBLIC.length} theses`, `និក្ខេបបទ ${found.length} ក្នុងចំណោម ${PUBLIC.length}`)}</p>` : "") + ys.map((y) => { const list = found.filter((t) => t.year === y); const cs = uniq(list.map((t) => t.cohort)).sort((a, b) => b - a);
      return `<section class="grid ygroup"><div class="yh"><h2 class="h2">${y}</h2><p class="small">${L("Academic year", "ឆ្នាំសិក្សា")} · ${nTheses(list.length)}</p></div><div>${cs.map((c) => { const l = list.filter((t) => t.cohort === c); return `<h3 class="cohead">${cohortName(c)}<span>${nTheses(l.length)}</span></h3><ol class="rows">${l.map((t, i) => `<li class="srow"><span class="n num">${i + 1}</span><div><h4 class="t" lang="${lang(t.title)}"><a class="ff" href="${link("thesis", { id: t.id })}">${esc(t.title)}</a></h4><p style="color:var(--text-heading)">${names(t.authors, 3)}</p><p>${[N(faculty(t.faculty)?.name) || N(program(t.program).name), t.advisor && `<span class="muted">${L("Advisor", "សាស្ត្រាចារ្យណែនាំ")}</span> ${name(t.advisor)}`].filter(Boolean).join(" · ")}</p></div></li>`).join("")}</ol>`; }).join("")}</div></section>`; }).join("")
      : `<div class="tl empty" style="margin-top:32px"><h3>${L("No theses found", "រកមិនឃើញនិក្ខេបបទ")}</h3><p>${L("Try another word, year, cohort or programme.", "សូមសាកពាក្យ ឆ្នាំ ជំនាន់ ឬកម្មវិធីសិក្សាផ្សេងទៀត។")}</p><div class="row-btns"><button type="button" class="btn btn-2 ff" id="clr">${L("Show all theses", "បង្ហាញនិក្ខេបបទទាំងអស់")}</button></div></div>`);
  }
  form(); paint();
  $("#sf").addEventListener("submit", (e) => { e.preventDefault(); f.q = $("#sq").value.trim(); paint(); });
  $("#sf").addEventListener("change", (e) => { if (e.target.id === "pdf") { f.pdf = e.target.checked; paint(); } });
  $("#out").addEventListener("click", (e) => { if (e.target.closest("#clr")) { Object.assign(f, { q: "", year: "", cohort: "", program: "", pdf: false }); form(); paint(); } });
}

({ thesis: thesisScreen, "thesis-states": statesScreen, list: listScreen, browse: browseScreen, summary: summaryScreen })[SCREEN]?.();
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
