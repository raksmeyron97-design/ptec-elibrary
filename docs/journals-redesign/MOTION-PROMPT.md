# Motion prompt: animation for the journal pages

Paste everything below the line into Claude Code, opened at the root of the `e-library-ptec` repo.
Use it **after step 6 is merged and before step 7** (clean-up).

---

You are a senior frontend engineer on the PTEC e-Library. Add the approved motion to the journal pages, public and admin. This is one step of the journals redesign: one branch, one pull request.

## Read first

1. `CLAUDE.md`, `AGENTS.md` (untracked: read it from my main checkout) and `docs/journals-redesign/MASTER-PROMPT.md`. Its sections "Set up safely", "Must not change", "Checks for every step" and "Finish each step" apply here too.
2. `docs/journals-redesign/motion/reference.css` and `reference.js`: the exact timing and distance used in the mockup. They are untracked, so read them from my main checkout and copy the folder and this file into the branch. `reference.js` edits the DOM directly. **Do not copy it into the app**; write each motion in React or CSS.
3. The motion that exists: `app/globals.css` (`.reveal`, `.modal-pop-in`, `.modal-backdrop-in`, `.fade-rise-in`, `.tab-panel-in`, page transitions), `components/ui/books/listing/listing-motion.css` (`.eb-in`, `--ease-spring`), `app/admin.css`, `components/ui/animations/reveal-css.test.ts`. Reuse these before you write a new rule.

Mockup, playable: https://claude.ai/artifact/3nFua9zaG5e6muioKo4BHy

## The idea

These are pages for reading. Motion answers an action or shows where something went. It never decorates and never makes a reader wait.

| Use | Time | Movement |
|---|---|---|
| Press, hover, colour | 120–150 ms | none, or scale .98 on press |
| Menu, reference box, tab text | 140–180 ms | up to 8px, or scale .97 |
| Marker, rows that change place, full-size view | 220–260 ms | from the old place to the new one |
| Header, once when the page opens | 420 ms | 8px |
| Closing anything | 100–180 ms | faster than opening |

One easing for all: `cubic-bezier(.22, 1, .36, 1)`, the site's own. No bounce, no shake, no loop except a loading spinner.

## Rules

1. **The resting state is the final state.** A start state exists only inside `@media (prefers-reduced-motion: no-preference)`. With reduced motion or without JavaScript, everything is simply there and every control still works. Any JavaScript animation asks `matchMedia` first.
2. Animate only `transform` and `opacity`. Allowed exceptions: colours, the title underline (`background-size`), and the tick's stroke.
3. No new library. CSS first, then the Web Animations API for what CSS cannot do.
4. New CSS is in `@layer components`, in one file for the journal pages, with keyframes prefixed `jr-`. Admin motion goes with the admin styles.
5. **No scroll reveal** on articles, lists, details, tables or references. Text does not fade in while someone reads.
6. The `<h1>` never starts transparent, so the largest text paints at once. It only moves. The header photo keeps its priority loading.
7. Focus moves at once and never waits for an animation. A closing box is gone for the keyboard and screen readers as soon as it starts to close.
8. A second click during an animation wins. Nothing queues.
9. Server Components stay server components. Add a client component only where one is already needed.
10. Shared files (`SearchableSelect`, `PhotoBand`, `BookmarkButton`, `CitePanel`, `SectionNav`) serve other pages. Add motion there only through an optional prop or class, unless I agree to change it everywhere. List what you touched.

## Public pages

1. **Header of `/journals`** (`JournalsHero.tsx`): title, sentence, then search box arrive 70 ms apart, once. The photo settles from 1.05 to 1 in 1.4 s and then stays still: turn off the endless drift that `PhotoBand` gives it on this page only.
2. **Article titles in lists** (`PublicationListItem.tsx`, `IssueToc.tsx`, `JournalIndex.tsx`): a thin underline draws from left to right on hover and keyboard focus. Rows do not lift. It must work on a title of two or three lines, and in Khmer it must not cut the lower vowels.
3. **Filters and sorting** (`ArticleListing.tsx` and its filters): the present list stays and dims to 50% while the new one loads, then the new list is shown at full strength. Use the pending state of the navigation, without an artificial delay. The count is announced politely. Do not show a skeleton for this.
4. **Tabs inside a page** (abstract language, citation style): the underline slides to the chosen tab and the new text fades in, 180 ms. The page below must not jump more than the change in text height requires.
5. **On this page** (`SectionNav.tsx`, `rail` and `tabs`): one marker glides to the current section instead of switching off and on. A jump scrolls smoothly, as today.
6. **Reference box** (`CitationPopover.tsx`): **it also opens when the mouse rests on a number**, which is new behaviour. Opening takes 160 ms, closing 100 ms.
   - Mouse: opens after 120 ms on the number, so passing over it does nothing. It stays open while the mouse is on the number or in the box, and closes 250 ms after leaving both. Moving to another number moves the box there. Hover never takes focus.
   - A click, Enter or a tap opens it as today and keeps it open until Close, Escape, a press elsewhere or tabbing out. Focus moves into it only then. Hovering another number does not replace a box opened by a click.
   - Escape also closes a box opened by hover. React to `pointerType === "mouse"` only, so touch keeps its tap. Add tests for hover, leaving, the way from the number into the box, and click.
   - "Show in the list" scrolls to the reference and lights it in pale gold for about 1.5 s. With reduced motion the light is shown without a fade.
7. **Figure and table, full size** (`ArticleMedia.tsx`): the view grows out of the figure's place on the page, 260 ms, and returns there on closing, 180 ms. Keep the native `<dialog>`: focus, Escape and the inert page must work as today. Previous and Next only cross-fade.
8. **Save**: the bookmark fills with gold and swells once, 240 ms, after the save is accepted. If it fails, it goes back and the existing error is shown.
9. **Copy citation**: the icon becomes a tick that draws itself, and the label says "Copied" for about 1.8 s. The button keeps its width.
10. **Phone bar** (`FloatingDock`): already right. Leave it.

## Admin pages

1. **Dropdowns**: the menu opens in 140 ms and the arrow turns.
2. **Tabs and folded fields**: use `.tab-panel-in` for new content. Folding may not hide a field that has an error.
3. **Save**: "Saving…" with a spinner, then a drawn tick and "Saved" for about 2 s, driven by the real result. Never show the tick before the server has answered. The button keeps its width.
4. **Issue contents, move up or down** (`IssuesEditor.tsx`): both rows slide to their new places, 240 ms, and the moved row is tinted for a moment. Keep the present focus handling and the spoken announcement.
5. **ISSN and DOI look-up**: the button says "Looking…"; the found facts arrive one after another, 40 ms apart, at most 10 steps.
6. **Switches**: the knob slides, 160 ms. If the server refuses, it slides back and the reason is shown.
7. **Missing facts**: when a fact is filled in and saved, its mark changes to a tick. The line does not disappear while the librarian is looking at it.

## Checks

Run every check in the master prompt, and also:

- A test in the style of `reveal-css.test.ts` for the new CSS file: hidden start states only behind the motion query, rules layered, no layout property animated.
- One Playwright test with `reducedMotion: "reduce"`: no running animation after opening the reference box, the full-size view and a dropdown, and all of them still work. Another with JavaScript off: the list and the article are fully visible.
- Test fast use: click three tabs quickly, open and close the full-size view quickly, press "move down" five times quickly. The end state is always right.
- Compare Lighthouse for `/journals` and one article before and after, on the same machine: largest paint and layout shift must not get worse.
- Look at it in English and Khmer, at 390 and 1440px, light and dark.

Finish as the master prompt says: commit, then stop and report. Add a short screen recording of the main pages if you can. Do not push or open a pull request until I say so.
