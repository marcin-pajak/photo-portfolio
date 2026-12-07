/**
 * pnpm gallery:prefill <gallery> --list
 * pnpm gallery:prefill <gallery> --apply <suggestions.json> [--overwrite]
 *
 * Suggested titles, descriptions and tags for a gallery's hidden photos, as a
 * starting point for the owner (see server/prefill.ts).
 *
 *   --list    prints, as JSON, each photo with a file to look at, and the tags in use
 *   --apply   writes suggestions from a JSON file shaped like
 *             {"lofoten-1": {"title": {"en": "…", "pl": "…"}, "description": {"en": "…", "pl": "…"}, "tags": ["sea"], "region": "…"}}
 *
 * Published photos are never changed. Photos that already have a title of
 * their own are skipped unless --overwrite is given.
 */
import {readFileSync} from 'node:fs';
import {isAbsolute, resolve} from 'node:path';
import {parseArgs} from 'node:util';

const USAGE = 'Usage: pnpm gallery:prefill <gallery> --list\n       pnpm gallery:prefill <gallery> --apply <suggestions.json> [--overwrite]';
const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {list: {type: 'boolean', default: false}, apply: {type: 'string'}, overwrite: {type: 'boolean', default: false}, help: {type: 'boolean', short: 'h', default: false}},
});
const [slug, ...extra] = positionals.filter((p) => p !== '--');
if (values.help || !slug || extra.length > 0 || values.list === Boolean(values.apply)) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 2);
}

// Imported only now: the content paths are read from the environment once.
const {createApp} = await import('../server/app.ts');
const {applyPrefill, listForPrefill} = await import('../server/prefill.ts');

try {
  const app = createApp();
  if (values.list) {
    console.log(JSON.stringify(await listForPrefill(app, slug), null, 2));
  } else {
    const from = process.env.INIT_CWD ?? process.cwd();
    const file = isAbsolute(values.apply!) ? values.apply! : resolve(from, values.apply!);
    const result = await applyPrefill(app, slug, JSON.parse(readFileSync(file, 'utf8')), {overwrite: values.overwrite});
    console.log(`Suggestions written for ${result.applied.length} ${result.applied.length === 1 ? 'photo' : 'photos'}: ${result.applied.join(', ') || 'none'}`);
    for (const [from, to] of Object.entries(result.renamed)) console.log(`  address ${from} → ${to}`);
    for (const s of result.skipped) console.log(`  skipped ${s.id}: ${s.reason}`);
    console.log(`They are suggestions on hidden photos. Review: http://127.0.0.1:4311/#/galleries/${slug}`);
  }
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
