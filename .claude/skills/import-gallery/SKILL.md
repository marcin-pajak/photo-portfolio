---
name: import-gallery
description: Bring a local folder of photos into the portfolio as a new hidden gallery, on a branch and through a pull request. Use when the owner points at a folder of photos and asks to import, add or upload it as a gallery.
---

# Import a folder of photos as a gallery

The mechanical part is one command, `pnpm gallery:import`. It does exactly what dropping the
folder on the back panel's Upload screen does (it calls the same code), so the result does not
depend on who runs it. Do not re-implement any of it by hand: no ad-hoc scripts, no resizing,
no renaming, no writing photo or gallery JSON yourself.

What the command does:

- Reads every image in the folder (sub-folders too), in file-name order with numbers compared as numbers.
- Creates a **hidden** gallery titled after the folder (or `--title`).
- Stores each photo as a master of at most 3200px, named `<gallery>-1`, `<gallery>-2`, …; camera file names are dropped.
- Writes each photo **hidden**, titled "<Gallery> <n>", with camera data and date read from the file, and adds it to the gallery.
- Applies the shared details given on the command line to every photo.

## Steps

1. **Ask only for what is missing.** Needed: the folder. Optional: gallery title (default: the
   folder's name) and shared details (photography type, country, tags). If the owner gave none
   of the optional ones, go ahead without them; they can be set in the panel.
2. **Branch from an up-to-date `main`** (see AGENTS.md; never commit on `main`):
   `git checkout main && git pull && git checkout -b content/<gallery-address>`
3. **Dry run**, and show the owner the plan it prints:
   `pnpm gallery:import "<folder>" [--title "…"] [--type <type>]… [--country <country>] [--tag <tag>]… --dry-run`
4. **Run it** without `--dry-run`. If it says the gallery already has photos, stop and ask
   whether to add after them (`--append`); never decide that yourself.
5. **Do not publish and do not invent titles.** Everything stays hidden. Titles, descriptions,
   order and publishing are the owner's, in the back panel: Galleries → the gallery →
   "Review photos", then "Publish gallery and N hidden photos". Suggest titles only if asked,
   and then as a list for the owner, not written into the files.
6. **Check:** `pnpm check` must pass.
7. **Commit and open a pull request** with the new `content/` files only (never
   `apps/web/public/media`). In the description list the gallery, the number of photos and the
   shared details used, and say that everything is hidden until the owner publishes it.
8. **Report** the gallery's panel address the command printed, and the PR link.

## If something fails

- A photo that fails is listed with its error and the command exits non-zero; the others are in.
  Report it; do not retry with a different method.
- Source folders stay out of git: if the folder is inside the repository, check that it is
  ignored (`.gitignore` has `new-images-*/` and `photos-part-*/`) before committing.
