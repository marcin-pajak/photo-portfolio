import {describe, expect, it} from 'vitest';
import {
  Credit, DEFAULT_QUERY, EMPTY_FACETS, Gallery, Id, Photo, toCard, facetCounts, filterPhotos, paginate, parseQuery, photoRedirects, placeInGallery, resolveGallery,
  runQuery, slugify, sortPhotos, srcset, toQueryString, widthsFor, type PhotoCard, type Query,
} from '../src/index.ts';

const image = {width: 3000, height: 2000, lqip: 'data:,', dominant: '#000000'};
const photo = (id: string, o: Partial<PhotoCard> = {}): PhotoCard => ({
  id, title: {en: id}, types: [], tags: [], color: 'color', favorite: false, createdAt: '2026-01-01T00:00:00Z', image, ...o,
});

const photos = [
  photo('a', {types: ['landscape'], country: 'italy', tags: ['mountains'], year: 2021, favorite: true, createdAt: '2026-01-05T00:00:00Z'}),
  photo('b', {types: ['landscape', 'travel'], country: 'poland', tags: ['mountains', 'winter'], year: 2019, color: 'bw', createdAt: '2026-01-04T00:00:00Z'}),
  photo('c', {types: ['travel'], country: 'italy', tags: ['cities'], year: 2021, createdAt: '2026-01-03T00:00:00Z'}),
  photo('d', {types: ['abstract'], country: 'netherlands', tags: ['minimal'], color: 'bw', favorite: true, createdAt: '2026-01-02T00:00:00Z'}),
  photo('e', {types: ['portrait'], tags: [], createdAt: '2026-01-01T00:00:00Z'}),
];
const ids = (ps: PhotoCard[]) => ps.map((p) => p.id).join('');
const q = (o: Partial<Query>): Query => ({...DEFAULT_QUERY, favorites: false, ...o});

describe('filterPhotos', () => {
  it('returns everything for empty facets', () => expect(ids(filterPhotos(photos, EMPTY_FACETS))).toBe('abcde'));
  it('ORs values inside a facet', () => expect(ids(filterPhotos(photos, q({types: ['landscape', 'abstract']})))).toBe('abd'));
  it('ANDs different facets', () => expect(ids(filterPhotos(photos, q({types: ['landscape'], countries: ['italy']})))).toBe('a'));
  it('filters by colour mode', () => expect(ids(filterPhotos(photos, q({color: 'bw'})))).toBe('bd'));
  it('filters by year and skips photos without one', () => expect(ids(filterPhotos(photos, q({years: [2021]})))).toBe('ac'));
  it('filters favourites', () => expect(ids(filterPhotos(photos, q({favorites: true})))).toBe('ad'));
  it('combines favourites with facets', () => expect(ids(filterPhotos(photos, q({favorites: true, color: 'bw'})))).toBe('d'));
  it('excludes photos without a country from a country filter', () => expect(ids(filterPhotos(photos, q({countries: ['poland']})))).toBe('b'));
});

describe('URL round trip', () => {
  it('bare URL means favourites', () => expect(parseQuery(new URLSearchParams('')).favorites).toBe(true));
  it('show=all means the whole archive', () => expect(parseQuery(new URLSearchParams('show=all')).favorites).toBe(false));
  it('a facet switches favourites off unless asked', () => {
    expect(parseQuery(new URLSearchParams('country=italy')).favorites).toBe(false);
    expect(parseQuery(new URLSearchParams('country=italy&show=favorites')).favorites).toBe(true);
  });
  it('writes the shortest form', () => {
    expect(toQueryString(DEFAULT_QUERY)).toBe('');
    expect(toQueryString(q({}))).toBe('?show=all');
    expect(toQueryString(q({types: ['landscape', 'travel'], color: 'bw', page: 2}))).toBe('?type=landscape,travel&color=bw&page=2');
  });
  it('round-trips every field', () => {
    const query = q({types: ['travel'], countries: ['italy', 'poland'], tags: ['cities'], years: [2021, 2019], color: 'color', sort: 'oldest', page: 3, favorites: true});
    expect(parseQuery(new URLSearchParams(toQueryString(query)))).toEqual(query);
  });
  it('ignores junk input', () => {
    const parsed = parseQuery(new URLSearchParams('type=<script>&year=abc&color=pink&sort=nope&page=-4'));
    expect(parsed).toEqual(DEFAULT_QUERY);
  });
});

describe('sorting and paging', () => {
  // The fixtures have years only: a and c 2021, b 2019, d and e nothing.
  it('sorts newest first by when photos were taken, undated last', () => expect(ids(sortPhotos(photos, 'newest'))).toBe('acbde'));
  it('sorts oldest first, still with undated last', () => expect(ids(sortPhotos(photos, 'oldest'))).toBe('bacde'));
  it('ignores upload order when dates are known', () => {
    const set = [
      photo('old-upload', {takenAt: '2024-06-18T06:42:10', createdAt: '2020-01-01T00:00:00Z'}),
      photo('new-upload', {takenAt: '2019-03-02', createdAt: '2026-12-01T00:00:00Z'}),
      photo('year-only', {year: 2022, createdAt: '2026-12-02T00:00:00Z'}),
    ];
    expect(sortPhotos(set, 'newest').map((p) => p.id)).toEqual(['old-upload', 'year-only', 'new-upload']);
    expect(sortPhotos(set, 'oldest').map((p) => p.id)).toEqual(['new-upload', 'year-only', 'old-upload']);
  });
  it('orders within a day by time, and puts a year-only photo at the start of its year', () => {
    const set = [
      photo('evening', {takenAt: '2024-06-18T19:00:00'}),
      photo('morning', {takenAt: '2024-06-18T06:00:00'}),
      photo('just-2024', {year: 2024}),
    ];
    expect(sortPhotos(set, 'oldest').map((p) => p.id)).toEqual(['just-2024', 'morning', 'evening']);
  });
  it('treats the old year orders as newest and oldest', () => {
    expect(ids(sortPhotos(photos, 'year-desc'))).toBe(ids(sortPhotos(photos, 'newest')));
    expect(ids(sortPhotos(photos, 'year-asc'))).toBe(ids(sortPhotos(photos, 'oldest')));
    expect(parseQuery(new URLSearchParams('sort=year-desc')).sort).toBe('newest');
    expect(parseQuery(new URLSearchParams('sort=year-asc')).sort).toBe('oldest');
  });
  it('accepts real dates only', () => {
    const ok = (v: string) => Photo.shape.takenAt.safeParse(v).success;
    expect(ok('2024-06-18')).toBe(true);
    expect(ok('2024-06-18T06:42:10')).toBe(true);
    expect(ok('2024-13-40')).toBe(false);
    expect(ok('June 2024')).toBe(false);
  });
  it('paginates and clamps the page', () => {
    expect(paginate([1, 2, 3, 4, 5], 2, 2)).toEqual({items: [3, 4], page: 2, pages: 3, total: 5});
    expect(paginate([1, 2, 3], 9, 2).page).toBe(2);
    expect(paginate([], 1, 2)).toEqual({items: [], page: 1, pages: 1, total: 0});
  });
  it('runQuery filters, sorts and pages', () => {
    const r = runQuery(photos, q({types: ['landscape', 'travel'], sort: 'oldest'}), 'en', 2);
    expect(ids(r.items)).toBe('ba');
    expect(r.total).toBe(3);
  });
});

describe('facetCounts', () => {
  it('derives options from the photos themselves', () => {
    const f = facetCounts(photos, EMPTY_FACETS);
    expect(f.countries.map((o) => o.value)).toEqual(['italy', 'netherlands', 'poland']);
    expect(f.years.map((o) => o.value)).toEqual([2021, 2019]);
    expect(f.all).toBe(5);
    expect(f.favorites).toBe(2);
  });
  it('counts a facet ignoring its own selection', () => {
    const f = facetCounts(photos, q({countries: ['italy']}));
    expect(f.countries.find((o) => o.value === 'poland')).toEqual({value: 'poland', count: 1, selected: false});
    expect(f.countries.find((o) => o.value === 'italy')?.selected).toBe(true);
    expect(f.types.find((o) => o.value === 'abstract')?.count).toBe(0);
  });
});

describe('galleries', () => {
  const gallery = (o: object) => Gallery.parse({slug: 'g', title: {en: 'G'}, ...o});
  it('resolves a saved filter', () => expect(ids(resolveGallery(gallery({filter: {countries: ['italy']}}), photos))).toBe('ac'));
  it('adds hand-picked photos and removes excluded ones', () => {
    expect(ids(resolveGallery(gallery({filter: {countries: ['italy']}, include: ['e'], exclude: ['c']}), photos))).toBe('ae');
  });
  it('is hand-picked only when no filter is set', () => expect(ids(resolveGallery(gallery({include: ['d', 'b']}), photos))).toBe('bd'));
  it('puts pinned photos first, in order', () => {
    expect(ids(resolveGallery(gallery({filter: {types: ['landscape', 'travel']}, pinned: ['c', 'b']}), photos))).toBe('cba');
  });
  it('placing a photo by hand pins only as much of the order as the move needs', () => {
    const order = ['a', 'b', 'c', 'd', 'e'];
    expect(placeInGallery(order, [], 'd', 0)).toEqual(['d']); // to the front: one pin, the rest stay sorted
    expect(placeInGallery(order, [], 'a', 2)).toEqual(['b', 'c', 'a']); // later: everything up to it
    expect(placeInGallery(order, ['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']); // within the pinned part
    expect(placeInGallery(order, ['a', 'b'], 'e', 0)).toEqual(['e', 'a', 'b']); // earlier pins are kept
    expect(placeInGallery(order, ['a'], 'c', 2)).toEqual(['a']); // dropped where it was: nothing changes
    expect(placeInGallery(order, ['a'], 'x', 1)).toEqual(['a']); // not in the gallery
    expect(placeInGallery(order, [], 'a', 99)).toEqual(['b', 'c', 'd', 'e', 'a']); // past the end
  });
  it('a hand-placed order is what the gallery then resolves to', () => {
    const g = gallery({filter: {types: ['landscape', 'travel']}});
    const order = resolveGallery(g, photos).map((p) => p.id);
    const moved = order.at(-1)!;
    const pinned = placeInGallery(order, [], moved, 0);
    expect(resolveGallery(gallery({filter: {types: ['landscape', 'travel']}, pinned}), photos).map((p) => p.id)).toEqual([moved, ...order.slice(0, -1)]);
  });
});

describe('what the public site receives', () => {
  const base = {
    id: 'x', file: 'x.jpg', title: {en: 'X'}, createdAt: '2026-01-01T00:00:00Z',
    image: {width: 10, height: 10, lqip: 'data:,', dominant: '#000000'},
    exif: {camera: 'Test Camera', lens: 'Test Lens', focalLength: '32 mm', aperture: 'f/13', shutter: '60 s', iso: 200},
  };
  it('shows the camera and the settings by default, and is not a print by default', () => {
    const photo = Photo.parse(base);
    expect(photo).toMatchObject({showCamera: true, showSettings: true, print: false});
    expect(toCard(photo).exif).toEqual(base.exif);
    expect(toCard(photo).print).toBeUndefined();
  });
  it('can show the camera and lens without the settings', () => {
    const card = toCard(Photo.parse({...base, showSettings: false}));
    expect(card.exif).toEqual({camera: 'Test Camera', lens: 'Test Lens'});
    expect(JSON.stringify(card)).not.toContain('f/13');
  });
  it('can show the settings without the camera and lens', () => {
    const card = toCard(Photo.parse({...base, showCamera: false}));
    expect(card.exif).toEqual({focalLength: '32 mm', aperture: 'f/13', shutter: '60 s', iso: 200});
    expect(JSON.stringify(card)).not.toContain('Test Camera');
    expect(JSON.stringify(card)).not.toContain('Test Lens');
  });
  it('leaves camera details out entirely when both are switched off', () => {
    const card = toCard(Photo.parse({...base, showCamera: false, showSettings: false}));
    expect(card.exif).toBeUndefined();
  });
  it('marks photos offered as prints', () => {
    expect(toCard(Photo.parse({...base, print: true})).print).toBe(true);
  });
});

describe('helpers', () => {
  it('slugifies Polish and other diacritics', () => {
    expect(slugify('Łódź & Kraków')).toBe('lodz-krakow');
    expect(slugify('  Jökulsárlón  ')).toBe('jokulsarlon');
    expect(slugify('Þingvellir Ærø')).toBe('thingvellir-aero');
  });
  it('never ends a truncated slug on a dash', () => {
    const slug = slugify(`${'a'.repeat(79)} b`);
    expect(slug).toBe('a'.repeat(79));
    expect(Id.safeParse(slug).success).toBe(true);
  });
  it('accepts web links only where a link is stored', () => {
    expect(Credit.safeParse({source: 'https://commons.wikimedia.org/x'}).success).toBe(true);
    expect(Credit.safeParse({source: ''}).success).toBe(true);
    expect(Credit.safeParse({source: 'javascript:alert(1)'}).success).toBe(false);
    expect(Credit.safeParse({licenseUrl: 'data:text/html,x'}).success).toBe(false);
  });
  it('never offers widths above the original', () => {
    expect(widthsFor({width: 1500})).toEqual([400, 800, 1280]);
    expect(widthsFor({width: 300})).toEqual([300]);
  });
  it('caps srcset for data saver', () => {
    expect(srcset('x', {width: 3000}, 'webp', {maxWidth: 800})).toBe('/media/x/400.webp 400w, /media/x/800.webp 800w');
  });
});

describe('old photo addresses', () => {
  it('lead to the current address in every language, for published photos only', () => {
    const redirects = photoRedirects(
      [
        {id: 'larches-by-the-lake', aliases: ['dolomites-1', 'autumn-lake'], published: true},
        {id: 'hidden-one', aliases: ['was-live-once'], published: false},
        {id: 'plain', published: true},
        // "dolomites-9" was once this photo's address, but another photo has it now.
        {id: 'ridge', aliases: ['dolomites-9'], published: true},
        {id: 'dolomites-9', published: true},
      ],
      ['en', 'pl'],
    );
    expect(redirects).toEqual({
      '/en/photos/dolomites-1/': '/en/photos/larches-by-the-lake/',
      '/pl/photos/dolomites-1/': '/pl/photos/larches-by-the-lake/',
      '/en/photos/autumn-lake/': '/en/photos/larches-by-the-lake/',
      '/pl/photos/autumn-lake/': '/pl/photos/larches-by-the-lake/',
    });
  });
});
