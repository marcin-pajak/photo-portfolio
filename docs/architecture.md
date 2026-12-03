# Architecture

## Principles

1. **One contract, three consumers.** `packages/content` defines the shapes
   (zod schemas) and the rules (filtering, image sizes). The back panel writes
   through it, the image pipeline enriches through it, the site reads through it.
   A change to the model is made once.
2. **Static first.** Pages are HTML at build time. JavaScript is added only where
   a page is interactive, and only on that page.
3. **Progressive enhancement.** Every photo tile is a real link to a real page.
   Filters, the photo dialog and the hero effect are layered on top; without them the
   content is still reachable.
4. **Storage is a detail.** Phase 1 keeps content in files. Only
   `packages/content/src/node/repo.ts` knows that.

## Content model

| Entity | File | Notes |
|---|---|---|
| Photo | `content/photos/<id>.json` | title and description (en, pl), types[], country, region, year, date taken, colour mode, tags[], favourite, published, show camera and lens, show exposure settings, available as print, credit, EXIF, image meta |
| Gallery | `content/galleries/<slug>.json` | saved filter + include[] + exclude[] + pinned[] + cover + sort |
| Taxonomy | `content/taxonomy.json` | translated labels for type, country and tag ids |
| Site | `content/site.json` | name, tagline, home photo and quote, about text and photo, contact |
| Original | `content/originals/<file>` | the uploaded file, never modified |

Ids are slugs (`lago-di-braies-dolomites`). Category values are ids too (`italy`),
with labels looked up in the taxonomy and a readable fallback derived from the id.

### Why galleries are not tags

Tags describe what is in a photo. A gallery is an editorial decision: it has a
title in two languages, a description, a cover, an order, and sometimes one photo
that does not match any rule. Modelling it as "saved filter plus picks" gives
automatic galleries (Iceland = country is Iceland), curated ones (Dolomites = six
chosen photos) and mixed ones, with one shareable URL each.

## Filtering

`packages/content/src/filter.ts` is pure and shared by the site and the back panel.

- Values inside one facet are OR-ed; facets are AND-ed.
- "Newest first" and "oldest first" go by **when a photo was taken**, never by when it
  was uploaded: the full date if known (read from the file on upload, editable in the
  back panel), otherwise the start of its year. Photos with no date come last. Upload
  time only breaks ties.
- Counts for a facet ignore that facet's own selection, so each option shows what
  choosing it would return.
- `parseQuery` / `toQueryString` map the state to the URL and back, omitting
  defaults: a bare `/photos/` means favourites, `?show=all` the archive, any facet
  switches favourites off unless `show=favorites` is present.

The Photos page is prerendered with the default view. The island receives the
compact index of all photos as props and filters in the browser; a filtered URL is
applied right after hydration (the prerendered results are hidden until then to
avoid a flash of the wrong photos).

**Scaling note.** The index is inlined in the page. At around 1,000 photos it
should move to a fetched JSON file or a server endpoint; phase 2 covers this.

## Images

`packages/content/src/node/images.ts`, run by `pnpm images` and on upload.

```
original ──▶ 400 / 800 / 1280 / 1920 / 2560 px  ×  AVIF + WebP
         ──▶ 1280 px JPEG (social cards, legacy)
         ──▶ 24 px blurred preview (inline data URI) + dominant colour → photo JSON
```

Never upscaled; EXIF orientation applied; incremental (files newer than the
original are kept). Renditions live in `apps/web/public/media` and are not
committed: they are a build product of `content/originals`.

`<picture>` offers AVIF, then WebP, then JPEG, with `sizes` matching the layout.
Each `<source>` also carries a capped list for data-saver mode; an inline script in
`<head>` swaps it in before images are requested.

## Public site

- `src/layouts/Base.astro`: head (SEO), header, footer. No framework JS.
- `src/pages/[lang]/…`: one file per page type, generated for `en` and `pl`.
- `src/islands/`: React islands (`PhotoExplorer`, `FilterMenu`, `GalleryGrid`, `PhotoGrid`, `PhotoViewer`).
- `src/components/PhotoDetails.tsx`: a photo's details, rendered statically on the photo page and live in the dialog.
- `src/components/hero-canvas.ts`: the WebGL effect, plain TypeScript.
- `src/lib/handwriting.ts`: converts the quote to SVG glyph outlines at build time.

Static pages load only the design tokens (about 13 KB of CSS). Pages with islands
load React and the site's own island code. The public site ships no Astryx
components or runtime, only the shared theme's tokens. The photo dialog is loaded on
demand (on hover, focus or first open).

| Page | HTML | CSS | JS | Fonts | Images (first view) |
|---|---|---|---|---|---|
| Home | 22 KB | 13 KB | 3 KB | 65 KB | 186 KB |
| About | 3 KB | 13 KB | 0 | 65 KB | 50 KB |
| Photos (desktop) | 33 KB | 19 KB | 76 KB | 65 KB | 248 KB |
| Gallery | 11 KB | 13 KB | 72 KB | 65 KB | varies |

Compressed sizes, measured on the production build.

## Back panel

`apps/admin`: a Hono API and a React UI served by one process on 127.0.0.1.

- The API is the only writer of `content/`. It validates with the same zod schemas
  and returns field-level errors.
- It refuses requests whose `Host` or `Origin` is not local, so another website
  open in the browser cannot call it.
- Uploads are decoded with sharp before being accepted; file names are regenerated.
- Server-owned fields (`id`, `file`, `image`, `createdAt`, `exif`) cannot be set by a form.

## Design system

`packages/theme/src/portfolio.ts` is the single theme source: three brand colours
feed Astryx's palette generator, plus type, radius and a few explicit tokens.
`pnpm --filter @portfolio/theme build` produces the theme stylesheet and a
tokens-only stylesheet. Both apps consume the same output, so a colour change is
one edit.

## Testing

| Layer | Tool | What it covers |
|---|---|---|
| Unit | Vitest, `packages/content` | filter semantics, URL round trip, galleries, helpers |
| API | Vitest, `apps/admin` | every endpoint against a temporary content directory |
| Browser | Playwright, `apps/e2e` | site flows on the production build; back panel flows on throwaway content |
| Accessibility | axe-core in Playwright | every page type, both languages, desktop and mobile, open photo dialog and filter list |

Browser tests derive their expectations from the content files, so they keep
passing when content changes.
