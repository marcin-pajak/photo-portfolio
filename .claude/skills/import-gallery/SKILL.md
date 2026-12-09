---
name: import-gallery
description: Bring a local folder of photos into the portfolio as a new hidden gallery, on a branch and through a pull request, optionally prefilled with suggested titles, descriptions and tags. Use when the owner points at a folder of photos and asks to import, add or upload it as a gallery.
---

# Import a folder of photos as a gallery

The mechanical part is one command, `pnpm gallery:import`. It does exactly what dropping the
folder on the back panel's Upload screen does (it calls the same code), so the result does not
depend on who runs it. Do not re-implement any of it by hand: no ad-hoc scripts, no resizing,
no renaming, no writing photo or gallery JSON yourself.

What the command does:

- Reads every image in the folder (sub-folders too), in file-name order with numbers compared as numbers.
- Creates a **hidden** gallery titled after the folder (or `--title`).
- Stores each photo as a master of at most 2560px (the largest size the site serves), without the camera's own data, named `<gallery>-1`, `<gallery>-2`, …; camera file names are dropped.
  That name is the photo's first address. While a photo is hidden its address follows its English title on
  every save, so a titled photo becomes `/photos/<its-title>/`. Never rename files or ids by hand.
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
5. **Offer to prefill** titles, descriptions and tags (see "Prefill" below) unless the owner
   already said yes or no. One question, then carry on either way.
6. **Do not publish.** Everything stays hidden. Final wording, order and publishing are the
   owner's, in the back panel: Galleries → the gallery → "Review photos", then
   "Publish gallery and N hidden photos", or "Publish photos only" to put the photos in the
   archive while the gallery itself waits.
7. **Check:** `pnpm check` must pass.
8. **Commit and open a pull request** with the new `content/` files only (never
   `apps/web/public/media`). In the description list the gallery, the number of photos and the
   shared details used, and say that everything is hidden until the owner publishes it.
9. **Report** the gallery's panel address the command printed, and the PR link. If you prefilled,
   say that the texts are suggestions and list anything you were unsure of.

## Prefill (optional): suggested titles, descriptions and tags

The owner then tweaks instead of starting from blank fields. Suggestions go in through a
command, never by editing the JSON files:

1. `pnpm gallery:prefill <gallery> --list` prints JSON: each photo's `id`, a `view` file to look
   at (about 1280px), what is known (date, country, tags), and the `vocabulary` of types,
   countries and tags already used on the site. Photos with a `skip` reason need no suggestion.
2. **Look at every photo** (read its `view` file) before writing about it. Do not describe a
   photo from its neighbours or from the gallery name.
3. Write one JSON file **outside the repository** (for example in the system temp folder), keyed by photo id:
   ```json
   {
     "lofoten-1": {
       "title": {"en": "Harbour at dusk", "pl": "Port o zmierzchu"},
       "description": {"en": "Fishing huts under the last light.", "pl": "Chaty rybackie w ostatnim świetle."},
       "tags": ["sea", "blue-hour"],
       "region": "Reine"
     }
   }
   ```
4. `pnpm gallery:prefill <gallery> --apply <file>`. It writes onto hidden photos that still have
   their upload title, adds tags to the ones already there, and skips the rest. A suggested title
   also gives the photo its address; the command prints each `old → new`. Report them. Do not pass
   `--overwrite` unless the owner asks to replace texts they wrote.

How to write them:

- **Title:** two to five words, sentence case, about what is in the frame ("First snow on the
  ridge"), in English and Polish. No camera or lens names, no numbers, no "untitled", no
  quotation marks. Titles within one gallery must differ.
- **Description:** one plain sentence saying what is seen and, if evident, the light or
  weather. English and Polish, the Polish written naturally rather than word for word.
- **Tags:** up to five per photo, taken from `vocabulary.tags` wherever one fits; add a new
  tag only for something clearly in the photo that no existing tag covers. Lower case.
  Do not repeat the country or the photography type as a tag.
- **Region:** only when the place is certain (the owner said so, or it is unmistakable).
  Otherwise leave it out.
- **Do not state what you cannot see or do not know:** no guessed place names, peaks, dates
  or stories. When unsure, describe plainly what is visible and note the doubt in your report.
- Leave country and photography type alone: they come from the shared details.

## If something fails

- A photo that fails is listed with its error and the command exits non-zero; the others are in.
  Report it; do not retry with a different method.
- Source folders stay out of git: if the folder is inside the repository, check that it is
  ignored (`.gitignore` has `new-images-*/` and `photos-part-*/`) before committing.
