/* The list of every screen, and the frame that shows one at phone width. */
"use strict";
const SCREENS = [
  ["Thesis page", "thesis", [["Profile incomplete", "viewer=profile"], ["Open", "viewer=open"], ["Top 10", "id=t04"], ["Library block", "id=t07"], ["No file", "id=t06"], ["Very long title", "id=t02"], ["Khmer title", "id=t03"]]],
  ["Button area, all six states", "thesis-states", []],
  ["Thesis list", "list", [["Filters applied", "faculty=primary&faculty=math&year=2024-2025&year=2025-2026"], ["Phone filters open", "faculty=primary&filters=open", 1], ["No results", "q=astronomy"]]],
  ["Year or programme page", "browse", [["A year", "year=2024-2025"], ["A programme", "program=bachelor_plus_1"]]],
  ["Summary page", "summary", [["One year", "year=2023-2024"]]],
  ["Admin: thesis list", "admin-list", [["Theses ticked", "tick=t16,t17,t15"], ["More filters open", "more=1"], ["Missing details", "details=missing"]]],
  ["Admin: thesis form", "admin-form", [["New, empty", "new=1"], ["Missing items", "id=t16"], ["After trying to publish", "id=t16&tried=1"], ["Tab 2", "id=t01&tab=2"], ["Tab 3", "id=t01&tab=3"], ["Tab 4", "id=t01&tab=4"]]],
  ["Admin: cohorts and years", "admin-cohorts", [["Adding a cohort", "program=b_ed_12_4&add=1"]]],
];
function indexScreen() {
  const phone = (f) => `phone.html?src=${encodeURIComponent(f)}`;
  document.body.innerHTML = `<main class="page ix"><h1 class="h1">Thesis pages and admin: mockup</h1><p class="intro-line">Every screen uses the same 18 invented theses. No real student or advisor is named, and nothing is saved.</p>
  <table><thead><tr><th scope="col">Screen</th><th scope="col">English</th><th scope="col">Khmer</th><th scope="col">Other states</th></tr></thead><tbody>${SCREENS.map(([t, f, st]) => `<tr><th scope="row">${t}</th><td><a class="link ff" href="${f}.html">Desktop</a><a class="link ff" href="${phone(f + ".html")}">Phone</a></td><td><a class="link ff" href="${f}-km.html">Desktop</a><a class="link ff" href="${phone(f + "-km.html")}">Phone</a></td><td>${st.map(([l, q, p]) => `<a class="link ff" href="${p ? phone(`${f}.html?${q}`) : `${f}.html?${q}`}">${l}</a>`).join("")}</td></tr>`).join("")}</tbody></table>
  <h2 class="h2" style="margin-top:36px">How to use it</h2><ul><li>The dark bar on top of each screen belongs to the mockup. It switches states and language, and brings you back here.</li><li>Tabs, filters, dropdowns, “and 17 more”, Save and the admin forms respond to a click and to the keyboard.</li><li>The moon button on public pages shows dark mode.</li><li>Links to pages outside this mockup only show a short message.</li></ul>
  <h2 class="h2" style="margin-top:36px">Where to see the motion</h2><ul>${[["The header arrives once when the list opens", "list.html"], ["Point at a title: its line draws from the left", "list.html"], ["Tick a filter or change the order: the rows dim, then the new ones show", "list.html"], ["Press Save: the bookmark fills with gold", "thesis.html"], ["Change the abstract language or the citation style: the line slides", "thesis.html"], ["Scroll: the marker in “On this page” glides", "thesis.html"], ["Press Copy citation: the tick draws itself", "thesis.html#cite"], ["Tick a thesis: the action bar comes up", "admin-list.html"], ["Move an author or a contents line: the rows slide to their new places", "admin-form.html?id=t01&tab=2"], ["Fill in a missing item: its circle becomes a tick. Then press Save draft", "admin-form.html?id=t16"]].map(([t, h]) => `<li><a class="link ff" href="${h}">${t}</a></li>`).join("")}</ul><p class="small" style="margin-top:12px">If your computer is set to “reduce motion”, nothing moves and everything still works.</p></main>`;
}
function phoneScreen() {
  const src = /^[a-z-]+\.html(\?[\w=&,%-]*)?$/.test(Q.get("src") || "") ? Q.get("src") : "thesis.html";
  document.body.innerHTML = `<div class="mock"><div class="mock-in"><b>Phone, 390px</b><div class="mock-end"><a class="ff" href="${src}">Full width</a><a class="ff" href="index.html">All screens</a></div></div></div><iframe class="phonebox" title="Phone view" src="${window.PHONE_SRC ? window.PHONE_SRC(src) : src}"></iframe>`;
}
({ index: indexScreen, phone: phoneScreen })[SCREEN]?.();
