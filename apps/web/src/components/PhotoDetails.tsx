/**
 * The details of one photograph: title, description, facts, categories,
 * galleries and credit.
 *
 * One component, two uses, so they can never drift apart:
 *   - the photo page renders it to static HTML at build time (no JavaScript)
 *   - the photo dialog renders it in the browser
 */
import {localize, taxonomyLabel, type Lang, type Localized, type PhotoCard, type Taxonomy} from '@portfolio/content/client';
import {ui} from '../i18n/ui';

export interface PhotoDetailsProps {
  photo: PhotoCard;
  lang: Lang;
  taxonomy: Taxonomy;
  galleries?: {slug: string; title: Localized}[];
  /** h1 on the photo page, h2 inside the dialog. */
  heading?: 'h1' | 'h2';
  headingId?: string;
}

export default function PhotoDetails({photo, lang, taxonomy, galleries = [], heading: Heading = 'h1', headingId}: PhotoDetailsProps) {
  const t = ui(lang).photo;
  // Links that leave the site open in a new tab, and say so to screen readers.
  const newTab = <span className="visually-hidden"> ({ui(lang).newTab})</span>;
  const base = `/${lang}/photos/`;
  const title = localize(photo.title, lang);
  const description = localize(photo.description, lang);
  const country = photo.country ? taxonomyLabel(taxonomy, 'countries', photo.country, lang) : '';
  const place = [photo.region, country].filter(Boolean).join(', ');
  const {exif, credit} = photo;
  const settings = [exif?.focalLength, exif?.aperture, exif?.shutter, exif?.iso && `ISO ${exif.iso}`].filter(Boolean).join(' · ');
  const facts: [string, string | number][] = [];
  if (place) facts.push([t.location, place]);
  if (photo.year) facts.push([t.year, photo.year]);
  if (exif?.camera) facts.push([t.camera, exif.camera]);
  if (exif?.lens) facts.push([t.lens, exif.lens]);
  if (settings) facts.push([t.settings, settings]);
  const hasChips = photo.types.length > 0 || !!photo.country || photo.tags.length > 0;

  return (
    <div className="photo-view__info">
      <Heading id={headingId}>{title}</Heading>
      {/* One of the owner's picks: says so, and leads to the rest of them (the Photos page opens on Favourites). */}
      {photo.favorite && (
        <p className="favourite-note">
          <a className="quiet-link" href={base}>
            {t.favourite}
          </a>
        </p>
      )}
      {description && <p>{description}</p>}
      {facts.length > 0 && (
        <dl className="meta-list">
          {facts.map(([label, value]) => (
            <div key={label} style={{display: 'contents'}}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {hasChips && (
        <ul className="chip-list" aria-label={`${t.type}, ${t.tags}`}>
          {photo.types.map((id) => (
            <li key={`type-${id}`}>
              <a className="chip" href={`${base}?type=${id}`}>
                {taxonomyLabel(taxonomy, 'types', id, lang)}
              </a>
            </li>
          ))}
          {photo.country && (
            <li>
              <a className="chip" href={`${base}?country=${photo.country}`}>
                {country}
              </a>
            </li>
          )}
          {photo.tags.map((id) => (
            <li key={`tag-${id}`}>
              <a className="chip" href={`${base}?tag=${id}`}>
                {taxonomyLabel(taxonomy, 'tags', id, lang)}
              </a>
            </li>
          ))}
        </ul>
      )}
      {photo.print && (
        <p className="print-note">
          <a className="quiet-link" href={`/${lang}/prints/`}>
            {t.print}
          </a>
        </p>
      )}
      {galleries.length > 0 && (
        <p>
          {t.inGalleries}:{' '}
          {galleries.map((g, i) => (
            <span key={g.slug}>
              {i > 0 && ', '}
              <a className="text-link" href={`/${lang}/galleries/${g.slug}/`}>
                {localize(g.title, lang)}
              </a>
            </span>
          ))}
        </p>
      )}
      {credit?.author && (
        <p className="credit">
          {t.credit}: {credit.author}
          {credit.license && (
            <>
              {' · '}
              {credit.licenseUrl ? (
                <a className="text-link" href={credit.licenseUrl} target="_blank" rel="license noopener noreferrer">
                  {credit.license}
                  {newTab}
                </a>
              ) : (
                credit.license
              )}
            </>
          )}
          {credit.source && (
            <>
              {' · '}
              <a className="text-link" href={credit.source} target="_blank" rel="noopener noreferrer">
                {t.source}
                {newTab}
              </a>
            </>
          )}
        </p>
      )}
    </div>
  );
}
