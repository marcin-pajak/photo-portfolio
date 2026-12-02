import {useMemo, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {IconButton} from '@astryxdesign/core/IconButton';
import {HStack} from '@astryxdesign/core/Layout';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Selector} from '@astryxdesign/core/Selector';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useToast} from '@astryxdesign/core/Toast';
import {humanize, type Photo} from '@portfolio/content';
import {api, errorMessage} from '../api.ts';
import {navigate} from '../router.ts';
import {Page, PhotoThumb, StarFilledIcon, StarIcon, useLoad} from '../ui.tsx';

type Show = 'all' | 'favorites' | 'hidden';

export function Photos() {
  const toast = useToast();
  const photos = useLoad(() => api.photos(), []);
  const facets = useLoad(() => api.facets(), []);
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [country, setCountry] = useState<string | null>(null);
  const [type, setType] = useState<string | null>(null);

  const all = photos.data ?? [];
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((p) => {
      if (show === 'favorites' && !p.favorite) return false;
      if (show === 'hidden' && p.published) return false;
      if (country && p.country !== country) return false;
      if (type && !p.types.includes(type)) return false;
      if (!q) return true;
      return [p.title.en, p.title.pl, p.id, p.country, p.region, p.year, ...p.tags, ...p.types].join(' ').toLowerCase().includes(q);
    });
  }, [all, query, show, country, type]);

  const toggleFavorite = async (photo: Photo) => {
    const favorite = !photo.favorite;
    // Optimistic: the star flips at once and flips back if saving fails.
    photos.setData(all.map((p) => (p.id === photo.id ? {...p, favorite} : p)));
    try {
      await api.setFavorite(photo.id, favorite);
    } catch (err) {
      photos.setData(all);
      toast({body: `Could not update favourite: ${errorMessage(err)}`, type: 'error'});
    }
  };

  const label = (list: {id: string; label: {en: string}; count: number}[] | undefined) =>
    (list ?? []).filter((o) => o.count > 0).map((o) => ({value: o.id, label: `${o.label.en || humanize(o.id)} (${o.count})`}));
  const hidden = all.filter((p) => !p.published).length;
  const filtered = Boolean(query || country || type || show !== 'all');

  return (
    <Page
      title="Photos"
      description={photos.data ? `${all.length} photos · ${all.filter((p) => p.favorite).length} favourites${hidden ? ` · ${hidden} hidden` : ''}` : 'Loading…'}
      actions={<Button label="Upload photos" variant="primary" onClick={() => navigate('/upload')} />}
    >
      {photos.error ? <Banner status="error" title="Could not load photos" description={photos.error} /> : null}

      <HStack gap={3} wrap="wrap" vAlign="end">
        <TextInput label="Search" isLabelHidden placeholder="Search title, place, tag…" value={query} onChange={setQuery} startIcon="search" hasClear width={280} type="search" />
        <SegmentedControl label="Show" value={show} onChange={(v) => setShow(v as Show)}>
          <SegmentedControlItem value="all" label="All" />
          <SegmentedControlItem value="favorites" label="Favourites" />
          <SegmentedControlItem value="hidden" label="Hidden" />
        </SegmentedControl>
        <Selector label="Country" isLabelHidden placeholder="Any country" options={label(facets.data?.countries)} value={country} onChange={setCountry} hasClear width={200} />
        <Selector label="Type" isLabelHidden placeholder="Any type" options={label(facets.data?.types)} value={type} onChange={setType} hasClear width={180} />
        {filtered ? (
          <Text color="secondary" type="supporting">
            {shown.length} of {all.length}
          </Text>
        ) : null}
      </HStack>

      {!photos.data && !photos.error ? <Spinner label="Loading photos" /> : null}

      {photos.data && all.length === 0 ? (
        <EmptyState title="No photos yet" description="Upload your first photos to start building the portfolio." actions={<Button label="Upload photos" variant="primary" onClick={() => navigate('/upload')} />} />
      ) : null}
      {photos.data && all.length > 0 && shown.length === 0 ? <EmptyState title="Nothing matches these filters" description="Try a different search or clear the filters." isCompact /> : null}

      {shown.length > 0 ? (
        <ul className="photo-grid" aria-label="Photos">
          {shown.map((p) => (
            <li key={p.id} className={`photo-card ${p.published ? '' : 'is-hidden'}`}>
              <a className="photo-card-link" href={`#/photos/${p.id}`} aria-label={`Edit ${p.title.en}`}>
                <PhotoThumb photo={p} />
              </a>
              {p.published ? null : (
                <span className="photo-card-badges">
                  <Badge label="Hidden" variant="warning" />
                </span>
              )}
              <div className="photo-card-body">
                <span className="photo-card-text">
                  <Text weight="medium" maxLines={1}>
                    {p.title.en}
                  </Text>
                  <Text type="supporting" color="secondary" maxLines={1}>
                    {[p.country ? humanize(p.country) : null, p.region, p.year].filter(Boolean).join(' · ') || 'No details yet'}
                  </Text>
                </span>
                <IconButton
                  label={p.favorite ? `Remove ${p.title.en} from favourites` : `Add ${p.title.en} to favourites`}
                  tooltip={p.favorite ? 'Favourite' : 'Mark as favourite'}
                  variant="ghost"
                  size="sm"
                  icon={p.favorite ? <StarFilledIcon className="nav-icon star-on" /> : <StarIcon className="nav-icon" />}
                  onClick={() => void toggleFavorite(p)}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </Page>
  );
}
