# Decisions and trade-offs

Short records of the choices that shaped phase 1, with what was given up.

## 1. Astro, prerendered

**Chosen** over Next.js and SvelteKit. Content changes only when the owner
publishes, so every page can be HTML at build time: fastest possible first paint,
best for search engines, hosting is any static file server.
**Cost:** filtering happens in the browser, and publishing means a rebuild.
**Exit:** Astro can render on demand per route; phase 2 can move the Photos page
to server rendering without changing the rest.

## 2. Astryx as the design system, with limits on the public site

**Chosen:** the back panel uses Astryx fully; the public site uses the same theme
and Astryx components inside its interactive islands.
**Finding:** Astryx is a React library with a large baseline. Its component
stylesheet is about 48 KB compressed and the shared runtime about 115 KB.
**Mitigations applied:** static pages load only the tokens; the theme is applied
through the document (`data-astryx-theme` plus the prebuilt stylesheet) rather than
the runtime provider; the photo dialog is hand-written on the native `<dialog>` and
loads on demand; the schema library is kept out of browser bundles. The Photos page
went from about 400 KB to 269 KB of JavaScript, and gallery pages, which no longer
use any Astryx component, ship 72 KB of JavaScript and 13 KB of CSS.
**Still open:** 269 KB is more than a bespoke implementation would need (a
hand-written explorer would be roughly 80 KB including React). If Photos-page
weight becomes a priority, replace the island's controls with small components on
the same tokens and keep Astryx for the back panel.
**Risk:** Astryx is in beta (0.7). The theme and component APIs may change.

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
Contact appears only when an email or Instagram is set in the back panel; the
Instagram field accepts a handle or a full profile link.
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

## 4i. The header's edge dips under the name

The header's bottom line is straight except for a short, slightly lopsided sag in
the middle, under the name. The sag is a clipped shape with the header's own frosted
background, so it behaves the same when photos scroll beneath it; the straight line
is drawn as two halves that stop where the sag begins. It is hidden over the home
hero, where the header has no edge.

## 5. Handwritten quote without a font download

The quote is converted to glyph outlines at build time and animated with CSS. The
page ships SVG paths (a few KB) instead of a font, works without JavaScript and is
skipped for reduced-motion users. The real text stays in a `<blockquote>`.
**Limit:** outlines are traced and then filled, which reads as handwriting for a
thin script face but is not a true single-stroke pen path.

## 6. Data saver

A manual switch plus the browser's Save-Data preference. Implemented by swapping
`srcset` lists before images load.
**Limit:** on the very first visit an eagerly loaded hero image may already be in
flight when the switch is read.

## 7. Back panel is local only

No login, no hosting, no attack surface. The price is that publishing needs a
commit and deploy from this machine. Phase 2 revisits this together with the database.

## 8. Originals are committed

`content/originals` (about 120 MB for the sample set) is in git so the repository
is self-contained. Past a few hundred photos, move originals to object storage or
Git LFS.

## 9. Known gaps

- Astryx's multi-select list has a scroll container that is not itself focusable
  (flagged by axe; keyboard use is not blocked). Excluded in one test, with a note.
- Automated accessibility checks pass, but a manual screen-reader pass has not been done.
- Prints is a placeholder page.
- Photo page neighbours follow global newest-first order, not the gallery you came from.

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
  marked as English; after changing page, focus stays on the pagination control; a photo without
  categories renders an empty labelled list.
