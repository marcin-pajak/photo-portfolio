# Decisions and trade-offs

Short records of the choices that shaped phase 1, with what was given up.

## 1. Astro, prerendered

**Chosen** over Next.js and SvelteKit. Content changes only when the owner
publishes, so every page can be HTML at build time: fastest possible first paint,
best for search engines, hosting is any static file server.
**Cost:** filtering happens in the browser, and publishing means a rebuild.
**Exit:** Astro can render on demand per route; phase 2 can move the Photos page
to server rendering without changing the rest.

## 2. Astryx: the back panel's component library, the public site's token source

**Original plan:** Astryx everywhere, with one custom theme shared by both apps.
**What happened on the public site, in three steps:**
1. Astryx rendered fine in Astro, but its baseline was heavy: about 48 KB of CSS and
   115 KB of shared runtime for any page that mounted a component.
2. The lightbox was replaced by the photo dialog (4b), which took Astryx off gallery pages.
3. The Photos filters were replaced by the site's own controls. The Astryx selectors
   could not be given the site's look (organic shapes, thick green outlines, no box)
   without fighting the library, some of their built-in strings stayed in English on
   Polish pages, and their unchecked state was easy to misread as checked.

**Where it stands:** the back panel uses Astryx components fully. The public site
uses the shared theme's tokens (colour, type, spacing, radius, motion) and no Astryx
components or runtime.
**Result on the Photos page:** JavaScript 269 KB to 76 KB, CSS 60 KB to 19 KB.
**Cost:** the site now owns a small set of controls (tabs, filter menus, chips,
pagination, dialog) and their accessibility. They are built from native elements
(radios, checkboxes, buttons, select, dialog) to keep that burden small, and each has
keyboard and axe tests.
**Risk that remains:** Astryx is in beta (0.7); the theme format may change.

## 3. Colours

Pantone uncoated inks have no exact screen value. The theme uses these approximations:
2347 U `#E74536` (accent), 2411 U `#4B624B` (neutral seed), P 179-1 U `#F5F5F1` (paper).
The accent on paper has a contrast ratio of about 3.6:1, enough for graphics and
large text but not for body text, so links use a darker accent (`#B1150D`, 6.5:1).

## 4. Pure-CSS masonry

Each tile spans `round(100 × height ÷ width)` grid rows, and the row unit is derived
from the container width. The server-rendered HTML is already the final layout, so
nothing moves on load, and DOM order matches reading order (important for
keyboard and screen-reader users). JavaScript masonry libraries reorder or
reposition after load.

## 4a. Organic frames on gallery covers

Covers are clipped to hand-drawn blobs with the CSS `shape()` function and sit inside
a 3px brand-green ring with a gap. The ring, the gap and the photo are three nested
layers clipped to the same outline. On hover and focus an accent arc grows around the
ring from one point (a conic gradient whose angle is an animated registered property).
**Fallbacks:** without `shape()` the frame has plain rounded corners; without
`@property` the ring changes colour at once. Keyboard focus shows the same ring and underline as hover, without the boxed outline:
the underline is a new mark (3.6:1 against the page) and the ring thickens, because
green to orange alone is too weak a difference to signal focus.

## 4b. The photo dialog is the photo page

Clicking a tile opens the photo's page as a full-size dialog instead of a separate
lightbox with its own, thinner content. One component (`PhotoDetails`) renders the
details both on the static page and in the dialog, so they cannot drift.

While the dialog is open the address is the photo's own URL: opening pushes one
history entry, arrows replace it, and closing goes back. Closing is always driven
by the browser's history event, so the Close button, Escape and the Back button
are one code path. Reloading or sharing the address gives the real page.
**Full screen:** a button in the corner, or a tap or click on the photo, hides the
details and gives the photo the whole screen on a dark ground. It is a layout change
that works everywhere (iPhones have no full-screen mode for web pages); where the
browser does offer one, it is switched on too. Escape leaves full screen first and
closes the dialog on the next press.
In full screen the buttons fade out so only the photograph is left. They show for a
moment on entering, come back when the mouse moves (and stay while it rests on one)
or when Tab is pressed (and stay while the keyboard is on them), and go at once when
an arrow key turns the page. The mouse pointer hides with them. Faded buttons remain
for assistive technology; a tap where one was reaches the photo instead (`lib/quiet-controls.ts`).
The photo's own page has the same full-screen view (a small script and a native
dialog; that page uses no framework code). Its arrows, the arrow keys and a swipe load
the neighbouring photo's page with `#full` in the address, so full screen carries over
from page to page and survives a reload; leaving full screen removes the marker.
**Touch:** the photo follows the finger sideways and turns the page past a fifth of
the screen's width, springing back otherwise and resisting at the ends of the set.
A swipe may begin on the arrow buttons, which sit at the screen edges on a phone.
A quick flick counts as well as a long drag. On iPhone a sideways touch is also held
back from the browser on its first move (`lib/swipe.ts`), because `touch-action` alone
did not stop Safari from taking slightly diagonal swipes as scrolling.
A mouse drag does the same as a finger. On the photo's own page the photo can be
swiped too, in the page and in full screen; there the swipe loads the neighbouring page.
On a phone held sideways the photo gets the full height of the screen.
**Gallery context:** photo links on a gallery page carry `?gallery=<slug>`, in the
dialog's address and in the plain links alike. The photo's own page reads the
gallery's order from a small JSON file (`/data/<lang>/galleries.json`) and keeps
"previous", "next", the link back and a "3 of 6" position within that gallery. The
bare address, an unknown gallery, or a photo that is not in the gallery all fall back
to the archive's order, which is also what is built into the HTML. The canonical
link stays the bare address, so search engines see one page per photo.
**Costs:** no pinch-zoom (the previous lightbox had it); a filtered view can no
longer be shared with a photo open in it, only the list or the photo.
**Detail worth knowing:** after reloading a photo address that was opened as a
dialog, browsers treat Back as a move within one document. The photo page
therefore reloads when the address changes under it.

## 4c. Gallery page header

The header was five stacked lines. The back link, photo count and "open in Photos"
link now share one line above the title, separated by small green pebbles, and a
hand-drawn green rule closes the header. The rule is a filled SVG shape rather than
a stroked line, so its thickness can swell and thin like a brush stroke.

## 4d. Gallery grids are looser than the archive

Galleries are small curated sets, so their grid trades structure for presence:
three columns at most, gaps of about 10px, corners softened unevenly at rest, and
the first photo shown two columns wide when it is a landscape shot.
**Why only the first:** in a masonry grid a wide tile anywhere else needs two
columns free at the same height, which leaves holes above it. The lead photo is
chosen with the gallery's pinned order.
**Limit:** the gap cannot go below 8px, because the hover and focus ring is drawn in it.
The Photos archive keeps the regular four-column grid.

## 4e. About page

The photo sits in the same organic frame as the gallery covers (upright), and the
text is split into sections, Bio and Contact, separated by a short green stroke.
On a phone the order is title, bio, photo, contact, which is also the source order;
on wide screens the photo moves to its own column.
Contact appears only when an email, Instagram or 500px is set in the back panel; the
Instagram and 500px fields accept a handle or a full profile link.
**Email harvesting:** the address is not written whole in the HTML. The page carries a
readable "name [at] domain" form and the two halves reversed; a small script builds
the real link in the browser. That defeats simple harvesters, not ones that run
scripts. A contact form or a replaceable alias address is the stronger option.

## 4f. Header: one navigation line with the name in the middle

The name sits in the exact centre with an accent pebble on each side; the links
hug it from both sides (two before, two after), so the row reads as a single
navigation rather than two groups at the edges. The two header buttons sit alone at
the far end. In the markup the order is links, name, links, which is also the
reading and tab order.
Below 60em the single line would run into the buttons, so the name takes its own
row with one button on each side and the links sit centred beneath it.

## 4g. Fonts load without the text jumping

Two measures, because either alone leaves a visible jump:
- **Preload.** The exact font files the stylesheets use are preloaded (two for
  English, four for Polish, which needs the extended Latin files), so they are
  usually ready before the first paint.
- **Metric-matched stand-ins.** If the fonts are late, the page is drawn in local
  fonts resized to match: Arial at 100.7% for Figtree, Georgia at 105.9% for
  Fraunces. Measured widths are within 2% across Polish, English and short labels.
  Before, body text fell back to the system font (about 8% narrower).

**Related trap:** column widths were set in `ch`, which is the width of "0" in
whichever font is showing, so columns resized by about 25% on the swap. They are
now in `em`. A test holds the fonts back and asserts that text widths stay within
2% and that the page records no layout shift.

## 4h. Photos filters

Tabs for Favourites and All photos stand on a green line that divides the controls
from the photos; the active tab opens into it. Each filter is a button with an
organic outline that opens a list of native checkboxes. Colour has two: ticking
neither or both shows everything; the URL cannot express "both", so that state is
kept on the page only. A choice
that is off is an empty outlined box; on is filled green with a tick. There is no
search inside the lists: the longest has about twenty entries. Sort is a native
select at the end of the result row, beside the photo count, on every screen size.

## 4i. The header's edge dips under the name

The header's bottom line is straight except for a short, slightly lopsided sag in
the middle, under the name. The header is one shape: it is made taller by the depth of
the sag and cut with `shape()`, so the sag shares the header's background and blur
and there is no seam when photos scroll beneath it (a first version used a separate
piece, and the join showed). The straight line is drawn as two halves that stop where
the sag begins. Without `shape()` the header keeps a plain straight border. It is hidden over the home
hero, where the header has no edge.

## 4j. The header stops sticking when zoomed far in

Below 40em of viewport height the header scrolls away with the page instead of
staying pinned. At 400% zoom a 1280 x 1024 window is only 256 CSS pixels tall, and a
pinned header would cover a large share of it. The threshold is in em, so it
responds to browser zoom and to enlarged text. Phones in landscape get the same
behaviour, which suits their short screens.

## 4k. Arranging a gallery by hand

A gallery's photos follow its sort order until the owner places one. In the back
panel's gallery editor the Order list can be dragged by its handles (mouse, touch, or
the keyboard: the handle, then arrow keys). A move pins the moved photo and the ones
before it, in that order, and no more: the photos after it keep following the sort
order, and so do photos that join the gallery later through its filter. "Back to sort
order" clears the pins. This reuses the existing `pinned` field, so the public site
and the gallery files did not change; the separate "Pinned to the front" picker was
replaced by the list.
**Cost:** to move one photo into the middle of a long gallery, everything before it
becomes fixed, so a photo added later that would sort among those lands after them.

## 4l. Uploading a folder as a gallery

A set of photos curated in a folder goes in at once. On the Upload screen a gallery
is chosen (or a folder is dropped or chosen, and its name becomes a new gallery), and
details shared by the whole set (type, country, tags) are given once.
- **Names:** photos uploaded into a gallery are named after it and numbered
  (`lofoten-1`, `lofoten-2`, …), in file-name order with numbers compared as numbers.
  Camera file names are dropped. That is the photo's first address; it follows the
  title once the photo is titled (see 4m). A later drop into the same gallery carries
  on counting.
- **Hidden until confirmed:** the photos are hidden, and so is a gallery created this
  way, so a half-finished set never reaches the site.
- **Membership:** the photos are added to the gallery by hand (its include list), so
  they stay in it whatever its filter says.
- **Shared details are a starting point:** they are written into each photo at upload;
  exceptions are edited per photo afterwards.
- **One code path:** `pnpm gallery:import <folder>` does the same from the command line,
  by calling the panel's own API in process (`apps/admin/server/import.ts`). An agent
  uses that command (the `import-gallery` skill describes the steps around it: branch,
  dry run, checks, pull request), so the result does not depend on who runs it. It
  refuses to import into a gallery that already has photos unless told to append.
  A skill plus a command was chosen over an MCP server: nothing to keep running, and
  the same command works for a person in a terminal.
- **Prefill:** optionally, an agent suggests titles, descriptions and tags so the owner
  tweaks rather than starts from blank fields. `pnpm gallery:prefill <gallery> --list`
  gives it each photo to look at and the tags already in use; `--apply <file>` writes
  its suggestions through the panel's API. Suggestions only go onto hidden photos that
  still have their upload title, tags are added to the existing ones, and a file that
  names a photo outside the gallery is refused whole. The wording itself is the one
  part of an import that is not the same every time; the rules for it are in the skill.

## 4m. A photo's address follows its title, until it is published

A photo's address (`/photos/<address>/`) is also the name of its files. The rule:

- **Hidden photo:** the address follows the English title every time the photo is
  saved in the back panel. `dolomites-1` becomes `larches-by-the-lake` when it is
  titled, and changes again if the title does. Nobody has the address yet, so nothing
  can break. Two photos with the same title get `…-2`.
- **Published photo:** the address stays, whatever happens to the title, because
  links to it may have been shared or indexed. The editor offers "Change address to
  /photos/…/" when title and address differ; that is a deliberate act with a
  confirmation.
- **Old addresses keep working.** A published photo that is moved remembers its
  earlier addresses (`aliases` in its file). The build makes each one a small page that
  sends visitors and search engines to the current address, in both languages, and
  leaves it out of the sitemap. Pages rather than a host's redirect rules, so it works
  on any host and in the local preview.

Renaming moves the photo's entry, its original and its resized files, and updates
every gallery and setting that names it (`renamePhoto` in `packages/content`).
**Why not always automatic:** polishing the title of a live photo would silently break
every link to it.
**Cost:** suggested titles from `pnpm gallery:prefill` also set addresses, since they
are saved onto hidden photos; the command prints each change.

## 5. Handwritten quote without a font download or JavaScript

The quote is drawn at build time and animated by the SVG itself; the real text stays
in a `<blockquote>`. It is set in **Fraunces Italic** (weight 300), the italic of the
heading typeface, and written in about 4.5 seconds.
**Why this face:** the first version used Caveat, a casual script. Visitors found it
unrelated to the rest of the page and the writing slow (6 to 7 seconds). Compared on
the home photo: other scripts (still a third typeface), Figtree Italic (reads as
interface text), Fraunces upright (looks typeset, not written), and Fraunces Italic at
200, 300 and 400. Weight 300 kept the lightness and stayed legible over the photo.

Two ways of showing it, chosen per quote at build time:

1. **Tegaki** (https://tegaki.ink, MIT): the letters are written along pen strokes, in
   order, clipped to the letter outlines. Tegaki draws a font from a "bundle" of
   strokes per letter. Ours was made in Tegaki Studio from the font file and covers
   Latin Extended (330 letters, Polish included); how is written down in
   `apps/web/src/assets/fonts/quote/README.md`. It needs the `harfbuzzjs` package at
   build time to place the letters.
2. **Outline tracing** (our own): each letter's outline is traced and then filled, in
   the same typeface. Used for text with a character outside the bundle, and shown
   still to visitors who prefer reduced motion, because Tegaki's SVG animation cannot
   be switched off from CSS.

**Cost:** the drawing adds about 27 KB compressed to the home page's HTML. With
Tegaki's default settings it was 119 KB; a constant pen width looks the same once the
strokes are clipped to the outlines. The bundle adds about 1 MB to the repository.
**Speed:** at its natural pace this typeface takes over a minute to write, so the
4.5 seconds is a speed-up of about fifteen times; longer quotes get proportionally
more time.

## 6. Data saver

A manual switch plus the browser's Save-Data preference. Implemented by swapping
`srcset` lists before images load.
**Limit:** on the very first visit an eagerly loaded hero image may already be in
flight when the switch is read.

## 7. Back panel is local only

No login, no hosting, no attack surface. The price is that publishing needs a
commit and deploy from this machine. Phase 2 revisits this together with the database.

## 7a. Reviewing and confirming a gallery

A gallery brought in as a set is finished in two steps in the back panel.
- **Review:** "Review photos" on a gallery opens the photo editor with the gallery as
  its context: a strip of the gallery's photos, Previous and Skip, and "Save and next"
  (also Ctrl or Cmd + Enter from any field). After the last photo it returns to the gallery.
- **Confirm:** "Publish gallery and N hidden photos" publishes the gallery and every
  hidden photo in it in one request. Photos outside the gallery are not touched.
- **Or the photos alone:** "Publish photos only" publishes the hidden photos and leaves
  the gallery hidden, for a gallery that is not ready (too few photos yet). The photos
  then show in Photos and on their own pages; the site builds no page for a hidden
  gallery and does not list it under a photo, so nothing points at it. "Publish
  gallery" later brings the gallery in.

The gallery editor therefore shows hidden photos as part of the gallery (faded), in
the preview and in the Order list; before, they were left out, so a set that was not
yet published looked empty.
**Cost:** with a saved filter, "publish" also publishes hidden photos that merely match
the filter. The button and the dialog state the number first.

## 7b. Hosting, and deploying from GitHub Actions

The public site is static files, so any static host will do. It is on Netlify (site
`pajak-photos`); the setup is kept host-neutral so that moving, for example to
Cloudflare Pages, is a change of settings.

**One pipeline.** GitHub Actions checks, builds and then publishes what it built: a
preview for each pull request (its address is written on the pull request) and the
live site for `main`. The host does not build anything, so what is published is
exactly what passed the tests, and the resized photos come from the Actions cache.
The deploy steps at the end of `.github/workflows/ci.yml` run only when a host's
credentials are stored as repository secrets:

| Host | Repository secrets | Also |
|---|---|---|
| Netlify | `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID` | in Netlify, stop its own builds, or every push is built twice |
| Cloudflare Pages | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | repository variable `CLOUDFLARE_PAGES_PROJECT` |

With none stored, the workflow only checks, and the host can build from Git as before
(`netlify.toml` holds those settings: `pnpm build`, publish `apps/web/dist`, Node 24,
and a small plugin that keeps the resized photos between Netlify's builds).

**Why not let the host build:** Netlify's free plan builds a private repository only
for one linked Git identity; a second pipeline can drift from the first; and
Cloudflare cannot keep the resized photos between its builds.
**Headers** are in `apps/web/public/_headers`, a file both hosts read.
**Cost:** publishing adds about a minute to the workflow.
**To switch host:** store the other host's secrets, remove the old ones, point the
domain's DNS at the new host.

## 7c. Copyright: who the photographs belong to, said in four places

Copyright exists without any of this; the point is that the claim is visible, travels
with the files, and is readable by machines. One helper (`rightsFor` in
`packages/content/src/rights.ts`) supplies the author and the notice to all of them.

1. **Inside every served image.** The resized files used to carry no metadata at all.
   Each now carries the author and "© year name. All rights reserved." as EXIF
   (Artist, Copyright; plain ASCII, so "(C)" and no accents) and as XMP with the IPTC
   fields: creator, copyright notice, credit line, usage terms, web statement of
   rights, licensor, and "data mining prohibited except search-engine indexing".
   Nothing else from the camera is written: no serial numbers, settings or software.
   A change of author, year or site address rewrites the files (it is part of each
   photo's fingerprint).
2. **In each photo page's data for search engines:** copyright holder, notice, credit,
   a licence link (the terms) and where to ask for a licence.
3. **On the site:** a Copyright section on About, in both languages; the footer's
   "All rights reserved." links to it.
4. **Reserved for machines.** In the EU an opt-out from text and data mining counts
   only if it is machine-readable. Every page has `noai, noimageai` and the W3C TDM
   Reservation Protocol tags; the same goes out as response headers for pages and
   images (`netlify.toml`), in `/.well-known/tdmrep.json`, and `robots.txt` asks the
   known AI crawlers to stay out. Search engines are unaffected.

A photograph credited to another author under their own licence gets their name and
their terms instead, and none of the reservations above.
**Limits:** metadata can be stripped by whoever re-saves a file, and the crawler rules
bind only crawlers that respect them. No visible watermark: it would spoil the
photographs.

## 8. Originals are committed, as web masters

`content/originals` is in git, so the repository is self-contained: every size the
site serves is made from these files. The repository is public, so what is stored
is held to what the site shows:

- **Size:** no larger than the largest size the site serves (2560px on the long edge,
  taken from the size ladder in `media.ts`). A bigger file would be a photograph nobody
  sees on the site but anyone can download from the repository. It was 3200px at first.
- **No camera data:** serial numbers, software and the like are not kept. What the
  site shows of it (camera, lens, settings, date) is read from the upload and stored in
  the photo's entry.
- **The author and the copyright notice** are written in, as in the served images.

The back panel applies this to every upload, and the full-size files stay outside the
repository. `pnpm masters` brings originals stored under earlier rules in line
(`--dry-run` lists them); it leaves compliant files alone.
**Cost:** a JPEG is encoded once more at upload (quality 90), also when it needs no
resizing, because the camera's data cannot be dropped otherwise.
**History:** files replaced in git stay in its history. Shrinking the repository, or
removing the larger files for good, takes a rewrite of history; see the note in the
pull request that introduced this.
Past a few hundred photos, move originals to object storage or Git LFS.

## 9. Known gaps

- Automated accessibility checks pass, but a manual screen-reader pass has not been done.
- Prints is a placeholder page.
- A photo page opened from the Photos filters follows the archive's order, not the filtered results (galleries are handled: see 4b).

## 10. Open findings from the independent review

Fixed in the baseline: script injection through JSON-LD, non-web links in credits,
uploads leaving entries without files, the reserved gallery address `new`, the
public address setting not reaching the build, and slugs for long or Nordic names.

Still open, each a candidate for a small pull request:

- Back panel: a category named like a built-in object property (`constructor`) breaks label lookups.
- Back panel: text typed while "Replace image" is running is overwritten when it finishes.
- Back panel: the local-only guard accepts any local port as origin; tighten it to the panel's own.
- Back panel: a partial update resets omitted fields to their defaults (the panel always sends everything).
- Back panel: ids in URLs are matched case-insensitively on macOS, which skips reference clean-up.
- Content: `file` in a photo entry is not validated against path tricks (only reachable by hand-editing).
- Accessibility: the hero animation has no pause control; English fallback text on Polish pages is not
  marked as English; after changing page, focus stays on the pagination control.
