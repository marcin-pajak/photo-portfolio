/**
 * One-off development seed: turns seed/manifest.json + seed/originals into
 * real content files (photos, taxonomy, galleries, site settings).
 *
 *   pnpm --filter @portfolio/content seed
 *
 * Safe to re-run: existing photo entries keep their favourite/published flags.
 */
import {copyFileSync, existsSync, mkdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {
  ROOT, analyse, getPhoto, getTaxonomy, paths, readExif, saveGallery, savePhoto, saveSite, saveTaxonomy,
} from '../src/node/index.ts';
import {slugify, type Photo, type Taxonomy} from '../src/index.ts';

interface SeedEntry {
  file: string;
  title: {en: string; pl?: string};
  description?: {en: string; pl?: string};
  types: string[];
  country?: string;
  year?: number | null;
  color: 'color' | 'bw';
  tags: string[];
  region?: string | null;
  source?: string;
  author?: string;
  license?: string;
  licenseUrl?: string;
}

const PL: Record<keyof Taxonomy, Record<string, string>> = {
  types: {landscape: 'Krajobraz', travel: 'Podróże', abstract: 'Abstrakcja', portrait: 'Portret'},
  countries: {
    iceland: 'Islandia', italy: 'Włochy', poland: 'Polska', netherlands: 'Holandia', norway: 'Norwegia', japan: 'Japonia',
    portugal: 'Portugalia', 'united-kingdom': 'Wielka Brytania', morocco: 'Maroko', france: 'Francja', spain: 'Hiszpania',
    germany: 'Niemcy', switzerland: 'Szwajcaria', austria: 'Austria', 'united-states': 'Stany Zjednoczone', canada: 'Kanada',
    'new-zealand': 'Nowa Zelandia', greece: 'Grecja', namibia: 'Namibia', chile: 'Chile', india: 'Indie', china: 'Chiny',
    denmark: 'Dania', sweden: 'Szwecja', finland: 'Finlandia', ireland: 'Irlandia', croatia: 'Chorwacja', slovakia: 'Słowacja',
    'czech-republic': 'Czechy', czechia: 'Czechy', turkey: 'Turcja', egypt: 'Egipt', peru: 'Peru', argentina: 'Argentyna',
    australia: 'Australia', nepal: 'Nepal', vietnam: 'Wietnam', indonesia: 'Indonezja', greenland: 'Grenlandia',
    'faroe-islands': 'Wyspy Owcze', slovenia: 'Słowenia', belgium: 'Belgia', scotland: 'Szkocja', mongolia: 'Mongolia',
    algeria: 'Algieria', bolivia: 'Boliwia', kenya: 'Kenia', tanzania: 'Tanzania', 'south-africa': 'RPA', jordan: 'Jordania', iran: 'Iran',
    russia: 'Rosja', ukraine: 'Ukraina', hungary: 'Węgry', romania: 'Rumunia', mexico: 'Meksyk', brazil: 'Brazylia', cuba: 'Kuba',
  },
  tags: {
    seascape: 'Morze', mountains: 'Góry', cities: 'Miasta', forest: 'Las', architecture: 'Architektura', night: 'Noc',
    waterfall: 'Wodospad', desert: 'Pustynia', street: 'Ulica', lake: 'Jezioro', winter: 'Zima', aerial: 'Z lotu ptaka',
    minimal: 'Minimalizm', people: 'Ludzie', coast: 'Wybrzeże', fog: 'Mgła', sunrise: 'Wschód słońca', sunset: 'Zachód słońca',
    glacier: 'Lodowiec', countryside: 'Wieś',
  },
};

const manifestPath = join(ROOT, 'seed/manifest.json');
const entries = JSON.parse(readFileSync(manifestPath, 'utf8')) as SeedEntry[];
mkdirSync(paths.originals, {recursive: true});

const photos: Photo[] = [];
const start = Date.UTC(2026, 9, 1);
for (const [i, e] of entries.entries()) {
  const src = join(ROOT, 'seed/originals', e.file);
  if (!existsSync(src)) {
    console.warn(`  skip ${e.file}: file missing`);
    continue;
  }
  const id = slugify(e.file.replace(/\.[a-z0-9]+$/i, ''));
  const dest = join(paths.originals, `${id}.jpg`);
  if (!existsSync(dest)) copyFileSync(src, dest);
  const existing = getPhoto(id);
  const {exif} = await readExif(dest);
  const photo = savePhoto({
    id,
    file: `${id}.jpg`,
    title: e.title,
    description: e.description ?? {en: ''},
    types: e.types.map(slugify),
    country: e.country ? slugify(e.country) : undefined,
    region: e.region ?? undefined,
    year: e.year ?? undefined,
    color: e.color,
    tags: e.tags.map(slugify),
    // A spread of favourites for the default Photos view; edit in the back panel.
    favorite: existing?.favorite ?? i % 3 === 0,
    published: existing?.published ?? true,
    // Spread entries over time so "newest" has a meaningful order.
    createdAt: existing?.createdAt ?? new Date(start + i * 36 * 3600 * 1000).toISOString(),
    image: await analyse(dest),
    exif,
    credit: {author: e.author, license: e.license, licenseUrl: e.licenseUrl, source: e.source},
  });
  photos.push(photo);
  console.log(`  ${photo.id} (${photo.image.width}×${photo.image.height})`);
}

// Polish labels for the values the photos introduced.
const tax = getTaxonomy();
for (const kind of ['types', 'countries', 'tags'] as const) {
  for (const [id, label] of Object.entries(tax[kind])) {
    const pl = PL[kind][id];
    if (pl && !label.pl) label.pl = pl;
  }
}
saveTaxonomy(tax);

const has = (pred: (p: Photo) => boolean) => photos.some(pred);
const dolomites = photos.filter((p) => /dolomit/i.test(`${p.region ?? ''} ${p.title.en} ${p.description.en}`)).map((p) => p.id);
let order = 0;
const galleries = [
  has((p) => p.country === 'iceland') && {
    slug: 'iceland', title: {en: 'Iceland', pl: 'Islandia'},
    description: {en: 'Ice, basalt and open sky.', pl: 'Lód, bazalt i otwarte niebo.'},
    filter: {countries: ['iceland']},
  },
  dolomites.length > 0 && {
    slug: 'dolomites', title: {en: 'Dolomites', pl: 'Dolomity'},
    description: {en: 'A hand-picked set from the pale mountains.', pl: 'Ręcznie wybrany zestaw z bladych gór.'},
    include: dolomites,
  },
  has((p) => p.country === 'poland') && {
    slug: 'poland', title: {en: 'Poland', pl: 'Polska'},
    description: {en: 'From the Tatra ridges to the Baltic shore.', pl: 'Od tatrzańskich grani po bałtycki brzeg.'},
    filter: {countries: ['poland']},
  },
  has((p) => p.country === 'netherlands') && {
    slug: 'netherlands', title: {en: 'Netherlands', pl: 'Holandia'},
    description: {en: 'Water, light and straight lines.', pl: 'Woda, światło i proste linie.'},
    filter: {countries: ['netherlands']},
  },
  has((p) => p.color === 'bw') && {
    slug: 'black-and-white', title: {en: 'Black & White', pl: 'Czerń i biel'},
    description: {en: 'Form and light, without colour.', pl: 'Forma i światło, bez koloru.'},
    filter: {color: 'bw'}, sort: 'year-desc',
  },
  has((p) => p.tags.includes('mountains')) && {
    slug: 'mountains', title: {en: 'Mountains', pl: 'Góry'},
    description: {en: 'Every photograph tagged mountains, from any country.', pl: 'Wszystkie zdjęcia z tagiem góry, z każdego kraju.'},
    filter: {tags: ['mountains']},
  },
].filter(Boolean) as Record<string, unknown>[];
for (const g of galleries) saveGallery({...g, order: order++});

const hero = photos.find((p) => p.favorite && p.image.width > p.image.height * 1.3 && p.types.includes('landscape')) ?? photos[0];
// The About image is a landscape, never a person: sample portraits show
// real people who are not the site owner.
const aboutPhoto = photos.find((p) => p.favorite && p.image.height > p.image.width * 1.2 && !p.types.includes('portrait') && !p.tags.includes('people'));
saveSite({
  name: 'Marcin Pająk',
  tagline: {en: 'Landscape and travel photography', pl: 'Fotografia krajobrazowa i podróżnicza'},
  url: 'http://localhost:4321',
  home: {
    photo: hero?.id,
    quote: {en: 'Photography shows the view together with a reflection of who is looking.', pl: 'Fotografia pokazuje to, co widzimy, razem z odbiciem tego, kto patrzy.'},
    quoteAuthor: '',
  },
  about: {
    photo: aboutPhoto?.id,
    heading: {en: 'About', pl: 'O mnie'},
    body: {
      en: 'I am a photographer drawn to quiet landscapes: mountain ridges before sunrise, empty coasts, and the geometry of places shaped by water and wind.\n\nThis portfolio gathers work from Iceland, the Dolomites, Poland, the Netherlands and further afield. Each photograph is available to browse by place, subject and mood.\n\nThis text is a placeholder. Replace it in the back panel under Site.',
      pl: 'Jestem fotografem, którego przyciągają ciche krajobrazy: górskie granie przed wschodem słońca, puste wybrzeża i geometria miejsc ukształtowanych przez wodę i wiatr.\n\nTo portfolio zbiera prace z Islandii, Dolomitów, Polski, Holandii i dalszych stron. Każde zdjęcie można przeglądać według miejsca, tematu i nastroju.\n\nTen tekst jest przykładowy. Zmień go w panelu, w sekcji Strona.',
    },
  },
  // Placeholders (example.com is a reserved domain). Replace in the back panel under Site.
  contact: {email: 'hello@example.com', instagram: '@your.handle'},
});

console.log(`[seed] ${photos.length} photos, ${galleries.length} galleries. Hero: ${hero?.id}`);
