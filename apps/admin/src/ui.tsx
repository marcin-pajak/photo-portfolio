/** Shared building blocks for the back-panel screens. */
import {useEffect, useMemo, useState, type ReactNode, type SVGProps} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading} from '@astryxdesign/core/Heading';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Tokenizer} from '@astryxdesign/core/Tokenizer';
import type {SearchSource} from '@astryxdesign/core/Typeahead';
import {humanize, localize, mediaUrl, slugify, widthsFor, type Photo} from '@portfolio/content';
import type {FacetUsage, FieldErrors} from './api.ts';

// ── Icons (the design system ships no photo/star/folder glyphs) ───────────

const icon = (path: ReactNode, filled = false) =>
  function IconSvg(props: SVGProps<SVGSVGElement>) {
    return (
      <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
        {path}
      </svg>
    );
  };
const STAR = <path d="M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.8 1-5.9L3.500 9.800l5.900-.8z" />;
export const StarIcon = icon(STAR);
export const StarFilledIcon = icon(STAR, true);
export const PhotoIcon = icon(
  <>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="M21 16l-5-5-8 8" />
  </>,
);
export const UploadIcon = icon(<path d="M12 16V4m0 0L7.5 8.500M12 4l4.500 4.500M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" />);
export const GalleryIcon = icon(
  <>
    <rect x="3" y="3" width="8" height="8" rx="1.500" />
    <rect x="13" y="3" width="8" height="8" rx="1.500" />
    <rect x="3" y="13" width="8" height="8" rx="1.500" />
    <rect x="13" y="13" width="8" height="8" rx="1.500" />
  </>,
);
export const TagIcon = icon(
  <>
    <path d="M3 12V4a1 1 0 011-1h8l9 9-9 9z" />
    <circle cx="7.500" cy="7.500" r="1.300" />
  </>,
);
export const SiteIcon = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.800 3 2.800 15 0 18M12 3c-2.800 3-2.800 15 0 18" />
  </>,
);

// ── Page frame ────────────────────────────────────────────────────────────

export function Page(props: {title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode}) {
  return (
    <VStack gap={6} padding={8} maxWidth={1240} width="100%" className="page">
      <HStack gap={4} hAlign="between" vAlign="end" wrap="wrap">
        <VStack gap={1}>
          <Heading level={1} type="display-3">
            {props.title}
          </Heading>
          {props.description ? (
            <Text color="secondary" as="p">
              {props.description}
            </Text>
          ) : null}
        </VStack>
        {props.actions ? (
          <HStack gap={2} vAlign="center">
            {props.actions}
          </HStack>
        ) : null}
      </HStack>
      {props.children}
    </VStack>
  );
}

/** Heading + helper line used inside form cards. */
export function GroupTitle(props: {title: string; hint?: ReactNode}) {
  return (
    <VStack gap={1}>
      <Heading level={2} type="display-3" style={{fontSize: 'var(--font-size-lg)'}}>
        {props.title}
      </Heading>
      {props.hint ? (
        <Text type="supporting" color="secondary" as="p">
          {props.hint}
        </Text>
      ) : null}
    </VStack>
  );
}

export const fieldStatus = (errors: FieldErrors, path: string) =>
  errors[path] ? ({type: 'error', message: errors[path]} as const) : undefined;

// ── English + Polish pair ─────────────────────────────────────────────────

export interface Bilingual {
  en?: string;
  pl?: string;
}

export function LocalizedField(props: {
  label: string;
  path: string;
  value: Bilingual | undefined;
  onChange: (value: {en: string; pl?: string}) => void;
  errors: FieldErrors;
  isRequired?: boolean;
  multiline?: boolean;
  rows?: number;
  description?: string;
}) {
  const {label, path, errors, multiline} = props;
  const value = {en: props.value?.en ?? '', pl: props.value?.pl ?? ''};
  const set = (lang: 'en' | 'pl', text: string) => {
    const next = {...value, [lang]: text};
    props.onChange(next.pl ? {en: next.en, pl: next.pl} : {en: next.en});
  };
  const Field = multiline ? TextArea : TextInput;
  const extra = multiline ? {rows: props.rows ?? 3} : {};
  return (
    <Grid columns={{minWidth: 240}} gap={3}>
      <Field
        label={`${label} (English)`}
        value={value.en}
        onChange={(v: string) => set('en', v)}
        isRequired={props.isRequired}
        description={props.description}
        status={fieldStatus(errors, `${path}.en`) ?? fieldStatus(errors, path)}
        htmlName={`${path}.en`}
        {...extra}
      />
      <Field
        label={`${label} (Polish)`}
        value={value.pl}
        onChange={(v: string) => set('pl', v)}
        description={props.description ? 'Falls back to English when empty.' : undefined}
        placeholder={value.en ? 'Shows the English text when empty' : undefined}
        status={fieldStatus(errors, `${path}.pl`)}
        htmlName={`${path}.pl`}
        {...extra}
      />
    </Grid>
  );
}

// ── Category / tag picker ─────────────────────────────────────────────────

interface TokenItem {
  id: string;
  label: string;
}

/**
 * Multi-value picker over existing category values. With `canCreate`, typing a
 * new value and pressing Enter adds it; the category appears on the site as
 * soon as the photo is saved.
 */
export function TokenField(props: {
  label: string;
  options: readonly FacetUsage[];
  value: readonly string[];
  onChange: (ids: string[]) => void;
  canCreate?: boolean;
  max?: number;
  description?: string;
  placeholder?: string;
  status?: {type: 'error'; message: string};
  htmlName?: string;
}) {
  const items = useMemo<TokenItem[]>(() => props.options.map((o) => ({id: o.id, label: o.label.en || humanize(o.id)})), [props.options]);
  const source = useMemo<SearchSource<TokenItem>>(
    () => ({
      bootstrap: () => items,
      search: (query) => {
        const q = query.trim().toLowerCase();
        return q ? items.filter((i) => i.label.toLowerCase().includes(q) || i.id.includes(slugify(q))) : items;
      },
    }),
    [items],
  );
  const known = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const selected = props.value.map((id) => known.get(id) ?? {id, label: humanize(id)});
  return (
    <Tokenizer<TokenItem>
      label={props.label}
      searchSource={source}
      value={selected}
      onChange={(next) => {
        const ids = next.map((i) => (known.has(i.id) || props.value.includes(i.id) ? i.id : slugify(i.label))).filter(Boolean);
        props.onChange([...new Set(ids)]);
      }}
      hasCreate={props.canCreate}
      hasEntriesOnFocus
      minQueryLength={0}
      debounceMs={0}
      maxEntries={props.max}
      maxMenuItems={30}
      description={props.description}
      placeholder={props.placeholder ?? (props.canCreate ? 'Pick or type a new one' : 'Pick…')}
      status={props.status}
      htmlName={props.htmlName}
      presentation="popover"
    />
  );
}

// ── Photos ────────────────────────────────────────────────────────────────

export const thumbUrl = (photo: Pick<Photo, 'id' | 'image'>, min = 400) => {
  const widths = widthsFor(photo.image);
  return mediaUrl(photo.id, widths.find((w) => w >= min) ?? widths.at(-1)!, 'webp');
};

export function PhotoThumb(props: {photo: Photo; className?: string; ratio?: 'natural' | 'square'}) {
  const {photo} = props;
  return (
    <img
      className={`thumb ${props.ratio === 'square' ? 'thumb-square' : ''} ${props.className ?? ''}`}
      src={thumbUrl(photo)}
      alt={localize(photo.title, 'en')}
      width={photo.image.width}
      height={photo.image.height}
      loading="lazy"
      decoding="async"
      style={{backgroundColor: photo.image.dominant}}
    />
  );
}

/** Dialog for choosing one or several photos. */
export function PhotoPicker(props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  photos: readonly Photo[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
  isMultiple?: boolean;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q
    ? props.photos.filter((p) => `${p.title.en} ${p.title.pl ?? ''} ${p.id} ${p.country ?? ''} ${p.region ?? ''} ${p.tags.join(' ')}`.toLowerCase().includes(q))
    : props.photos;
  const toggle = (id: string) => {
    if (!props.isMultiple) {
      props.onChange(props.selected.includes(id) ? [] : [id]);
      props.onClose();
      return;
    }
    props.onChange(props.selected.includes(id) ? props.selected.filter((x) => x !== id) : [...props.selected, id]);
  };
  return (
    <Dialog isOpen={props.isOpen} onOpenChange={(open) => !open && props.onClose()} width={920} maxHeight="85dvh">
      <DialogHeader title={props.title} subtitle={props.isMultiple ? `${props.selected.length} selected` : undefined} onOpenChange={(open) => !open && props.onClose()} />
      <VStack gap={4} paddingInline={4} paddingBlockEnd={2}>
        <TextInput label="Search photos" isLabelHidden placeholder="Search by title, place or tag" value={query} onChange={setQuery} startIcon="search" hasClear hasAutoFocus />
        {shown.length === 0 ? (
          <Text color="secondary">No photos match.</Text>
        ) : (
          <ul className="picker-grid" aria-label={props.title}>
            {shown.map((p) => {
              const on = props.selected.includes(p.id);
              return (
                <li key={p.id}>
                  <button type="button" className="picker-item" aria-pressed={on} onClick={() => toggle(p.id)} title={p.title.en}>
                    <PhotoThumb photo={p} ratio="square" />
                    <span className="picker-label">{p.title.en}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {props.isMultiple ? (
          <HStack hAlign="end">
            <Button label="Done" variant="primary" onClick={props.onClose} />
          </HStack>
        ) : null}
      </VStack>
    </Dialog>
  );
}

/** A row of chosen photos with remove buttons and an "add" button. */
export function PhotoList(props: {
  label: string;
  hint?: string;
  photos: readonly Photo[];
  value: readonly string[];
  onChange: (ids: string[]) => void;
  isMultiple?: boolean;
  addLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const byId = useMemo(() => new Map(props.photos.map((p) => [p.id, p])), [props.photos]);
  const chosen = props.value.map((id) => byId.get(id)).filter((p): p is Photo => Boolean(p));
  const single = !props.isMultiple;
  return (
    <VStack gap={2}>
      <VStack gap={0.5}>
        <Text type="label">{props.label}</Text>
        {props.hint ? (
          <Text type="supporting" color="secondary">
            {props.hint}
          </Text>
        ) : null}
      </VStack>
      {chosen.length > 0 ? (
        <ul className="chosen" aria-label={props.label}>
          {chosen.map((p, i) => (
            <li key={p.id} className="chosen-item">
              <PhotoThumb photo={p} ratio="square" />
              <span className="chosen-title">{p.title.en}</span>
              <span className="chosen-actions">
                {props.isMultiple && i > 0 ? (
                  <button type="button" className="mini" aria-label={`Move ${p.title.en} earlier`} onClick={() => props.onChange(move(props.value, p.id, -1))}>
                    ←
                  </button>
                ) : null}
                {props.isMultiple && i < chosen.length - 1 ? (
                  <button type="button" className="mini" aria-label={`Move ${p.title.en} later`} onClick={() => props.onChange(move(props.value, p.id, 1))}>
                    →
                  </button>
                ) : null}
                <button type="button" className="mini" aria-label={`Remove ${p.title.en}`} onClick={() => props.onChange(props.value.filter((x) => x !== p.id))}>
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <HStack>
        <Button label={props.addLabel ?? (single ? (chosen.length ? 'Change photo' : 'Choose photo') : 'Choose photos')} size="sm" onClick={() => setOpen(true)} />
      </HStack>
      <PhotoPicker isOpen={open} onClose={() => setOpen(false)} title={props.label} photos={props.photos} selected={props.value} onChange={props.onChange} isMultiple={props.isMultiple} />
    </VStack>
  );
}

function move(ids: readonly string[], id: string, by: number): string[] {
  const next = [...ids];
  const from = next.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/** Remote data with loading / error states. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]): {data: T | undefined; error: string | undefined; reload: () => void; setData: (d: T) => void} {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setError(undefined);
    load().then(
      (d) => live && setData(d),
      (err: unknown) => live && setError(err instanceof Error ? err.message : 'Failed to load'),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return {data, error, reload: () => setTick((t) => t + 1), setData};
}
