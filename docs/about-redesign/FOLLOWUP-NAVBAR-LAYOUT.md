# Follow-up prompt: one page width for the whole site + navbar redesign

Paste everything below the line into Claude Code in the `e-library-ptec` repo, on the `feat/about-redesign` branch (or on a new branch `feat/navbar-layout` from it).

---

Two problems to fix across the public site. The mockups are `docs/about-redesign/mockups/Navbar.dc.html` (desktop: default, About menu open, Digital Library menu open) and `NavbarMobile.dc.html` (phone header and open menu). Read them first, together with `components/layout/*`.

## 1. Responsive width: one content edge for the whole site

**The problem:** every part of the page uses a different container. Content either does not reach the edge or sits too far from it, and nothing lines up from top to bottom.
- The top bar and navbar are `max-w-[1536px]` with `px-3 sm:px-5 xl:px-8` (`components/layout/Navbar.tsx`).
- The footer is `max-w-[1360px] px-5 sm:px-8 lg:px-10` (`Footer.tsx`).
- The About pages are `max-w-[1200px] px-5 sm:px-8` (`components/about/landing.tsx` `WRAP`, `AboutPageShell.tsx`).
- The book, journal, search and posts pages each have their own value.

**The fix:** a single layout token and a single utility.
- In `app/globals.css` add `--page-max: 1280px` and `--page-gutter: clamp(20px, 4vw, 40px)`, and a `.page-container` utility (or a Tailwind v4 `@utility page-container`): `width: 100%; max-width: calc(var(--page-max) + 2 * var(--page-gutter)); margin-inline: auto; padding-inline: var(--page-gutter); box-sizing: border-box`.
- Use it for **every** horizontal wrapper on public pages: the top utility bar, the navbar, the announcement bar, the About landing bands and `AboutPageShell`, the book page, search, journals, posts, the skeletons, and the footer. Full-bleed bands (the Press band, the committee org chart, the footer background) keep their full-width background and put `.page-container` inside.
- Do not change the admin layout.
- The sub-page grid (`220px` rail + `800px` content + `72px` gap) sits inside `.page-container` and stays centred.
- **Result:** at every width (375, 768, 1024, 1280, 1440, 1920) the logo, the first nav item, the page title and the footer's first column start on the same vertical line, with the same gutter on the right. On a 1920px screen the content is 1280px wide and centred. Below 1280 it fills the screen minus the gutter. Check this with a Playwright test that measures the left `x` of the logo, the page `h1` and the footer's first heading at those widths and asserts they are equal (±1px).

## 2. Navbar redesign (desktop and mobile)

Keep all behaviour that exists: `PriorityNav` collapsing into "More", `NavbarStickyWrapper` (sticky on phones, steps aside on scroll), `TopBarBack` on pushed screens, `NavSearch` with the `/` shortcut, `NavbarSession` (Sign in / avatar), the bell, the theme toggle, `LanguageSwitcher`, safe-area padding, and every test in `components/layout/*.test.*`. Change the look:

**Top utility bar (desktop, `xl` and up), 36px, `bg-plate`:**
- Left: the **live open status** (8px dot, "Open now" in white semibold, "until 5:00 PM"; use `useLibraryOpenStatus`/`FooterOpenStatus` logic) in place of the static hours string, then a phone link and "Get directions", with thin white/18% separators.
- Right: Facebook and YouTube icons, a separator, and the language switch as plain text "EN · ខ្មែរ" (active white semibold, other muted). Move the email and the website globe to the footer.

**Main bar, 68px, white, 1px divider bottom (drop the 3px gold top border):**
- Brand: the seal at 44px, with "បណ្ណាល័យ វ.គ.ភ" (Hanuman 13px bold) over "PTEC Library" (Crimson Pro 19px bold), both in `text-brand`. Remove the hard-coded `#1000C0`.
- Links: **text only, no icons**, 15px medium `text-text-heading`, gap 28px; dropdown chevrons 14px.
- Active page: brand colour, semibold, plus a **2px gold underline sitting on the bar's bottom edge**. This replaces the grey pill background.
- Open dropdown: brand colour plus a rotated chevron.
- Right zone: the search field (260px, 40px tall, `bg-bg-body`, 1px `border-strong`, radius 8, placeholder "Search books, theses, articles", `/` kbd hint), the theme toggle as a 40px ghost icon button, and "Sign in" as the one filled primary button (40px). The bell and avatar replace Sign in when signed in.

**Announcement bar, 40px:** `bg-surface-brand-soft` with navy text in place of the saturated blue bar. It holds a bold lead ("New semester:"), one sentence, a "See opening hours →" text link and a ghost close button. Use the same `.page-container`. It stays dismissible.

**Mega menus (`AboutDropdown`, `DigitalLibraryDropdown`):** one shared pattern. Each is an 820px panel anchored under its trigger: white, 1px divider border, radius 14, one soft shadow, with a 260px feature column and the item list beside it.
- **About:** the feature column (on `bg-bg-body`) has the library building photo (`docs/about-redesign/photos/library-building.jpg` → `public/about/`), "About PTEC Library" in serif navy, one line, and "Explore all About pages →".
- **Digital Library:** the feature column is on `bg-plate`, with a "Open 24/7" gold-rule eyebrow, a title, one line, the **live** digital resource count in light gold, and a white "Browse everything" button.
- **Items:** group headings in sentence case (12px muted, a hairline after the text), so **no uppercase tracking labels**. Items in a 2-column grid show a title (15px semibold brand) with a one-line description (13px muted). **Remove the icon tiles.** External items (SVA, PTEC Publications) get a small ↗ icon and keep `target=_blank` and the sr-only "opens in a new tab".
- Hover/focus gets the `bg-surface-brand-soft` row background and a visible focus ring. Keep the existing keyboard support (Esc closes, arrow keys, focus return) and `aria-expanded`.

**Phones (below `lg`):**
- Header, 56px: a 36px seal with the two-line name, then a 44px search icon button and a 44px menu button. No pill backgrounds.
- **Menu sheet (`MobileNavSheets`), full screen:** the header row with a close button, then a 48px search field, then the language switch as a 2-segment control (English | ខ្មែរ), then the sections as a list of 52px rows with hairlines. Digital Library and About open as accordions (`MobileAboutAccordion`), with their sub-items on a soft panel. Below the list come the live open status, a full-width "Sign in" button (48px), and the phone and directions.
- Keep `MobileBottomNav` as it is, and keep `--ptec-topbar-height` in sync (56px).
- Dark mode: map every colour to the existing tokens (`bg-bg-surface`, `text-text-heading`, `border-divider`, `bg-plate`, `surface-brand-soft`). No hard-coded hex.

## Rules

- Use only the existing tokens and fonts (Inter, Crimson Pro, Hanuman). Khmer lines get line-height of at least 1.5. Add every new string to both `messages/en.json` and `messages/km.json`, and new Khmer strings to `docs/seo/KM-REVIEW.md`.
- Touch targets are at least 44px on phones. Text contrast is at least 4.5:1. There is one H1 per page.
- Check 375, 768, 1024, 1280, 1440 and 1920px, in EN and KM, light and dark, signed in and signed out.
- Run `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npm run lint`, `npx vitest run`, and the Playwright a11y and smoke specs plus the new alignment test. Fix every failure; never skip or weaken a test.
- Commit in small steps (the layout token first, then the navbar, the menus, mobile, and the page wrappers). Do not push or open a PR. When done, show me before and after screenshots of `/about`, `/about/committee` and `/books/<any>` at 375, 1440 and 1920px, and list the files you changed.
