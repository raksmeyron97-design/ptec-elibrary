# Journals redesign plan

Dec 22, 2026 · @Ron Raksmey

Rebuild the five journal pages on the calm system the book and thesis pages already use, and split the main page into two clear tabs: Articles and Journals. The data model is sound and stays; most of the work is layout. The design is drawn in the [mockup](https://claude.ai/artifact/3nFua9zaG5e6muioKo4BHy).

**សង្ខេប៖** ទំព័រទស្សនាវដ្ដីមើលទៅរញ៉េរញ៉ៃ ព្រោះវានៅប្រើរចនាបថចាស់ ខណៈទំព័រសៀវភៅ និងសារណាបានប្ដូរទៅរចនាបថថ្មីរួចហើយ។ ផែនការនេះប្ដូរទំព័រទាំង ៥ ឱ្យដូចគ្នា ហើយធ្វើតាមស្តង់ដារអន្តរជាតិ (Crossref, DOAJ/COPE, Google Scholar)។

## Decisions for Ron

| Question | Recommendation | Why |
| --- | --- | --- |
| What should the main page be? | One page, “Journals and articles”, with two tabs | The menu already uses this name, but the page is titled “Journals” and lists articles |
| Keep the cover grid view? | Remove it, keep one list | An article has no cover of its own; the title, authors and journal identify it |
| Use the photo header? | Yes, a shorter one than E-Books | The E-Books and Physical Library lists already open this way |
| Add Cambodian journals? | Yes, starting with open-access ones | The library holds one article today, and no layout can hide that |

The last one is for the library team, and it can run beside the redesign.

## Why the pages look messy today

The journal pages still use the October card style. Books, theses, About and Learning Paths moved to a calmer style on 9 December, so journals now look like a different website.

- **Too many boxes.** The 25 page and component files use 25 rounded card containers and 14 pill shapes. One journal page can show a masthead card, three or four side cards, a card per issue and a card per article.
- **Too many text sizes.** The same files set 25 different font sizes by hand, so nothing reads as clearly first, second or third.
- **The main page mixes two things.** It is called “Journals”, it lists articles, and the journals themselves come last, under the results.
- **Facts are repeated.** On a journal page the publisher, ISSN, frequency, start year and access type each appear in the masthead and again in the side cards.
- **The four levels do not line up.** The main and journal pages use the wide container; the issue pages use the narrow one, so the page jumps as a reader moves down.
- **“Licensed” does not help a reader.** It names a legal state, not whether the article can be read.

The parts under the surface are good and stay: the Journal, Volume, Issue, Article structure, the rights check, the Google Scholar tags, the ISSN and DOI validation and the Khmer title rules.

## What the standards ask for

Most of these rules are already met in the data. The gap is mainly how the pages show it.

| Source | What it asks for | What the redesign does |
| --- | --- | --- |
| [Crossref landing pages](https://www.crossref.org/documentation/member-setup/creating-a-landing-page/) | Full bibliographic information, the DOI as a link, and a way to the full text | Puts all three in the first screen of the article page |
| [Crossref DOI display](https://crossref.org/display-guidelines) | A full `https://doi.org/…` link, with no “DOI:” in front | Uses that form everywhere; today the article header shortens it |
| [Google Scholar](https://scholar.google.com/intl/us/scholar/inclusion.html) | One URL per article, the title as the largest text, authors next to it, the abstract visible without sign-in | Title, authors, then abstract, with nothing between except the citation line |
| [DOAJ, COPE, OASPA and WAME principles](https://doaj.org/bestpractice) | ISSNs, publisher, peer review, access, licence and frequency stated on the journal’s site | One Details table per journal; an unknown fact is left out, never guessed |
| [NISO PIE-J](https://www.niso.org/publications/rp-16-2013-pie-j) | Correct journal title, ISSN and citation details | Prints the journal title, volume, number and ISSN the same way on every level |

The editorial-board and submission rules in the DOAJ list apply to a publisher. PTEC Library indexes journals, so it links to the publisher for those.

### What established sites do

- [Springer’s Science & Education page](https://link.springer.com/journal/11191) runs from title to overview, latest articles and journal information, with ISSNs in the last block.
- [CJBAR, from the Royal University of Phnom Penh](https://cjbar.rupp.edu.kh/index.php/cjbar/issue/current), groups an issue by section (Editorial, Original Papers, Policy Paper) and gives each article its authors, pages, DOI and a PDF button.
- [Springer’s article-page redesign](https://www.springernature.com/gp/researchers/the-source/blog/blogposts-getting-published/new-and-improved-springerlink-article-pages/16684186) added a jump menu because readers skim the title, abstract and authors, then jump. Users disliked affiliations hidden in a hover bubble.
- [eLife](https://elifesciences.org/labs/fc2e10b3/redesigning-an-online-scientific-journal-from-the-article-up-i-early-designs) chose white space over panels and shadows, and shortens long author lists on phones.

## Site structure

No existing address changes, so search engines and shared links keep working.

*Diagram: Every page is at most three steps from the main page (journal pages and how they link)*

Journals and articles · /journals · Tab 1: Articles, with search and filters · Tab 2: Journals, A to Z\
Journal · current issue, all issues, details\
Issue · table of contents by section\
Article · read, cite, save\
Each article also links back up to its issue and its journal.

The Journals tab is `/journals?view=journals`. The page at `/journals/<journal>/issues` stays for journals with many issues, in the same style.

## Page designs

Each page below is drawn in the [mockup](https://claude.ai/artifact/3nFua9zaG5e6muioKo4BHy), for desktop in English and Khmer, with the article list and the article page also drawn for phones.

### Articles tab

1. Short photo header with the title, one sentence and one search box.
2. Tabs: Articles and Journals, each with its count.
3. Filters on the left: PTEC authors, access, journal, year, type. A filter with only one value is hidden, and with one article the whole filter column goes.
4. One list with thin lines between rows. Each row shows type, access, title, authors, journal citation and DOI.
5. One line inviting PTEC staff to send in their published work.

The current stats, popular-topic chips, cover thumbnails, separate “By PTEC authors” cards and grid view all go. PTEC authors become a filter and a gold label on the row.

### Journals tab

A plain A to Z list: journal title, publisher, access, frequency, ISSN, and how many articles and issues the library has.

### Journal page

1. Left column, always visible: the cover (or a plain navy plate with the title), one button to the journal’s website, and “On this page”.
2. Title, publisher, frequency and ISSNs.
3. Current issue, with its table of contents grouped by section.
4. All issues, one line per year.
5. About the journal, PTEC authors when there are any, then one Details table.

### Issue page

The same two columns. The left names the journal and lists its other issues; the right is the table of contents, with page numbers aligned on the right and a link to the older or newer issue.

### Article page

1. Left column: the journal and issue, the one main button, a sentence saying what the reader may do, then Save, Share, Cite and “On this page”.
2. Title, Khmer title, authors with affiliations, citation line, full DOI link.
3. Abstract with English and Khmer tabs, then keywords as plain links.
4. Full text, figures and references when the record has them.
5. Authors, Details, Cite this article, then related articles.

On a phone the main button sits under the title, with a row of section tabs that stays at the top while reading.

### References, figures and tables

These follow the Taylor & Francis article page Ron chose as a model. They are drawn in the mockup with invented sample data.

| Part | Today | Redesign | Needs |
| --- | --- | --- | --- |
| References | A number in the abstract jumps down to the list | The number opens a small box with the full reference, DOI and Google Scholar links | Page code only |
| Figures | Upload, captions and full-size view already work | New look, caption above the image, a clear “View full size” button | Page code only |
| Tables | Not supported | A real table on the page, full-size view and CSV download | One new database table, `publication_tables` |

The library stores the abstract and a PDF, not the article’s full text as web text. So these parts sit in their own sections under the abstract, and the reference box works on numbers in the abstract. Showing them inside the full text, as Taylor & Francis does, would mean preparing each article as web text; consider that later, for PTEC’s own and openly licensed articles.

A figure or table is added only when the licence allows it or the publisher has agreed.

### What the reader is told about access

| Record | Label in lists | Main button |
| --- | --- | --- |
| Open licence, file in the library | Open access | Read article, plus Download PDF |
| Publisher’s copyright, file in the library | Read online here | Read article |
| No file, but a DOI or publisher link | At the publisher | Read at the publisher |
| No file and no link | Record only | Ask a librarian |

Who may read or download does not change. These are only clearer words for the same rules.

## Admin pages

The admin journal pages keep the admin panel’s own look (sidebar, indigo buttons). The redesign removes boxes inside boxes, shortens the forms and puts the next action where the librarian is looking. All five screens are drawn in English and in Khmer in the [mockup](https://claude.ai/artifact/3nFua9zaG5e6muioKo4BHy).

| Screen | Today | Redesign |
| --- | --- | --- |
| Journal list | A completeness bar and percentage that do not say what is missing | Names the missing facts; publisher and ISSN sit under the title |
| Names to match | Six status counters, article slugs, and “Create journal” offered even when only the volume or issue is wrong | Two groups, each with its own fix: link the name, or edit the article |
| New journal | Opens the full form of more than 30 fields | Starts from the ISSN, shows what the registries returned, then saves a draft |
| Journal details | Seven bordered sections inside another bordered card; publishing is at the very bottom | One panel with thin lines, English and Khmer side by side, rare fields folded away; publishing and missing facts stay on the right |
| Issues and contents | Each issue opens as a long fold-out with two columns | Issues on the left, the chosen issue on the right, with its contents first |

No database change is needed. Two reads change: the list of names needs each article’s title as well as its slug, and the chosen issue gets its own address. Permissions, the ISSN check and the rule that nothing is guessed stay as they are.

This is one pull request of its own, after the main page and before the clean-up.

### Journal articles

`/admin/publications` manages single articles, while `/admin/journals` manages the journals they appear in. The screens below are drawn in English and Khmer.

| Screen | Today | Redesign |
| --- | --- | --- |
| Article list | Five number cards above the table; small icon buttons for each action | Counts sit inside the status filter; View and Edit are words; the journal name opens the journal |
| New article | The DOI box sits on top of the full form | DOI first, then what Crossref returned, then the form |
| Details and authors | Split over Basic info, Authors and Details | One page; rarely used fields such as ISBN and FAQ are folded away |
| Abstract and references | One language at a time, with a citation panel at the side | English and Khmer side by side, references underneath |
| Full text and files | Six groups of settings, some in cards of their own | Two tabs: figures and tables; then full text, cover and supporting files |

The six steps become four tabs. Publishing and the checks move from the last step to the right side of every tab, so what blocks an article is always visible. Drafts still save on their own and can be restored, and the publishing checks and download rules do not change. Only tables need a database change.

The “Authors and institutions” page is not drawn yet; it would take the same list style. These screens are a second admin pull request, after the journals one.

## Design rules for every page

- **One background, thin lines, no cards.** Only buttons, inputs and covers have a shape.
- **Five text levels.** Page title 38 to 42px, section heading 26px, article title 17 to 21px, body 15 to 17px, small text 13.5 to 14.5px.
- **Two fonts by role.** On the public pages, Crimson Pro sets English titles and Inter sets English text. The admin journal pages use the same fonts in the same roles. Khmer is always Hanuman. The font list names the English font first, so English words on a Khmer page keep the English font; today the Khmer pages set them in Hanuman.
- **Colour has one meaning.** Navy is a title or link, gold marks PTEC authors and issue sections, green means open access.
- **One main button per page.**
- **Every dropdown has a search box.** All of them, on public and admin pages, use the site’s existing SearchableSelect component; no plain browser dropdown stays on the journal pages.
- **One grid.** Journal, issue and article share a 260px left column inside the site’s 1440px container.
- **Khmer gets its own line height,** at least 1.6 for headings and 1.75 for text. No capital-letter labels, because Khmer has none.
- **English titles stay in English on the Khmer pages,** unless the publisher has an official Khmer title. This rule is already in the code.

## Data and code changes

The redesign needs no database change to launch, except that article tables need one new database table. The national API, below, adds one column and one small table. One small addition is worth making later.

| Change | Where | When |
| --- | --- | --- |
| Reuse the thesis page’s section, button and tab styles | `components/ui/theses/record/styles.ts`, moved to a shared file | First |
| Rebuild the article row and table of contents | `PublicationListItem.tsx`, `IssueToc.tsx` | Main page and journal steps |
| Let search match a DOI | `matchesQ()` in `journals/page.tsx`, which today reads title, abstract, authors and journal | Main page step |
| Let a filter take more than one value | `journals/page.tsx`, `PublicationFilters.tsx` | Main page step |
| Group an issue by article type | `IssueToc.tsx` | Journal step |
| Add an issue section name, such as “Policy paper” | New column on `publications` and a field in the admin form | Later, when a journal needs it |

The database allows four article types: article, review, account and editorial. “Policy paper” in the mockup needs that later change.

The main page loads every article and filters them in memory. That is fine for hundreds of articles; move the filtering into the database before the collection reaches thousands.

## API for the national journals website

The Ministry wants to gather Cambodian journals on one national website. PTEC Library supplies its data for that site; the plan assumes the Ministry builds and runs the site itself. The national site collects article details on a schedule, and readers come back to the library to read the full text. The full version, in Khmer, is the [API plan](https://claude.ai/artifact/PgGdUBm37q8VJVixtdk7iz).

### What the API offers

The library already has a feed in OAI-PMH, the standard way for one site to collect records from another. It stays the main route, and a simpler JSON API is added for developers.

| Address | Gives | Status |
| --- | --- | --- |
| `/api/oai` | Every article that may be shared | Exists, needs fixes |
| `/api/v1/journals` | Journals: title, ISSN, publisher, subjects, cover | New |
| `/api/v1/journals/{slug}/issues` | A journal’s volumes and issues | New |
| `/api/v1/articles` | New or changed articles, by journal and date | New |
| `/api/v1/articles/{slug}` | One article | New |

The feed today names PTEC as the publisher of every article. It also leaves out volume, issue, pages, ISSN, DOI, licence and the Khmer title and abstract. These come from reading the code; the live feed has not been tested.

### Rules for sharing

- **The library chooses each journal.** The switch “Share with the national website” in the journal form is off by default. It is drawn in the mockup.
- **Foreign journals stay out.** The Journal of Chemical Education, for example, is not a Cambodian journal.
- **A PDF link is given only when the licence or a permission allows it.** Otherwise the API gives the article page.
- **No author email is ever sent.**
- **No journal is sent twice.** If its own publisher already sends it to the Ministry, the library does not.

### API steps

| Step | Work | Database | When |
| --- | --- | --- | --- |
| A | Fix the existing feed and let collectors reach it in `robots.txt` | No change | Any time, beside the page work |
| B | Add the share switch | One column on `journals` | With the admin journals step |
| C | Build the JSON API and its developer guide | No change | After B |
| D | Report articles that were removed, so the national site removes them too | One small table | After C |
| E | Trial with the Ministry, then adjust | No change | Last |

The API needs Cambodian articles to be useful. The library holds one article today, from a foreign journal, so there is nothing to send yet.

### Questions for the Ministry

- [ ] Will the national site collect by OAI-PMH, JSON or both?
- [ ] Does it want only details and links, or copies of the PDFs too?
- [ ] Which journals may join: is an ISSN or peer review required?
- [ ] Should a journal with its own website send directly, or through PTEC Library?
- [ ] Who is the Ministry’s technical contact?

## Build order

Each step is one pull request that can go live by itself. API step A can run beside them; steps C to E follow the admin journals step.

1. **Shared parts:** styles, access label, article row, table of contents, Details table.
2. **Article page:** where readers from Google Scholar and DOI links arrive.
3. **Journal, issue list and issue pages:** built together, because they share one layout.
4. **Main page:** header, tabs, filters and list.
5. **Admin journals:** the five screens, with the national website switch (API step B).
6. **Admin journal articles:** the list and the four tabs, with article tables.
7. **Clean-up:** remove unused components and messages, update `docs/JOURNALS-REDESIGN.md`.

### Checks before each step goes live

- [ ] Page addresses, Google Scholar tags, structured data and the download rules are unchanged
- [ ] `e2e/journals.spec.ts` and `e2e/journal-article.spec.ts` pass; layout checks are updated, access checks are never removed
- [ ] English and Khmer, light and dark, at 375, 768, 1024 and 1440px
- [ ] Tested with one article, many articles, no file, no abstract, no cover, and a very long title
- [ ] Keyboard use and the existing accessibility test pass

## Sources and limits

The standards and example sites are linked where they are used above. Two limits:

- The full NISO PIE-J document could not be opened, so its row uses only the official summary page.
- The live pages were read as text together with the source code, not viewed as screenshots.

The mockup uses invented sample journals and articles, with a few real names as examples. None of it is library data, and none of it should be added from the mockup.
