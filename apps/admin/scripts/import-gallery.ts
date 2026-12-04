/**
 * pnpm gallery:import <folder> [--title "Lofoten"] [--type landscape]... [--country norway] [--tag sea]... [--append] [--dry-run]
 *
 * Brings a folder of photos in as a hidden gallery: the same thing as dropping
 * the folder on the back panel's Upload screen (see server/import.ts). Review
 * and publish it in the panel afterwards.
 */
import {isAbsolute, resolve} from 'node:path';
import {parseArgs} from 'node:util';

const USAGE = 'Usage: pnpm gallery:import <folder> [--title "…"] [--type <type>]… [--country <country>] [--tag <tag>]… [--append] [--dry-run]';

const {values, positionals} = parseArgs({
  allowPositionals: true,
  options: {
    title: {type: 'string'},
    type: {type: 'string', multiple: true},
    country: {type: 'string'},
    tag: {type: 'string', multiple: true},
    append: {type: 'boolean', default: false},
    'dry-run': {type: 'boolean', default: false},
    help: {type: 'boolean', short: 'h', default: false},
  },
});
// pnpm passes a literal "--" through; it is not a folder.
const [folder, ...extra] = positionals.filter((p) => p !== '--');
if (values.help || !folder || extra.length > 0) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 2);
}
// pnpm runs this from apps/admin; the folder is relative to where the command was typed.
const from = process.env.INIT_CWD ?? process.cwd();
const path = isAbsolute(folder) ? folder : resolve(from, folder);

// Imported only now: the content paths are read from the environment once.
const {createApp} = await import('../server/app.ts');
const {importGallery} = await import('../server/import.ts');

try {
  const result = await importGallery(createApp(), {
    folder: path,
    title: values.title,
    types: values.type,
    country: values.country,
    tags: values.tag,
    append: values.append,
    dryRun: values['dry-run'],
  });
  const g = result.gallery;
  console.log(`${result.dryRun ? 'Would import' : 'Imported'} ${result.photos.length} photos into ${g.created ? 'a new hidden gallery' : 'the gallery'} "${g.title}" (${g.slug})`);
  for (const [i, p] of result.photos.entries()) {
    const to = result.dryRun ? `${g.slug}-…` : (p.id ?? `FAILED: ${p.error}`);
    console.log(`  ${String(i + 1).padStart(3)}  ${p.source}  →  ${to}`);
  }
  const failed = result.photos.filter((p) => p.error).length;
  if (failed > 0) {
    console.error(`${failed} of ${result.photos.length} photos failed.`);
    process.exit(1);
  }
  if (!result.dryRun) console.log(`Everything is hidden. Review and publish: pnpm admin, then http://127.0.0.1:4311/#/galleries/${g.slug}`);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
