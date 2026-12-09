/**
 * Back-panel API. Local only: it reads and writes the content files through
 * @portfolio/content/node and runs the image pipeline on upload.
 *
 * Nothing here is deployed. The guard below still refuses requests that do
 * not come from this machine's own browser tab, so a random website cannot
 * call the API while the panel is running.
 */
import {existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {basename, extname, join, resolve, sep} from 'node:path';
import {Hono, type Context} from 'hono';
import sharp from 'sharp';
import {ZodError} from 'zod';
import {Gallery, Photo, Site, Taxonomy, humanize, resolveGallery, slugify, type TaxonomyKind} from '@portfolio/content';
import {
  analyse, deleteGallery, deletePhoto, freePhotoId, getGallery, getPhoto, getSite, getTaxonomy, listGalleries, listPhotos,
  paths, readExif, renamePhoto, renderPhoto, saveGallery, savePhoto, saveSite, saveTaxonomy, toMaster,
} from '@portfolio/content/node';

export const MAX_UPLOAD_BYTES = 80 * 1024 * 1024;
const FORMATS: Record<string, string> = {jpeg: 'jpg', png: 'png', webp: 'webp', tiff: 'tif', avif: 'avif', heif: 'avif'};
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

class HttpError extends Error {
  constructor(public status: 400 | 403 | 404 | 409 | 413 | 415 | 422, message: string, public field?: string) {
    super(message);
  }
}

const hostname = (hostHeader: string) => hostHeader.replace(/:\d+$/, '').toLowerCase();

function issuesOf(err: ZodError) {
  return err.issues.map((i) => ({path: i.path.join('.'), message: i.message}));
}

/** A file name that is safe to join onto a directory. */
function safeName(name: string): string {
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name) || name.includes('..')) throw new HttpError(400, 'Invalid file name');
  return name;
}

/** Addresses the panel's own routes use, which a gallery therefore cannot take. */
const RESERVED_SLUGS = new Set(['new']);
function assertSlugAllowed(slug: string): void {
  if (RESERVED_SLUGS.has(slug)) throw new HttpError(409, `"${slug}" is reserved. Choose a different link address.`, 'slug');
}

function uniqueId(wanted: string): string {
  const base = slugify(wanted) || 'photo';
  let id = base;
  for (let n = 2; existsSync(join(paths.photos, `${id}.json`)); n++) id = `${base.slice(0, 74)}-${n}`;
  return id;
}

function uniqueOriginal(stem: string, ext: string): string {
  const base = slugify(stem) || 'photo';
  let name = `${base}.${ext}`;
  for (let n = 2; existsSync(join(paths.originals, name)); n++) name = `${base}-${n}.${ext}`;
  return name;
}

/** The next free number for a gallery's uploads: iceland-1, iceland-2, … */
function nextInGallery(slug: string): number {
  const taken = listPhotos({includeUnpublished: true})
    .map((p) => (p.id.startsWith(`${slug}-`) && /^\d+$/.test(p.id.slice(slug.length + 1)) ? Number(p.id.slice(slug.length + 1)) : 0))
    .reduce((max, n) => Math.max(max, n), 0);
  let n = taken + 1;
  while (existsSync(join(paths.photos, `${slug}-${n}.json`))) n++;
  return n;
}

/** Details given once for a whole upload, applied to each photo in it. */
const UploadDefaults = Photo.pick({types: true, country: true, region: true, tags: true}).partial();

/** Reads the uploaded file, proves it is a real image and stores the original. */
type Camera = Awaited<ReturnType<typeof readExif>>;

async function storeUpload(
  c: Context,
  stem?: string | ((body: Record<string, unknown>) => string | undefined),
  credit?: Photo['credit'],
): Promise<{file: string; name: string; body: Record<string, unknown>; camera: Camera}> {
  const length = Number(c.req.header('content-length') ?? 0);
  if (length > MAX_UPLOAD_BYTES) throw new HttpError(413, 'File is too large (80 MB max)');
  if (!(c.req.header('content-type') ?? '').startsWith('multipart/form-data')) throw new HttpError(415, 'Expected a file upload');
  const body = await c.req.parseBody();
  const upload = body.file;
  if (!(upload instanceof File)) throw new HttpError(400, 'No file received', 'file');
  if (upload.size > MAX_UPLOAD_BYTES) throw new HttpError(413, 'File is too large (80 MB max)');
  const bytes = Buffer.from(await upload.arrayBuffer());
  let format: string | undefined;
  try {
    const meta = await sharp(bytes).metadata();
    format = meta.format;
    // Decode a small version fully: a truncated or fake file fails here.
    await sharp(bytes).resize(16, 16, {fit: 'inside'}).raw().toBuffer();
  } catch {
    throw new HttpError(422, `"${upload.name}" is not a readable image`, 'file');
  }
  const ext = format ? FORMATS[format] : undefined;
  if (!ext) throw new HttpError(422, `Unsupported image format${format ? ` (${format})` : ''}. Use JPEG, PNG, WebP, TIFF or AVIF.`, 'file');
  const name = basename(upload.name, extname(upload.name));
  mkdirSync(paths.originals, {recursive: true});
  const wanted = typeof stem === 'function' ? stem(body) : stem;
  const file = uniqueOriginal(wanted ?? name, ext);
  // What the camera recorded is read from the upload: the stored master does not keep it.
  const camera = await readExif(bytes);
  // Kept as a web master: no larger than the site serves, and without the camera's own data (see toMaster).
  writeFileSync(join(paths.originals, file), await toMaster(bytes, {year: camera.year, credit}));
  return {file, name, body, camera};
}

function usage() {
  const photos = listPhotos({includeUnpublished: true});
  const count = (values: (string | undefined)[]) => {
    const m = new Map<string, number>();
    for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    return m;
  };
  const tax = getTaxonomy();
  const kind = (k: TaxonomyKind, used: Map<string, number>) =>
    [...new Set([...Object.keys(tax[k]), ...used.keys()])]
      .sort()
      .map((id) => ({id, count: used.get(id) ?? 0, label: tax[k][id] ?? {en: humanize(id)}}));
  const years = count(photos.map((p) => (p.year ? String(p.year) : undefined)));
  return {
    types: kind('types', count(photos.flatMap((p) => p.types))),
    countries: kind('countries', count(photos.map((p) => p.country))),
    tags: kind('tags', count(photos.flatMap((p) => p.tags))),
    years: [...years].map(([y, n]) => ({year: Number(y), count: n})).sort((a, b) => b.year - a.year),
    regions: [...count(photos.map((p) => p.region))].map(([region, n]) => ({region, count: n})).sort((a, b) => a.region.localeCompare(b.region)),
  };
}

export function createApp(): Hono {
  const app = new Hono();

  // ── Local-only guard ────────────────────────────────────────────────────
  app.use('*', async (c, next) => {
    const host = c.req.header('host');
    if (!host || !LOCAL_HOSTS.has(hostname(host))) return c.json({error: 'forbidden', message: 'The back panel only answers on localhost.'}, 403);
    const origin = c.req.header('origin');
    if (origin) {
      let ok = false;
      try {
        ok = LOCAL_HOSTS.has(new URL(origin).hostname.toLowerCase()) || new URL(origin).hostname === '::1';
      } catch {
        ok = false;
      }
      if (!ok) return c.json({error: 'forbidden', message: 'Cross-site requests are not allowed.'}, 403);
    }
    if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('sec-fetch-site') === 'cross-site') {
      return c.json({error: 'forbidden', message: 'Cross-site requests are not allowed.'}, 403);
    }
    await next();
  });

  app.onError((err, c) => {
    if (err instanceof ZodError) return c.json({error: 'validation', message: 'Some fields need attention.', issues: issuesOf(err)}, 422);
    if (err instanceof HttpError) {
      return c.json({error: 'request', message: err.message, issues: err.field ? [{path: err.field, message: err.message}] : []}, err.status);
    }
    if (err instanceof SyntaxError) return c.json({error: 'request', message: 'Malformed JSON body.', issues: []}, 400);
    console.error('[admin]', err);
    return c.json({error: 'server', message: (err as Error).message, issues: []}, 500);
  });

  app.get('/api/health', (c) => c.json({ok: true, content: paths.photos}));

  // ── Photos ──────────────────────────────────────────────────────────────
  app.get('/api/photos', (c) => {
    const photos = listPhotos({includeUnpublished: true}).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    return c.json(photos);
  });

  app.get('/api/photos/:id', (c) => {
    const photo = getPhoto(safeName(c.req.param('id')));
    if (!photo) throw new HttpError(404, 'Photo not found');
    return c.json(photo);
  });

  app.post('/api/photos', async (c) => {
    // Uploaded into a gallery, a photo is named after it and numbered
    // (iceland-1, iceland-2, …): camera file names are not worth keeping.
    let gallery: Gallery | undefined;
    let number = 0;
    const {file, name, body, camera} = await storeUpload(c, (form) => {
      if (typeof form.gallery !== 'string' || !form.gallery) return undefined;
      gallery = getGallery(safeName(form.gallery));
      if (!gallery) throw new HttpError(404, 'Gallery not found', 'gallery');
      number = nextInGallery(gallery.slug);
      return `${gallery.slug}-${number}`;
    });
    const original = join(paths.originals, file);
    let created: string | undefined;
    try {
      let defaults: ReturnType<typeof UploadDefaults.parse> = {};
      if (typeof body.defaults === 'string' && body.defaults) defaults = UploadDefaults.parse(JSON.parse(body.defaults));
      const image = await analyse(original);
      const {exif, year, takenAt} = camera;
      const inGallery = gallery as Gallery | undefined;
      const title = inGallery ? `${inGallery.title.en} ${number}` : humanize(slugify(name) || 'untitled');
      const titlePl = inGallery?.title.pl ? `${inGallery.title.pl} ${number}` : undefined;
      const id = inGallery ? uniqueId(`${inGallery.slug}-${number}`) : uniqueId(name);
      created = id;
      // Render before saving: an entry must never exist without its files.
      await renderPhoto({id, file, image, ...(year ? {year} : {})});
      const photo = savePhoto({
        id,
        file,
        title: {en: title, ...(titlePl ? {pl: titlePl} : {})},
        ...defaults,
        // New uploads stay hidden until their details are filled in.
        published: false,
        // By default a photo names its camera and lens but not its exposure settings.
        showSettings: false,
        createdAt: new Date().toISOString(),
        image,
        ...(exif ? {exif} : {}),
        ...(year ? {year} : {}),
        ...(takenAt ? {takenAt} : {}),
      });
      // Read the gallery again: an earlier upload of the same drop has changed it.
      const current = inGallery ? getGallery(inGallery.slug) : undefined;
      if (current && !current.include.includes(id)) saveGallery({...current, include: [...current.include, id]});
      return c.json(photo, 201);
    } catch (err) {
      rmSync(original, {force: true});
      if (created) rmSync(join(paths.media, created), {recursive: true, force: true});
      throw err;
    }
  });

  app.put('/api/photos/:id', async (c) => {
    const id = safeName(c.req.param('id'));
    const current = getPhoto(id);
    if (!current) throw new HttpError(404, 'Photo not found');
    const body = (await c.req.json()) as Record<string, unknown>;
    // An empty date means "not known"; a date decides the year.
    if (body.takenAt === '' || body.takenAt === null) delete body.takenAt;
    if (typeof body.takenAt === 'string' && /^\d{4}-/.test(body.takenAt)) body.year = Number(body.takenAt.slice(0, 4));
    // The file, its measurements, the id and its earlier addresses are owned by the server.
    const photo = savePhoto({...body, id, file: current.file, image: current.image, createdAt: current.createdAt, exif: current.exif, aliases: current.aliases});
    // While a photo is hidden nobody has its address, so the address follows
    // the English title: "dolomites-1" becomes "larches-by-the-lake" when it is
    // titled. Once published the address stays put, unless it is changed on
    // purpose (see /address below), because links to it may be out in the world.
    if (!current.published) {
      const wanted = slugify(photo.title.en);
      const next = wanted && wanted !== id ? freePhotoId(wanted, id) : id;
      if (next !== id) return c.json(renamePhoto(id, next));
    }
    return c.json(photo);
  });

  // Changes a photo's address on purpose: to match its title, or to the address given.
  // For a published photo the old address is kept as a redirect.
  app.post('/api/photos/:id/address', async (c) => {
    const id = safeName(c.req.param('id'));
    const current = getPhoto(id);
    if (!current) throw new HttpError(404, 'Photo not found');
    const body = (await c.req.json().catch(() => ({}))) as {address?: unknown};
    const wanted = slugify(typeof body.address === 'string' && body.address.trim() ? body.address : current.title.en);
    if (!wanted) throw new HttpError(422, 'An address needs at least one letter or digit.', 'address');
    if (wanted === id) return c.json(current);
    if (freePhotoId(wanted, id) !== wanted) throw new HttpError(409, `The address "${wanted}" is in use by another photo.`, 'address');
    return c.json(renamePhoto(id, wanted, {keepOld: current.published}));
  });

  app.post('/api/photos/:id/favorite', async (c) => {
    const id = safeName(c.req.param('id'));
    const current = getPhoto(id);
    if (!current) throw new HttpError(404, 'Photo not found');
    const body = (await c.req.json().catch(() => ({}))) as {favorite?: unknown};
    const favorite = typeof body.favorite === 'boolean' ? body.favorite : !current.favorite;
    return c.json(savePhoto({...current, favorite}));
  });

  app.post('/api/photos/:id/image', async (c) => {
    const id = safeName(c.req.param('id'));
    const current = getPhoto(id);
    if (!current) throw new HttpError(404, 'Photo not found');
    const {file, camera} = await storeUpload(c, id, current.credit);
    const original = join(paths.originals, file);
    try {
      const image = await analyse(original);
      const {exif} = camera;
      const {exif: _old, ...rest} = current;
      // Render the new image first; the entry switches over only on success.
      await renderPhoto({...current, file, image}, {force: true});
      const photo = savePhoto({...rest, file, image, ...(exif ? {exif} : {})});
      if (current.file !== file) rmSync(join(paths.originals, current.file), {force: true});
      return c.json(photo);
    } catch (err) {
      rmSync(original, {force: true});
      // The entry still points at the old image: put its renditions back.
      await renderPhoto(current, {force: true}).catch(() => {});
      throw err;
    }
  });

  app.delete('/api/photos/:id', (c) => {
    const id = safeName(c.req.param('id'));
    if (!getPhoto(id)) throw new HttpError(404, 'Photo not found');
    deletePhoto(id);
    return c.json({ok: true});
  });

  // ── Galleries ───────────────────────────────────────────────────────────
  app.get('/api/galleries', (c) => c.json(listGalleries({includeUnpublished: true})));

  app.get('/api/galleries/:slug', (c) => {
    const gallery = getGallery(safeName(c.req.param('slug')));
    if (!gallery) throw new HttpError(404, 'Gallery not found');
    return c.json(gallery);
  });

  app.post('/api/galleries', async (c) => {
    const gallery = Gallery.parse(await c.req.json());
    assertSlugAllowed(gallery.slug);
    if (getGallery(gallery.slug)) throw new HttpError(409, `A gallery with the address "${gallery.slug}" already exists.`, 'slug');
    return c.json(saveGallery(gallery), 201);
  });

  app.put('/api/galleries/:slug', async (c) => {
    const slug = safeName(c.req.param('slug'));
    if (!getGallery(slug)) throw new HttpError(404, 'Gallery not found');
    const gallery = Gallery.parse(await c.req.json());
    if (gallery.slug !== slug) {
      assertSlugAllowed(gallery.slug);
      if (getGallery(gallery.slug)) throw new HttpError(409, `A gallery with the address "${gallery.slug}" already exists.`, 'slug');
      saveGallery(gallery);
      deleteGallery(slug);
      return c.json(gallery);
    }
    return c.json(saveGallery(gallery));
  });

  // Confirms a gallery in one step: every hidden photo in it goes live, and so does the gallery.
  // With {photosOnly: true} the gallery itself stays as it is: the photos join the
  // archive while the gallery waits, for example until it has enough photos.
  app.post('/api/galleries/:slug/publish', async (c) => {
    const gallery = getGallery(safeName(c.req.param('slug')));
    if (!gallery) throw new HttpError(404, 'Gallery not found');
    const body = (await c.req.json().catch(() => ({}))) as {photosOnly?: unknown};
    const photosOnly = body.photosOnly === true;
    const hidden = resolveGallery(gallery, listPhotos({includeUnpublished: true})).filter((p) => !p.published);
    for (const photo of hidden) savePhoto({...photo, published: true});
    const saved = gallery.published || photosOnly ? gallery : saveGallery({...gallery, published: true});
    return c.json({gallery: saved, published: hidden.map((p) => p.id)});
  });

  app.delete('/api/galleries/:slug', (c) => {
    const slug = safeName(c.req.param('slug'));
    if (!getGallery(slug)) throw new HttpError(404, 'Gallery not found');
    deleteGallery(slug);
    return c.json({ok: true});
  });

  // ── Categories, site ────────────────────────────────────────────────────
  app.get('/api/taxonomy', (c) => c.json(getTaxonomy()));
  app.put('/api/taxonomy', async (c) => c.json(saveTaxonomy(Taxonomy.parse(await c.req.json()))));
  app.get('/api/facets', (c) => c.json(usage()));
  app.get('/api/site', (c) => c.json(getSite()));
  app.put('/api/site', async (c) => c.json(saveSite(Site.parse(await c.req.json()))));

  // ── Generated renditions (for thumbnails and previews) ──────────────────
  app.get('/media/:id/:file', (c) => {
    const root = resolve(paths.media);
    const file = resolve(root, safeName(c.req.param('id')), safeName(c.req.param('file')));
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) throw new HttpError(404, 'Not found');
    const type = {'.avif': 'image/avif', '.webp': 'image/webp', '.jpg': 'image/jpeg'}[extname(file)];
    if (!type) throw new HttpError(404, 'Not found');
    return c.body(new Uint8Array(readFileSync(file)), 200, {'content-type': type, 'cache-control': 'no-cache'});
  });

  app.all('/api/*', () => {
    throw new HttpError(404, 'Unknown endpoint');
  });

  return app;
}

// Re-exported so tests can assert against the same schema the API enforces.
export {Photo};
