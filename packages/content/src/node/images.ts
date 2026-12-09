/**
 * Image pipeline: one original in, a ladder of web renditions out.
 *
 *   <media>/<id>/<width>.avif   smallest files, modern browsers
 *   <media>/<id>/<width>.webp   wide support
 *   <media>/<id>/1280.jpg       social cards / legacy fallback
 *
 * and <media>/<id>/.source, a fingerprint of the original they were made from.
 * Each rendition carries the author and the copyright notice, and nothing else
 * from the camera.
 *
 * Plus two things stored in the photo's JSON so pages can paint instantly:
 * a ~20px blurred preview (inlined data URI) and the dominant colour.
 */
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import sharp from 'sharp';
import {FALLBACK_WIDTH, FORMATS, WIDTHS, widthsFor} from '../media.ts';
import {DATA_MINING, USAGE_TERMS, rightsFor, type Rights} from '../rights.ts';
import type {ImageMeta, Photo} from '../schema.ts';
import {getSite, paths, savePhoto} from './repo.ts';

const QUALITY = {avif: 55, webp: 78, jpg: 82} as const;

/**
 * What a photo's renditions were made from: a fingerprint of the original's
 * bytes and of the settings above, kept in a small file beside them. Renditions
 * are current while it matches. File times are not used: a fresh checkout or a
 * restored cache (as in CI) gives every file a new time, which says nothing
 * about whether the picture changed.
 */
const STAMP_FILE = '.source';
const SETTINGS = createHash('sha1').update(JSON.stringify({QUALITY, avifEffort: 3, webpEffort: 4})).digest('hex').slice(0, 8);
const stampOf = (original: string, rights: string) =>
  `${createHash('sha1').update(readFileSync(original)).digest('hex').slice(0, 16)} ${SETTINGS} ${createHash('sha1').update(rights).digest('hex').slice(0, 8)}`;

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The author and the terms, written into every image the site serves, so they
 * stay with a file that is saved or passed on. Everything else from the
 * camera (serial numbers, settings, software) is left out. Two forms, because
 * programs read one or the other:
 *   EXIF  Artist and Copyright
 *   XMP   the IPTC fields: creator, copyright notice, credit line, usage
 *         terms, web statement of rights, licensor, and "data mining
 *         prohibited" for a photograph that is the site owner's own
 */
function rightsMetadata(rights: Rights): {exif: {IFD0: Record<string, string>}; xmp: string} {
  const attrs = [
    `photoshop:Credit="${xml(rights.creator)}"`,
    'xmpRights:Marked="True"',
    rights.statementUrl ? `xmpRights:WebStatement="${xml(rights.statementUrl)}"` : '',
    rights.own ? `plus:DataMining="${DATA_MINING}"` : '',
  ].filter(Boolean);
  const alt = (tag: string, text: string) => `<${tag}><rdf:Alt><rdf:li xml:lang="x-default">${xml(text)}</rdf:li></rdf:Alt></${tag}>`;
  const body = [
    `<dc:creator><rdf:Seq><rdf:li>${xml(rights.creator)}</rdf:li></rdf:Seq></dc:creator>`,
    alt('dc:rights', rights.notice),
    rights.own ? alt('xmpRights:UsageTerms', USAGE_TERMS) : '',
    rights.own && rights.licensingUrl
      ? `<plus:Licensor><rdf:Seq><rdf:li rdf:parseType="Resource"><plus:LicensorName>${xml(rights.creator)}</plus:LicensorName><plus:LicensorURL>${xml(rights.licensingUrl)}</plus:LicensorURL></rdf:li></rdf:Seq></plus:Licensor>`
      : '',
  ].filter(Boolean);
  const xmp =
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>' +
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
    '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"' +
    ' xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/" xmlns:plus="http://ns.useplus.org/ldf/xmp/1.0/" ' +
    `${attrs.join(' ')}>${body.join('')}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  return {exif: {IFD0: {Artist: rights.creator, Copyright: rights.notice}}, xmp};
}

const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');

/** Reads dimensions and builds the instant-paint placeholders. */
export async function analyse(original: string): Promise<ImageMeta> {
  // rotate() applies the EXIF orientation so portrait shots stay portrait.
  const img = sharp(original).rotate();
  const {data, info} = await img.clone().resize(24, 24, {fit: 'inside'}).webp({quality: 40}).toBuffer({resolveWithObject: true});
  const meta = await sharp(await img.clone().resize(64, 64, {fit: 'inside'}).toBuffer()).stats();
  const full = await img.clone().toBuffer({resolveWithObject: true});
  void info;
  const d = meta.dominant;
  return {
    width: full.info.width,
    height: full.info.height,
    lqip: `data:image/webp;base64,${data.toString('base64')}`,
    dominant: `#${hex(d.r)}${hex(d.g)}${hex(d.b)}`,
  };
}

export interface RenditionResult {
  written: number;
  skipped: number;
}

/** Writes any missing or stale renditions for one photo. */
export async function renderPhoto(
  photo: Pick<Photo, 'id' | 'file' | 'image'> & Partial<Pick<Photo, 'year' | 'credit'>>,
  opts: {force?: boolean} = {},
): Promise<RenditionResult> {
  const original = join(paths.originals, photo.file);
  if (!existsSync(original)) throw new Error(`Original missing for "${photo.id}": ${original}`);
  const outDir = join(paths.media, photo.id);
  mkdirSync(outDir, {recursive: true});
  const stampFile = join(outDir, STAMP_FILE);
  const meta = rightsMetadata(rightsFor(photo, getSite()));
  // The author or the year changing is a reason to write the files again, like the picture changing.
  const stamp = stampOf(original, meta.xmp);
  const current = !opts.force && existsSync(stampFile) && readFileSync(stampFile, 'utf8') === stamp;
  const fresh = (file: string) => current && existsSync(file);

  const widths = widthsFor(photo.image);
  const jobs: {file: string; width: number; format: 'avif' | 'webp' | 'jpg'}[] = [];
  for (const width of widths) for (const format of FORMATS) jobs.push({file: join(outDir, `${width}.${format}`), width, format});
  const jpgWidth = Math.min(FALLBACK_WIDTH, widths.at(-1)!);
  jobs.push({file: join(outDir, `${jpgWidth}.jpg`), width: jpgWidth, format: 'jpg'});

  // Remove renditions that are no longer part of the ladder.
  const wanted = new Set([...jobs.map((j) => j.file), stampFile]);
  for (const f of readdirSync(outDir)) if (!wanted.has(join(outDir, f))) rmSync(join(outDir, f));

  let written = 0;
  let skipped = 0;
  const base = sharp(original).rotate();
  for (const job of jobs) {
    if (fresh(job.file)) {
      skipped++;
      continue;
    }
    const resized = base.clone().resize({width: job.width, withoutEnlargement: true}).withExif(meta.exif).withXmp(meta.xmp);
    if (job.format === 'avif') await resized.avif({quality: QUALITY.avif, effort: 3}).toFile(job.file);
    else if (job.format === 'webp') await resized.webp({quality: QUALITY.webp, effort: 4}).toFile(job.file);
    else await resized.jpeg({quality: QUALITY.jpg, mozjpeg: true, progressive: true}).toFile(job.file);
    written++;
  }
  // Only once every size exists: an interrupted run starts this photo over.
  if (!current) writeFileSync(stampFile, stamp);
  return {written, skipped};
}

/**
 * Longest edge of a stored original: the largest size the site serves. A
 * bigger file in the repository would be a photograph nobody sees on the
 * site, but anyone can download from it.
 */
export const MASTER_EDGE: number = WIDTHS.at(-1)!;

type MasterOf = Partial<Pick<Photo, 'year' | 'credit'>>;

/**
 * The file kept as a photo's original, made from an upload:
 *   - no larger than MASTER_EDGE on its longest edge, and upright;
 *   - without the camera's own data (serial numbers, software, place): what
 *     the site shows of it is read at upload and kept in the photo's entry;
 *   - carrying the author and the copyright notice, like the served images.
 * The repository holds these files, so they are web masters, not camera files.
 */
export async function toMaster(bytes: Buffer, photo: MasterOf = {}): Promise<Buffer> {
  const meta = await sharp(bytes).metadata();
  const rights = rightsMetadata(rightsFor(photo, getSite()));
  // rotate() applies the camera's orientation, which is dropped with the rest of its data.
  const out = sharp(bytes).rotate().resize({width: MASTER_EDGE, height: MASTER_EDGE, fit: 'inside', withoutEnlargement: true}).withExif(rights.exif).withXmp(rights.xmp);
  if (meta.format === 'jpeg') return out.jpeg({quality: 90, mozjpeg: true}).toBuffer();
  if (meta.format === 'webp') return out.webp({quality: 90}).toBuffer();
  if (meta.format === 'heif') return out.avif({quality: 80}).toBuffer();
  // PNG and TIFF are lossless: keep the format as it is.
  return out.toBuffer();
}

/** Tags only a camera file has. A master must not carry them. */
const CAMERA_TAGS = ['Make', 'Model', 'Software', 'BodySerialNumber', 'LensSerialNumber', 'SerialNumber', 'InternalSerialNumber', 'latitude', 'GPSLatitude'];

/** True when a stored original is already a master: small enough, and free of the camera's data. */
export async function isMaster(original: string): Promise<boolean> {
  const meta = await sharp(original).metadata();
  if (Math.max(meta.width ?? 0, meta.height ?? 0) > MASTER_EDGE) return false;
  const {default: exifr} = await import('exifr');
  const data = await exifr.parse(original, {tiff: true, exif: true, gps: true}).catch(() => null);
  return !CAMERA_TAGS.some((tag) => data?.[tag] !== undefined);
}

/**
 * Brings a stored original in line with toMaster: for originals stored before
 * the rules changed (larger, or still carrying the camera's data). Returns the
 * updated photo, or null when its original was already a master. The photo's
 * measurements are updated; its resized images are remade on the next `pnpm images`.
 */
export async function remaster(photo: Photo): Promise<Photo | null> {
  const original = join(paths.originals, photo.file);
  if (!existsSync(original) || (await isMaster(original))) return null;
  writeFileSync(original, await toMaster(readFileSync(original), photo));
  return savePhoto({...photo, image: await analyse(original)});
}

/**
 * Reads camera settings from EXIF when the file has them. Takes the upload
 * itself: the stored master no longer carries them.
 */
export async function readExif(original: string | Buffer): Promise<{exif?: Photo['exif']; year?: number; takenAt?: string}> {
  try {
    const {default: exifr} = await import('exifr');
    const d = await exifr.parse(original, ['Make', 'Model', 'LensModel', 'FocalLength', 'FNumber', 'ExposureTime', 'ISO', 'DateTimeOriginal']);
    if (!d) return {};
    const camera = [d.Make, d.Model].filter(Boolean).join(' ').trim();
    const exif: NonNullable<Photo['exif']> = {};
    if (camera) exif.camera = camera;
    if (d.LensModel) exif.lens = String(d.LensModel);
    if (d.FocalLength) exif.focalLength = `${Math.round(d.FocalLength)} mm`;
    if (d.FNumber) exif.aperture = `f/${d.FNumber}`;
    if (d.ExposureTime) exif.shutter = d.ExposureTime >= 1 ? `${d.ExposureTime} s` : `1/${Math.round(1 / d.ExposureTime)} s`;
    if (d.ISO) exif.iso = Number(d.ISO);
    // The camera's clock has no time zone: keep its wall-clock reading as written.
    const taken = d.DateTimeOriginal instanceof Date && !Number.isNaN(d.DateTimeOriginal.getTime()) ? d.DateTimeOriginal : undefined;
    const two = (n: number) => String(n).padStart(2, '0');
    const takenAt = taken
      ? `${taken.getFullYear()}-${two(taken.getMonth() + 1)}-${two(taken.getDate())}T${two(taken.getHours())}:${two(taken.getMinutes())}:${two(taken.getSeconds())}`
      : undefined;
    return {exif: Object.keys(exif).length ? exif : undefined, year: taken?.getFullYear(), takenAt};
  } catch {
    return {};
  }
}
