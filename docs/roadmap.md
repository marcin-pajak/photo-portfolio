# Roadmap

## Phase 1 · file-based (this release)

Static public site, local back panel, content as JSON files, images resized locally.
Done when: `pnpm check` is green and the site can be deployed as static files.

## Phase 2 · database and hosted editing

Goal: edit from anywhere, publish without a rebuild.

1. **Storage.** Implement the repository interface (`packages/content/src/node/repo.ts`)
   on a database (SQLite or Postgres). The zod schemas stay the contract; add a
   migration that imports the JSON files.
2. **Images.** Move originals and renditions to object storage behind a CDN; run the
   pipeline as a job on upload.
3. **Back panel.** Host it, add authentication and roles, add an audit trail.
4. **Photos page.** Render on demand with filters applied on the server
   (crawlable filtered views, no index shipped to the browser), or keep it static
   and fetch the index.
5. **Publishing.** Draft and published states, preview links, scheduled publishing.

## Phase 3 · prints and reach

- Prints: products, sizes, pricing, checkout or enquiry form.
- Home page beyond the single photo: featured galleries, recent work.
- Search by text; map view by location.
- Analytics that respects privacy; image CDN with per-device negotiation.

## Suggested next steps for phase 1

- Choose hosting and set `SITE_URL`.
- Replace the placeholder About text and contact details.
- Manual accessibility pass with a screen reader.
- Decide on the Photos page weight trade-off (see decision 2).
