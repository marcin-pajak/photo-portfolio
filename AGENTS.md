# AGENTS.md

Rules for any coding agent (and a reminder for humans).

## Changes go through pull requests

- **Never commit or push to `main`.** Every change, however small, goes on a branch and through a pull request.
- Start from an up-to-date `main`: `git checkout main && git pull && git checkout -b <topic>`.
- Keep pull requests small: one fix or one feature each. Content edits made in the back panel are changes too.
- Open the PR with a description: what changed, why, trade-offs, how it was tested.
- The `check` job of the CI workflow must pass before merge. **The repository owner merges**, not the agent.
- Address review comments on the same branch and reply on the thread saying what changed.
- After a merge: `git checkout main && git pull`, then branch again for the next change.
- If a commit lands on a branch after its PR was merged, open a new PR for it. Do not cherry-pick onto `main`.

## Guards

`main` is protected on GitHub (the repository is public, so the rules are available on the free plan):

- Changes reach `main` only through a pull request. Direct pushes are refused, for admins too.
- The `check` job of the CI workflow must pass before a pull request can be merged.
- No force pushes to `main`, and it cannot be deleted.
- No approving review is required: there is one maintainer, and nobody can approve their own pull request.

Two local guards remain as a second line, and give the refusal earlier, before anything is sent:

- `.githooks/pre-push` refuses any push that would update `main`. Enable it once per clone with `git config core.hooksPath .githooks`.
- `.claude/hooks/no-commits-on-main.sh` stops Claude Code before it commits, merges or pushes onto `main`.

To change the rules: GitHub → Settings → Branches → `main`. If CI itself is broken and a fix cannot get through, the rule has to be switched off there by the owner, on purpose, and back on afterwards.

## Before pushing

Run the full gate and push only when it passes:

```sh
pnpm check    # types, unit and API tests, production build, browser and accessibility tests
```

## Things that are easy to get wrong here

- `packages/content` is the contract for both apps. Browser code imports `@portfolio/content/client` (no zod); only build-time and server code may import the full entry or `/node`.
- After editing `packages/theme/src/portfolio.ts`, run `pnpm --filter @portfolio/theme build` and commit the generated files.
- Renditions in `apps/web/public/media` are build products (`pnpm images`); never commit them.
- The back panel writes to `content/`. Tests must use a temporary content directory, never the real one.
- To bring a folder of photos in as a gallery, use `pnpm gallery:import <folder>` (Claude Code: the `import-gallery` skill). It is the same code as the back panel's Upload screen; do not write import scripts by hand. Suggested titles, descriptions and tags go in with `pnpm gallery:prefill`, not by editing the JSON files.
- Open findings and known gaps live in `docs/decisions.md`; update it when one is fixed.

<!-- ASTRYX:START -->
Astryx v0.7.17 · 174 components
CLI: run every command as `pnpm exec astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then tokens (var(--color-*|--spacing-*|--radius-*)). No raw hex/px. No StyleX/Tailwind compiler here — don't use xstyle/utility classes directly. Some templates use StyleX and need a compiler plugin; see `astryx docs styling-overview`.
- THEMES: palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app (`editor set <name> spacing tight`), never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page: `editor how "<ask>"` names the `set … --on <part>` line. No app yet: `astryx experimental theme preview app <dir>` makes a starter app that shows the theme. To make or change a theme (colors, fonts, corners, spacing, a look from a picture), prefer the experimental theme editor over hand-written theme files: `astryx experimental theme editor new <name> --like neutral`, then `editor set <name> <thing> <value>` or `editor how "<what you want>"`; wire it with `astryx theme add <name>`; after each change look at it with `astryx experimental theme editor show <name> --png` (takes pictures of real components) and open the PNGs it writes; a theme change is not done until you have looked at the pictures. In code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->
