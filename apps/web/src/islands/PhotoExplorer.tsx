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
import {Button} from '@astryxdesign/core/Button';
import {MultiSelector} from '@astryxdesign/core/MultiSelector';
import {Pagination} from '@astryxdesign/core/Pagination';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Selector} from '@astryxdesign/core/Selector';
import {Token} from '@astryxdesign/core/Token';
import {
  DEFAULT_QUERY, PAGE_SIZE, SORTS, facetCounts, filterPhotos, hasFacets, paginate, parseQuery, sortPhotos,
  taxonomyLabel, toQueryString,
  type FacetOption, type Lang, type PhotoCard, type Query, type Sort, type Taxonomy,
} from '@portfolio/content/client';
import {ui} from '../i18n/ui';
import PhotoGrid, {type PhotoGridProps} from './PhotoGrid';
import {Island} from './shared';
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

  // URL → state: on load and on back/forward.
  useEffect(() => {
    // While the photo dialog is open the address is the photo's own page;
    // only read filters when the address is this page's.
    const home = window.location.pathname;
    const sync = () => {
      if (window.location.pathname === home) setQuery(readQuery());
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
    if (opts.scroll) top.current?.scrollIntoView({block: 'start', behavior: 'smooth'});
  }, []);

  const sorted = useMemo(() => sortPhotos(filterPhotos(photos, query), query.sort, lang), [photos, query, lang]);
  const page = useMemo(() => paginate(sorted, query.page), [sorted, query.page]);
  const facets = useMemo(() => facetCounts(photos, query), [photos, query]);

  const options = <V extends string | number>(list: FacetOption<V>[], label: (v: V) => string) =>
    list
      .map((o) => ({value: String(o.value), label: `${label(o.value)} (${o.count})`, disabled: o.count === 0 && !o.selected, text: label(o.value)}))
      .sort((a, b) => (typeof list[0]?.value === 'number' ? 0 : a.text.localeCompare(b.text, lang)))
      .map(({text: _text, ...o}) => o);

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
    <Island lang={lang}>
      <div className="explorer" ref={top}>
        <div className="explorer__bar">
          <SegmentedControl label={t.show} value={query.favorites ? 'favorites' : 'all'} onChange={(v) => update({favorites: v === 'favorites'})}>
            <SegmentedControlItem value="favorites" label={`${t.favorites} (${facets.favorites})`} />
            <SegmentedControlItem value="all" label={`${t.all} (${facets.all})`} />
          </SegmentedControl>
          <div className="explorer__sort">
            <Selector
              label={t.sort}
              isLabelHidden
              variant="ghost"
              value={query.sort}
              options={SORTS.map((s) => ({value: s, label: t.sorts[s]}))}
              onChange={(v) => v && update({sort: v as Sort})}
            />
          </div>
        </div>

        <div className="explorer__filters" role="group" aria-label={t.filters}>
          <MultiSelector
            label={t.type}
            placeholder={t.any}
            value={query.types}
            options={options(facets.types, typeLabel)}
            onChange={(types) => update({types})}
            hasClear
          />
          <MultiSelector
            label={t.country}
            placeholder={t.any}
            value={query.countries}
            options={options(facets.countries, countryLabel)}
            onChange={(countries) => update({countries})}
            hasSearch
            hasClear
          />
          <Selector
            label={t.color}
            placeholder={t.any}
            value={query.color}
            options={options(facets.color, colorLabel)}
            onChange={(v) => update({color: v === 'color' || v === 'bw' ? v : null})}
            hasClear
          />
          <MultiSelector
            label={t.year}
            placeholder={t.any}
            value={query.years.map(String)}
            options={options(facets.years, String)}
            onChange={(years) => update({years: years.map(Number)})}
            hasClear
          />
          <MultiSelector
            label={t.tags}
            placeholder={t.any}
            value={query.tags}
            options={options(facets.tags, tagLabel)}
            onChange={(tags) => update({tags})}
            hasSearch
            hasClear
          />
        </div>

        <div className="explorer__status">
          <p className="explorer__count" role="status" aria-live="polite">
            {t.results(page.total)}
          </p>
          {active.length > 0 && (
            <ul className="explorer__active" aria-label={t.active}>
              {active.map((a) => (
                <li key={a.key}>
                  <Token label={a.label} size="sm" onRemove={a.remove} />
                </li>
              ))}
              <li>
                <Button label={t.clear} variant="ghost" size="sm" onClick={() => update({...DEFAULT_QUERY, favorites: query.favorites, sort: query.sort})} />
              </li>
            </ul>
          )}
        </div>

        <div className="explorer__results">
          {page.total === 0 ? (
            <div className="explorer__empty">
              <p>{t.none}</p>
              <p>{t.noneHint}</p>
              {hasFacets(query) && (
                <Button label={t.clear} variant="secondary" onClick={() => update({...DEFAULT_QUERY, favorites: query.favorites, sort: query.sort})} />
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
          <div className="explorer__pages">
            <Pagination
              label={t.pagination}
              page={page.page}
              totalPages={page.pages}
              onChange={(p) => update({page: p}, {scroll: true})}
              getPageHref={(p) => `${toQueryString({...query, page: p}) || '?'}`}
            />
          </div>
        )}
      </div>
    </Island>
  );
}
