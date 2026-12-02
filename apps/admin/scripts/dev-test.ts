/**
 * `pnpm --filter @portfolio/admin dev:test`
 *
 * Starts the back panel against a throwaway content directory seeded with a
 * few generated photos, on its own port. Used by the browser tests so they
 * never touch the real /content. The directory is removed on exit.
 */
import {rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createTempContent, fixtureImage} from '../test/fixtures.ts';

const temp = createTempContent();
Object.assign(process.env, temp.env);
process.env.ADMIN_PORT ??= '4319';

// Imported only now: the repository reads its paths from the environment once.
const {analyse, renderPhoto, savePhoto, saveGallery, saveSite, saveTaxonomy, getTaxonomy} = await import('@portfolio/content/node');

const SEED = [
  {id: 'seceda-ridge', title: {en: 'Seceda ridge', pl: 'Grań Seceda'}, types: ['landscape'], country: 'italy', region: 'Dolomites', tags: ['mountains', 'sunrise'], year: 2023, favorite: true, from: '#2b3f5c', to: '#f0a868'},
  {id: 'venice-canal', title: {en: 'Venice canal'}, types: ['travel'], country: 'italy', region: 'Venice', tags: ['cities'], year: 2022, from: '#1f4e5f', to: '#d9c9a3', portrait: true},
  {id: 'morskie-oko', title: {en: 'Morskie Oko', pl: 'Morskie Oko'}, types: ['landscape'], country: 'poland', region: 'Tatra Mountains', tags: ['mountains', 'lake'], year: 2021, favorite: true, from: '#16302b', to: '#9fc5b5'},
  {id: 'baltic-dunes', title: {en: 'Baltic dunes'}, types: ['landscape', 'abstract'], country: 'poland', tags: ['coast', 'minimal'], year: 2021, bw: true, from: '#444444', to: '#dddddd'},
  {id: 'skogafoss', title: {en: 'Skógafoss'}, types: ['landscape', 'travel'], country: 'iceland', tags: ['waterfall'], year: 2019, from: '#20323a', to: '#b8c8cc', portrait: true},
  {id: 'draft-frame', title: {en: 'Draft frame'}, types: [], tags: [], published: false, from: '#3a2a44', to: '#c7a6d8'},
] as const;

let n = 0;
for (const s of SEED) {
  const portrait = 'portrait' in s && s.portrait;
  const bytes = await fixtureImage({width: portrait ? 1000 : 1500, height: portrait ? 1500 : 1000, from: s.from, to: s.to, bw: 'bw' in s && s.bw});
  const file = `${s.id}.jpg`;
  writeFileSync(join(temp.content, 'originals', file), bytes);
  const photo = savePhoto({
    id: s.id,
    file,
    title: s.title,
    types: s.types,
    country: 'country' in s ? s.country : undefined,
    region: 'region' in s ? s.region : undefined,
    tags: s.tags,
    year: 'year' in s ? s.year : undefined,
    color: 'bw' in s && s.bw ? 'bw' : 'color',
    favorite: 'favorite' in s && s.favorite,
    published: !('published' in s),
    createdAt: new Date(Date.UTC(2026, 0, 20 - n++)).toISOString(),
    image: await analyse(join(temp.content, 'originals', file)),
  });
  await renderPhoto(photo);
}
const tax = getTaxonomy();
tax.countries.italy = {en: 'Italy', pl: 'Włochy'};
saveTaxonomy(tax);
saveGallery({slug: 'dolomites', title: {en: 'Dolomites', pl: 'Dolomity'}, filter: {countries: ['italy'], tags: ['mountains']}, order: 1});
saveSite({name: 'Test Portfolio', home: {photo: 'seceda-ridge', quote: {en: 'Light makes photography.'}}, about: {}});

console.log(`[dev:test] throwaway content at ${temp.content}`);
const cleanup = () => rmSync(temp.root, {recursive: true, force: true});
process.on('exit', cleanup);

await import('../server/index.ts');
