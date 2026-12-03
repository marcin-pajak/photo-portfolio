/**
 * Photos page: free combination of filters, sorting and paging.
 *
 * State lives in the URL (see parseQuery / toQueryString in
 * @portfolio/content), so every view is a shareable, bookmarkable link and
 * the browser's back button steps through filter changes.
 *
 * The page is prerendered with the default view (favourites, page 1); when
 * the URL carries filters, they are applied right after hydration.
 */
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  DEFAULT_QUERY, PAGE_SIZE, SORT_CHOICES, facetCounts, filterPhotos, hasFacets, paginate, parseQuery, sortPhotos,
  taxonomyLabel, toQueryString,
  type FacetOption, type Lang, type PhotoCard, type Query, type Sort, type Taxonomy,
} from '@portfolio/content/client';
import {ui} from '../i18n/ui';
import {RULE_PATH, RULE_VIEWBOX} from '../lib/organic';
import FilterMenu, {type FilterOption as MenuOption} from './FilterMenu';
import PhotoGrid, {type PhotoGridProps} from './PhotoGrid';
import './explorer.css';

interface Props {
  photos: PhotoCard[];
  taxonomy: Taxonomy;
  lang: Lang;
  membership?: PhotoGridProps['membership'];
}

function readQuery(): Query {
  return parseQuery(new URLSearchParams(window.location.search));
}

export default function PhotoExplorer({photos, taxonomy, lang, membership}: Props) {
  const t = ui(lang).photos;
  const [query, setQuery] = useState<Query>(DEFAULT_QUERY);
  const top = useRef<HTMLDivElement>(null);
  // Colour and black & white both ticked: shows everything, like neither ticked.
  const [bothColours, setBothColours] = useState(false);

  // URL → state: on load and on back/forward.
  useEffect(() => {
    // While the photo dialog is open the address is the photo's own page;
    // only read filters when the address is this page's.
    const home = window.location.pathname;
    const sync = () => {
      if (window.location.pathname !== home) return;
      setQuery(readQuery());
      setBothColours(false);
    };
    sync();
    delete document.documentElement.dataset.pendingQuery;
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  // State → URL. Changing a filter always returns to page 1.
  const update = useCallback((patch: Partial<Query>, opts: {scroll?: boolean} = {}) => {
    setQuery((prev) => {
      const next = {...prev, page: 1, ...patch};
      const url = `${window.location.pathname}${toQueryString(next)}`;
      if (url !== `${window.location.pathname}${window.location.search}`) history.pushState(null, '', url);
      return next;
    });
    if (opts.scroll) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      top.current?.scrollIntoView({block: 'start', behavior: calm ? 'auto' : 'smooth'});
    }
  }, []);

  // Page links are real links (shareable, middle-clickable); plain clicks stay on the page.
  const goTo = (e: React.MouseEvent, p: number) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    update({page: p}, {scroll: true});
  };

  const sorted = useMemo(() => sortPhotos(filterPhotos(photos, query), query.sort, lang), [photos, query, lang]);
  const page = useMemo(() => paginate(sorted, query.page), [sorted, query.page]);
  const facets = useMemo(() => facetCounts(photos, query), [photos, query]);

  // Facet options for a menu: labelled, counted, and sorted by label (years stay newest first).
  const options = <V extends string | number>(list: FacetOption<V>[], label: (v: V) => string, sort = true): MenuOption[] => {
    const out = list.map((o) => ({value: String(o.value), label: label(o.value), count: o.count, disabled: o.count === 0 && !o.selected}));
    return sort ? out.sort((a, b) => a.label.localeCompare(b.label, lang)) : out;
  };
  const menu = {anyLabel: t.any, clearLabel: t.clearOne, countLabel: t.selected};
  const clearAll = () => {
    setBothColours(false);
    update({...DEFAULT_QUERY, favorites: query.favorites, sort: query.sort});
  };
  const pageHref = (p: number) => toQueryString({...query, page: p}) || '?';

  const typeLabel = (id: string) => taxonomyLabel(taxonomy, 'types', id, lang);
  const countryLabel = (id: string) => taxonomyLabel(taxonomy, 'countries', id, lang);
  const tagLabel = (id: string) => taxonomyLabel(taxonomy, 'tags', id, lang);
  const colorLabel = (c: 'color' | 'bw') => (c === 'bw' ? t.bw : t.colorOnly);

  const active: {key: string; label: string; remove: () => void}[] = [
    ...query.types.map((v) => ({key: `type-${v}`, label: typeLabel(v), remove: () => update({types: query.types.filter((x) => x !== v)})})),
    ...query.countries.map((v) => ({key: `country-${v}`, label: countryLabel(v), remove: () => update({countries: query.countries.filter((x) => x !== v)})})),
    ...(query.color ? [{key: 'color', label: colorLabel(query.color), remove: () => update({color: null})}] : []),
    ...query.years.map((v) => ({key: `year-${v}`, label: String(v), remove: () => update({years: query.years.filter((x) => x !== v)})})),
    ...query.tags.map((v) => ({key: `tag-${v}`, label: tagLabel(v), remove: () => update({tags: query.tags.filter((x) => x !== v)})})),
  ];

  return (
    <div className="explorer" ref={top}>
      {/* Shown only on keyboard focus: one press instead of tabbing through every control. */}
      <a
        className="skip-link explorer__skip"
        href="#photo-results"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('photo-results')?.focus();
        }}
      >
        {t.skipFilters}
      </a>
      {/* Tabs open into the green line that separates the controls from the photos. */}
      <div className="explorer__bar">
        <div className="explorer__tabs" role="radiogroup" aria-label={t.show}>
          {(
            [
              ['favorites', `${t.favorites} (${facets.favorites})`],
              ['all', `${t.all} (${facets.all})`],
            ] as const
          ).map(([value, text]) => (
            <label key={value} className="explorer__tab">
              <input
                type="radio"
                name="show"
                value={value}
                checked={(value === 'favorites') === query.favorites}
                onChange={() => update({favorites: value === 'favorites'})}
              />
              <span>{text}</span>
            </label>
          ))}
        </div>
        {/* The same brush stroke as on gallery pages; the tabs stand on it. */}
        <svg className="explorer__rule" viewBox={RULE_VIEWBOX} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path d={RULE_PATH} />
        </svg>
      </div>

      <div className="explorer__filters" role="group" aria-label={t.filters}>
        <FilterMenu {...menu} label={t.type} options={options(facets.types, typeLabel)} selected={query.types} onChange={(types) => update({types})} />
        <FilterMenu {...menu} label={t.country} options={options(facets.countries, countryLabel)} selected={query.countries} onChange={(countries) => update({countries})} />
        <FilterMenu
          {...menu}
          label={t.color}
          options={options(facets.color, colorLabel, false)}
          selected={query.color ? [query.color] : bothColours ? ['color', 'bw'] : []}
          onChange={(values) => {
            // Both ticked means "either", which is the same as no colour filter.
            // The URL has no way to say "both", so that is remembered here only.
            setBothColours(values.length === 2);
            const [only] = values;
            update({color: values.length === 1 && (only === 'color' || only === 'bw') ? only : null});
          }}
        />
        <FilterMenu {...menu} label={t.year} options={options(facets.years, String, false)} selected={query.years.map(String)} onChange={(years) => update({years: years.map(Number)})} />
        <FilterMenu {...menu} label={t.tags} options={options(facets.tags, tagLabel)} selected={query.tags} onChange={(tags) => update({tags})} />
      </div>

      <div className="explorer__status">
        <p className="explorer__count" role="status" aria-live="polite">
          {t.results(page.total)}
        </p>
        {active.length > 0 && (
          <ul className="explorer__active" aria-label={t.active}>
            {active.map((a) => (
              <li key={a.key} className="explorer__chip">
                <span>{a.label}</span>
                <button type="button" onClick={a.remove} aria-label={`${t.remove}: ${a.label}`}>
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="explorer__clear" onClick={clearAll}>
                {t.clear}
              </button>
            </li>
          </ul>
        )}
        {/* Sorting belongs with the results: it sits at the end of this row on every screen size. */}
        <label className="explorer__sort">
          <span className="visually-hidden">{t.sort}</span>
          <select value={query.sort} onChange={(e) => update({sort: e.target.value as Sort})}>
            {SORT_CHOICES.map((s) => (
              <option key={s} value={s}>
                {t.sorts[s]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="explorer__results" id="photo-results" tabIndex={-1}>
        {page.total === 0 ? (
          <div className="explorer__empty">
            <p>{t.none}</p>
            <p>{t.noneHint}</p>
            {hasFacets(query) && (
              <button type="button" className="explorer__button" onClick={clearAll}>
                {t.clear}
              </button>
            )}
          </div>
        ) : (
          <PhotoGrid
            photos={page.items}
            viewerPhotos={sorted}
            viewerOffset={(page.page - 1) * PAGE_SIZE}
            lang={lang}
            taxonomy={taxonomy}
            membership={membership}
            label={t.title}
            onViewerClose={(index) => {
              // Land on the page of the photo that was last viewed.
              const target = Math.floor(index / PAGE_SIZE) + 1;
              if (target !== page.page) update({page: target});
            }}
          />
        )}
      </div>

      {page.pages > 1 && (
        <nav className="explorer__pages" aria-label={t.pagination}>
          <ul>
            {page.page > 1 && (
              <li>
                <a href={pageHref(page.page - 1)} rel="prev" aria-label={t.prevPage} onClick={(e) => goTo(e, page.page - 1)}>
                  ←
                </a>
              </li>
            )}
            {Array.from({length: page.pages}, (_, i) => i + 1).map((p) => (
              <li key={p}>
                <a href={pageHref(p)} aria-label={t.page(p)} aria-current={p === page.page ? 'page' : undefined} onClick={(e) => goTo(e, p)}>
                  {p}
                </a>
              </li>
            ))}
            {page.page < page.pages && (
              <li>
                <a href={pageHref(page.page + 1)} rel="next" aria-label={t.nextPage} onClick={(e) => goTo(e, page.page + 1)}>
                  →
                </a>
              </li>
            )}
          </ul>
        </nav>
      )}
    </div>
  );
}
