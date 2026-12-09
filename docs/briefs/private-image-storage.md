# Brief: uploads go to private storage; the repository keeps only what the site serves

Status: **exploration, not started.** Written for a session with no knowledge of
earlier conversations. Read `AGENTS.md` first; it has the rules for working here.
Delete this file in the pull request that finishes the work.

## The idea

Today each photograph's source file is committed to this repository, which is public.
The owner wants to explore this instead:

- A photograph uploaded in the back panel is kept in **private storage**, not in git.
- The repository holds **only what the site serves**: the resized images.

Why: the repository should not contain anything better than what is public on the
site anyway, and it should not grow by a source file for every photograph.

This is a direction to explore, not a decided design. **Step 1 is to settle the open
decisions below with the owner.** Do not start building before that.

## How it works today

| Thing | Where | Notes |
|---|---|---|
| Source file per photo ("original", "master") | `content/originals/<id>.<ext>`, **in git** | 193 files, about 213 MB. Made by `toMaster()` at upload. |
| Resized images ("renditions") | `apps/web/public/media/<id>/<width>.{avif,webp}` and one `.jpg`, **not in git** | 2166 files, about 310 MB, roughly 1.6 MB per photo. Made by `renderPhoto()`. |
| Photo entry | `content/photos/<id>.json` | Sizes, tiny preview, camera details, `aliases`. |
| Fingerprint | `apps/web/public/media/<id>/.source` | Hash of the source's bytes, the quality settings and the rights text. Renditions are current while it matches. |

Flow: the back panel (`apps/admin`, local only) stores the source and renders the
renditions at upload. CI and the host run `pnpm images`, which renders whatever is
missing or stale from the committed sources, then build the site. CI keeps renditions
between runs in a cache; Netlify does the same through a small build plugin.

Code to read first:

- `packages/content/src/node/images.ts`: `toMaster`, `renderPhoto`, `remaster`, `isMaster`, the fingerprint, the rights metadata.
- `packages/content/src/node/repo.ts`: `paths`, `renamePhoto` (moves the source and the renditions folder), `deletePhoto`.
- `packages/content/scripts/images.ts` and `masters.ts`.
- `apps/admin/server/app.ts`: `storeUpload`, the upload and replace-image handlers, `GET /media/:id/:file` (the panel shows thumbnails from the renditions folder).
- `apps/admin/server/import.ts` and `.claude/skills/import-gallery/SKILL.md`: importing a folder as a gallery goes through the same upload code and must keep working.
- `.github/workflows/ci.yml`, `netlify.toml`, `netlify/plugins/media-cache/`.
- `docs/decisions.md` sections 7b (hosting and deploys), 7c (copyright metadata in images), 8 (originals in git).

Check the state of pull request #59 ("Stored originals: no larger than the site
serves, and no camera data"). If it is merged, sources are capped at 2560px and
carry no camera data, and `pnpm masters` exists; this brief assumes that. If it is
not, ask the owner whether it still should be.

## Decisions to settle with the owner first

1. **Where do the served images live?** The owner's starting point is "in the
   repository". Put the numbers in front of them before building:
   - *In git:* the repository is exactly what is public; builds need no image work
     and no access to storage. But it is about 1.6 MB per photo (more than the sources
     were), and git keeps every version: one change to quality, sizes or the copyright
     text rewrites all files and adds their full size to the history again. That has
     already happened twice in this project.
   - *In a public bucket or CDN* (for example `media.<domain>`): the repository holds
     no images at all, builds and deploys are small, and a host's file-count limit
     stops mattering. But the site then depends on a second service, previews need
     the images to exist before a pull request is opened, and image URLs change.
   - Git LFS was considered and set aside: on a public repository the files are still
     public, and the free allowance would be used up by CI and host checkouts.
2. **What is kept privately: the upload as it came, or the reduced master?** Private
   storage removes the reason to shrink the source. Keeping the full file allows
   larger sizes later; it costs storage and upload time (uploads are up to 80 MB).
3. **Which storage?** The owner is considering Cloudflare for hosting, which makes R2
   the natural candidate; any S3-compatible store would do. Confirm what the owner has
   or wants, and its cost at this scale (hundreds of photos).
4. **Who needs access?** If served images are in git, only the back panel on the
   owner's machine does. If CI or the host must fetch sources, that is a secret in
   more places; avoid it unless a decision above requires it.
5. **What is the backup?** Once sources leave git, storage is their only copy inside
   this system. Agree on versioning or a second copy before deleting anything.
6. **The history.** Removing the sources from the current tree does not remove them
   from git's history (about 333 MB of source files across history at the time of
   writing). Rewriting history is a separate, destructive step that only the owner
   decides; see "After the feature" below.

## Constraints

- **Secrets never go into the repository, a file, a log or a chat.** Storage
  credentials are read from environment variables that the owner supplies from their
  own secrets manager. Do not ask the owner to paste a key. The repository is public.
- **Tests never touch real storage or the real `content/`.** Build a storage
  interface with a filesystem implementation used by tests and by anyone without
  credentials; the real implementation is exercised only on the owner's machine.
- **The back panel stays local-only** (section 7 of the decisions).
- **A photo's address can change** (`renamePhoto`, section 4m). The storage key must
  not be the address: use something stable, so that renaming never touches storage.
- **Deciding what to re-render must not need the source.** Today the fingerprint is
  computed from the source's bytes. Record the source's hash in the photo's entry (or
  beside the renditions) so `pnpm images` can tell that everything is current without
  downloading anything, and fetches a source only when it has to render.
- **Keep what the images carry:** the author and copyright metadata (section 7c)
  and the size ladder in `packages/content/src/media.ts`.
- **CI stays under five minutes** for an ordinary change.
- Everything in `AGENTS.md`: a branch and a small pull request per change, `pnpm check`
  before pushing, never commit to `main` (it is protected), no `Co-Authored-By` line
  in commits, update `docs/decisions.md` with each decision.

## A possible shape, to adapt once the decisions are made

Small pull requests, each leaving the site working:

1. **A storage interface** in `packages/content` with a filesystem implementation, and
   a `source` record on the photo (stable key, hash, size). No behaviour change: the
   filesystem store points at `content/originals`.
2. **The real store** (S3-compatible), chosen by environment variables, with a local
   cache folder that git ignores so the panel does not download a source twice.
3. **The panel writes to the store** on upload, replace and delete; import and the
   `import-gallery` skill follow, since they share the code.
4. **Served images move to where decision 1 puts them.** If in git: track the
   renditions, stop rendering in CI and on the host, and remove the image caches and
   the Netlify plugin. This is one large content commit; do it alone.
5. **Migration:** a command that puts every existing source into the store, verifies
   each by hash, and only then removes `content/originals` from the tree.
6. **Docs:** rewrite section 8 of the decisions, update `README.md`, the skill and
   this brief's removal.

## Done means

- A photo uploaded in the panel leaves no source file in the repository's working
  tree, and appears on the built site.
- A fresh clone plus `pnpm install && pnpm build` produces the complete site without
  storage credentials, if served images are in git; otherwise the brief's replacement
  in the decisions says exactly what a build needs.
- Replacing an image, renaming a photo's address, deleting a photo and importing a
  folder all still work, each with a test against the filesystem store.
- `pnpm check` passes, and a CI run for a code-only change takes under five minutes.
- The owner has done one real upload against the real store and seen it on the site.

## After the feature: the history

Only with the owner's explicit go-ahead, and after everything above is merged and
verified: rewrite history so the old source files are gone, then force-push. It
needs branch protection lifted for that moment and a fresh clone everywhere
afterwards; every commit gets a new identifier. It cannot un-publish what was public:
copies may exist, and the host keeps old commits reachable by direct link for a
while. All old branches are already deleted, so only `main` and any open pull request
are affected.

## Not part of this

Moving the content files (`content/photos`, galleries, settings) out of git, a
database, logins for the back panel, or changing hosts. Hosting is kept neutral on
purpose (section 7b).
