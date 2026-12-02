# Marcin Pajak · photography portfolio

A fast, bilingual (English / Polish) photography portfolio with a local back panel.
Phase 1 is file-based: content is JSON plus image files in this repository, and the
public site is prerendered to static HTML.

| | |
|---|---|
| Public site | Astro 7, prerendered, React islands only where interaction is needed; its own small components on the shared theme tokens |
| Back panel | Local-only Hono API + React UI, writes the content files |
| Design system | One [Astryx](https://astryx.atmeta.com/) theme shared by both apps: full component set in the back panel, tokens only on the public site |
| Content | JSON files validated with zod; images resized with sharp |
| Tests | Vitest (unit, API) and Playwright (browser, accessibility) |

## Run it

Requires Node 22.13+ and pnpm.

```bash
pnpm install
pnpm images        # generate resized images (about 20 s for the sample set; incremental afterwards)
pnpm dev           # public site        → http://localhost:4321
pnpm admin         # back panel (local) → http://127.0.0.1:4311
```

Other commands:

```bash
pnpm build         # images + production build into apps/web/dist
pnpm preview       # serve the production build
pnpm typecheck     # all packages
pnpm test          # unit and API tests
pnpm e2e           # browser + accessibility tests (needs a build first)
pnpm check         # everything above, in order: the pre-merge gate
```

## What is where

```
apps/
  web/      public site (Astro)                     pages, layouts, islands, i18n strings
  admin/    back panel (Hono API + React/Astryx)    never deployed, binds to 127.0.0.1
  e2e/      Playwright tests for both apps, demo recording script
packages/
  content/  the contract: schemas, filter engine, image URL rules, file storage, image pipeline
  theme/    the design theme (Pantone colours → Astryx theme → CSS)
content/
  site.json, taxonomy.json, photos/*.json, galleries/*.json, originals/*
docs/       architecture, decisions, roadmap
```

## How the pieces fit

```
 back panel ──writes──▶ content/*.json + originals ──▶ image pipeline ──▶ public/media/<id>/<width>.<fmt>
                                 │                                                  │
                                 └────────────── astro build ───────────────────────┘
                                                      │
                                              static site (dist/)
```

1. In the back panel you upload a photo and fill in its details. The API validates
   them, stores the original, reads dimensions and EXIF, writes `content/photos/<id>.json`
   and generates every image size.
2. Categories are dynamic. Types, countries, tags and years are whatever the photos
   use: tag one photo "Poland" and Poland appears in the filters. `taxonomy.json`
   only holds the translated labels.
3. The site build reads the same files and prerenders every page in both languages.
4. You publish by committing the content changes and deploying `apps/web/dist`.

More detail: [docs/architecture.md](docs/architecture.md) · decisions and trade-offs:
[docs/decisions.md](docs/decisions.md) · phases: [docs/roadmap.md](docs/roadmap.md).

## Features

- **Home**: one selected photo rendered through a WebGL shader (develops on load,
  ripples under the pointer) and a quote that writes itself. Falls back to the plain
  image for reduced-motion users or without WebGL.
- **Photos**: favourites by default; free combination of type, country, colour or
  black & white, year and tags; sorting; pagination. The whole state lives in the URL,
  so any view can be shared and the back button steps through filter changes.
- **Masonry grid and photo dialog**: pure-CSS masonry (no layout shift, DOM order equals
  reading order). Clicking a photo opens its page as a full-size dialog: the photo
  large, its details in a sidebar, revealed through a blob that grows from the tile.
  The address bar shows the photo's own URL, arrows and swipes step through the set,
  and Back closes it. Without JavaScript the same link simply opens the page.
- **Galleries**: their own entity. A gallery is a saved filter (stays up to date
  automatically), plus hand-picked additions, exclusions, pinned order and a cover.
- **Images**: AVIF and WebP at 400 / 800 / 1280 / 1920 / 2560 px, a JPEG fallback, a
  blurred inline preview and the dominant colour as placeholder.
- **Data saver**: a header toggle (also follows the browser's Save-Data setting) that
  caps image sizes. On a phone the Photos page drops from about 890 KB to 250 KB of images.
- **Languages**: `/en/…` and `/pl/…`, hreflang links, translated interface, and
  English/Polish fields for all content with fallback to English.
- **Accessibility**: semantic HTML, skip link, visible focus, keyboard-operable
  filters and viewer, reduced-motion support; axe checks on every page type in CI.
- **SEO**: static HTML, canonical and hreflang links, Open Graph images, JSON-LD,
  sitemap, one indexable page per photo.
- **Design system reference**: `/en/design-system/`.

## Sample content

The 54 photographs are freely licensed files from Wikimedia Commons, used as
development data. Author, licence and source are stored with each photo and shown on
its page. Replace them with your own in the back panel. The About text is a placeholder.

**Before publishing:** the footer states that all photographs are the site owner's own.
That is only true once the samples have been replaced.
