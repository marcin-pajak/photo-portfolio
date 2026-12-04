import {useEffect, useMemo, useState} from 'react';
import {createReorderable} from '@astryxdesign/core';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Selector} from '@astryxdesign/core/Selector';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Switch} from '@astryxdesign/core/Switch';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useToast} from '@astryxdesign/core/Toast';
import {EMPTY_FACETS, Gallery, hasFacets, placeInGallery, resolveGallery, slugify, type Photo, type Sort} from '@portfolio/content';
import {api, errorMessage, toFieldErrors, type FieldErrors} from '../api.ts';
import {navigate, useDirty} from '../router.ts';
import {GroupTitle, LocalizedField, Page, PhotoList, PhotoThumb, TokenField, fieldStatus, useLoad} from '../ui.tsx';

const SORT_OPTIONS: {value: Sort; label: string}[] = [
  {value: 'newest', label: 'Newest added first'},
  {value: 'oldest', label: 'Oldest added first'},
  {value: 'year-desc', label: 'Year taken, newest first'},
  {value: 'year-asc', label: 'Year taken, oldest first'},
  {value: 'title', label: 'Title A–Z'},
];

const BLANK: Gallery = {
  slug: '',
  title: {en: ''},
  description: {en: ''},
  filter: EMPTY_FACETS,
  include: [],
  exclude: [],
  sort: 'newest',
  pinned: [],
  order: 0,
  published: true,
};

export function GalleryEditor({slug}: {slug: string | undefined}) {
  const toast = useToast();
  const isNew = slug === undefined;
  const loaded = useLoad<Gallery>(() => (slug ? api.gallery(slug) : Promise.resolve(BLANK)), [slug]);
  const photos = useLoad(() => api.photos(), []);
  const facets = useLoad(() => api.facets(), []);
  const [draft, setDraft] = useState<Gallery>();
  const [saved, setSaved] = useState<Gallery>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [order, setOrder] = useState('0');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Which confirmation is open: everything, or the photos while the gallery stays hidden.
  const [confirmPublish, setConfirmPublish] = useState<false | 'all' | 'photos'>(false);

  useEffect(() => {
    if (!loaded.data) return;
    setDraft(loaded.data);
    setSaved(loaded.data);
    setOrder(String(loaded.data.order));
  }, [loaded.data]);

  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
  useDirty(dirty);

  const published = useMemo<Photo[]>(() => (photos.data ?? []).filter((p) => p.published), [photos.data]);
  const everyPhoto = useMemo<Photo[]>(() => photos.data ?? [], [photos.data]);
  // The gallery's photos in order, hidden ones included: they are part of it, just not live yet.
  const preview = useMemo(() => (draft ? resolveGallery(draft, everyPhoto) : []), [draft, everyPhoto]);
  const hidden = preview.filter((p) => !p.published);
  // Dragging a photo in the Order list pins it, and the photos before it, in place.
  const reorder = useMemo(
    () =>
      createReorderable({
        onReorder: ({key, to}) =>
          setDraft((d) => (d ? {...d, pinned: placeInGallery(resolveGallery(d, everyPhoto).map((p) => p.id), d.pinned, String(key), to)} : d)),
      }),
    [everyPhoto],
  );
  const byFilter = useMemo(() => (draft ? resolveGallery({...draft, include: [], exclude: [], pinned: []}, published) : []), [draft, published]);

  if (loaded.error) {
    return (
      <Page title="Gallery">
        <Banner status="error" title="Could not open this gallery" description={loaded.error} />
        <Link href="#/galleries">Back to galleries</Link>
      </Page>
    );
  }
  if (!draft) {
    return (
      <Page title="Gallery">
        <Spinner label="Loading gallery" />
      </Page>
    );
  }

  const set = (change: Partial<Gallery>) => setDraft({...draft, ...change});
  const setFilter = (change: Partial<Gallery['filter']>) => set({filter: {...draft.filter, ...change}});
  const usesFilter = hasFacets(draft.filter) || draft.filter.favorites;
  const yearOptions = (facets.data?.years ?? []).map((y) => ({id: String(y.year), count: y.count, label: {en: String(y.year)}}));

  const save = async () => {
    setSaving(true);
    try {
      const result = isNew ? await api.createGallery(draft) : await api.saveGallery(slug, draft);
      setErrors({});
      setSaved(result);
      setDraft(result);
      toast({body: `Saved gallery "${result.title.en}".`});
      if (isNew || result.slug !== slug) navigate(`/galleries/${result.slug}`, {force: true});
    } catch (err) {
      setErrors(toFieldErrors(err));
      toast({body: errorMessage(err), type: 'error'});
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      await api.deleteGallery(slug!);
      toast({body: `Deleted gallery "${draft.title.en}".`});
      navigate('/galleries', {force: true});
    } catch (err) {
      setConfirmDelete(false);
      toast({body: errorMessage(err), type: 'error'});
    }
  };

  const publishLabel =
    hidden.length === 0 ? 'Publish gallery' : `Publish ${draft.published ? '' : 'gallery and '}${hidden.length} hidden ${hidden.length === 1 ? 'photo' : 'photos'}`;
  const photosWord = hidden.length === 1 ? 'photo' : 'photos';
  const publishAll = async (photosOnly = false) => {
    setConfirmPublish(false);
    try {
      const result = await api.publishGallery(slug!, {photosOnly});
      setDraft(result.gallery);
      setSaved(result.gallery);
      photos.reload();
      toast({
        body: `Published${result.published.length ? ` ${result.published.length} ${result.published.length === 1 ? 'photo' : 'photos'}` : ''}. Live on the next site build.${photosOnly ? ' The gallery stays hidden.' : ''}`,
      });
    } catch (err) {
      toast({body: errorMessage(err), type: 'error'});
    }
  };

  return (
    <Page
      title={isNew ? 'New gallery' : (saved?.title.en ?? 'Gallery')}
      description={
        <>
          <Link href="#/galleries">Galleries</Link> / {isNew ? 'new' : slug}
        </>
      }
      actions={
        <>
          <Text type="supporting" color="secondary" aria-live="polite">
            {dirty ? 'Unsaved changes' : isNew ? '' : 'All changes saved'}
          </Text>
          {!isNew && preview.length > 0 ? (
            <Button label="Review photos" variant="secondary" onClick={() => navigate(`/galleries/${slug}/review/${(hidden[0] ?? preview[0]!).id}`)} isDisabled={dirty} />
          ) : null}
          {/* A gallery can wait (say, for more photos) while its photos already show in Photos. */}
          {!isNew && hidden.length > 0 && !draft.published ? (
            <Button label="Publish photos only" variant="secondary" onClick={() => setConfirmPublish('photos')} isDisabled={dirty || saving} />
          ) : null}
          {!isNew && (hidden.length > 0 || !draft.published) ? (
            <Button label={publishLabel} variant="secondary" onClick={() => setConfirmPublish('all')} isDisabled={dirty || saving} />
          ) : null}
          <Button label={isNew ? 'Create gallery' : 'Save'} variant="primary" onClick={() => void save()} isLoading={saving} />
        </>
      }
    >
      {!isNew && (hidden.length > 0 || !draft.published) ? (
        <Banner
          status="warning"
          title={!draft.published ? 'Hidden gallery' : 'Some photos are hidden'}
          description={
            hidden.length > 0
              ? `${!draft.published ? 'This gallery is not on the site yet. ' : ''}${hidden.length} of its ${preview.length} ${preview.length === 1 ? 'photo is' : 'photos are'} hidden. Review the photos, then publish everything in one step${!draft.published ? ', or publish the photos and keep the gallery hidden for now' : ''}.${dirty ? ' Save your changes first.' : ''}`
              : `This gallery is not on the site yet. ${preview.length > 0 ? `Its ${preview.length === 1 ? 'photo is' : `${preview.length} photos are`} published and ${preview.length === 1 ? 'shows' : 'show'} in Photos. ` : ''}Publish it when it is ready.${dirty ? ' Save your changes first.' : ''}`
          }
          collapsible={false}
        />
      ) : null}
      <div className="editor-columns form-first">
        <VStack gap={4}>
          <Card padding={6}>
            <VStack gap={4}>
              <GroupTitle title="Details" />
              <LocalizedField
                label="Title"
                path="title"
                value={draft.title}
                isRequired
                errors={errors}
                onChange={(title) => set(slugTouched ? {title} : {title, slug: slugify(title.en)})}
              />
              <LocalizedField label="Description" path="description" value={draft.description} onChange={(description) => set({description})} errors={errors} multiline />
              <Grid columns={{minWidth: 200}} gap={3}>
                <TextInput
                  label="Link address"
                  description={`/galleries/${draft.slug || '…'}`}
                  value={draft.slug}
                  isRequired
                  htmlName="slug"
                  onChange={(v) => {
                    setSlugTouched(true);
                    set({slug: v.toLowerCase().replace(/[^a-z0-9-]/g, '-')});
                  }}
                  status={fieldStatus(errors, 'slug')}
                />
                <TextInput
                  label="Position"
                  description="Lower numbers come first."
                  value={order}
                  inputMode="numeric"
                  htmlName="order"
                  onChange={(v) => {
                    const clean = v.replace(/[^\d-]/g, '').slice(0, 5);
                    setOrder(clean);
                    set({order: Number.parseInt(clean, 10) || 0});
                  }}
                  status={fieldStatus(errors, 'order')}
                />
              </Grid>
              <Switch label="Published" description="Hidden galleries are not built into the site." value={draft.published} onChange={(v) => set({published: v})} htmlName="published" />
            </VStack>
          </Card>

          <Card padding={6}>
            <VStack gap={4}>
              <GroupTitle title="Saved filter" hint="Photos matching every row are included automatically, now and in the future. Values inside one row are alternatives. Leave it empty for a purely hand-picked gallery." />
              <TokenField label="Photography type" options={facets.data?.types ?? []} value={draft.filter.types} onChange={(types) => setFilter({types})} htmlName="filter.types" />
              <TokenField label="Country" options={facets.data?.countries ?? []} value={draft.filter.countries} onChange={(countries) => setFilter({countries})} htmlName="filter.countries" />
              <TokenField label="Tags" options={facets.data?.tags ?? []} value={draft.filter.tags} onChange={(tags) => setFilter({tags})} htmlName="filter.tags" />
              <TokenField label="Year" options={yearOptions} value={draft.filter.years.map(String)} onChange={(ids) => setFilter({years: ids.map(Number).filter(Number.isInteger)})} htmlName="filter.years" />
              <Grid columns={{minWidth: 220}} gap={3} align="end">
                <SegmentedControl label="Colour" value={draft.filter.color ?? 'any'} onChange={(v) => setFilter({color: v === 'any' ? null : (v as 'color' | 'bw')})} layout="fill">
                  <SegmentedControlItem value="any" label="Any" />
                  <SegmentedControlItem value="color" label="Colour" />
                  <SegmentedControlItem value="bw" label="B&W" />
                </SegmentedControl>
                <Switch label="Favourites only" value={draft.filter.favorites} onChange={(favorites) => setFilter({favorites})} htmlName="filter.favorites" />
              </Grid>
              <Text type="supporting" color="secondary" aria-live="polite">
                {usesFilter ? `The filter matches ${byFilter.length} published ${byFilter.length === 1 ? 'photo' : 'photos'}.` : 'No filter set.'}
              </Text>
            </VStack>
          </Card>

          <Card padding={6}>
            <VStack gap={5}>
              <GroupTitle title="By hand" />
              <PhotoList label="Added photos" hint="Always in the gallery, whatever the filter says." photos={published} value={draft.include} onChange={(include) => set({include})} isMultiple addLabel="Add photos" />
              <PhotoList label="Removed photos" hint="Kept out even when the filter matches them." photos={published} value={draft.exclude} onChange={(exclude) => set({exclude})} isMultiple addLabel="Remove photos" />
              <PhotoList label="Cover photo" hint="Shown on the Galleries page. Defaults to the first photo." photos={preview} value={draft.cover ? [draft.cover] : []} onChange={(ids) => set({cover: ids[0]})} />
            </VStack>
          </Card>

          <Card padding={6}>
            <VStack gap={4}>
              <GroupTitle
                title="Order"
                hint="Photos follow the sort order until you place them. Drag a photo by its handle, or select the handle and use the arrow keys. A placed photo, and those before it, stay where you put them."
              />
              <Selector label="Sort order" options={SORT_OPTIONS} value={draft.sort} onChange={(v) => v && set({sort: v as Sort})} width={280} />
              {preview.length === 0 ? (
                <Text color="secondary">No photos yet.</Text>
              ) : (
                <List reorderable={reorder} hasDividers density="compact" edge="flush" header={<Text type="supporting" color="secondary">Photos in this gallery, first to last</Text>}>
                  {preview.map((p, i) => (
                    <ListItem
                      key={p.id}
                      itemKey={p.id}
                      label={`${i + 1}. ${p.title.en}`}
                      description={`${draft.pinned.includes(p.id) ? 'Placed by hand' : 'By sort order'}${p.published ? '' : ' · hidden'}`}
                      startContent={<PhotoThumb photo={p} ratio="square" className="order-thumb" />}
                    />
                  ))}
                </List>
              )}
              {draft.pinned.length > 0 ? (
                <HStack>
                  <Button label="Back to sort order" variant="secondary" size="sm" onClick={() => set({pinned: []})} />
                </HStack>
              ) : null}
            </VStack>
          </Card>

          {!isNew ? (
            <HStack>
              <Button label="Delete gallery" variant="destructive" size="sm" onClick={() => setConfirmDelete(true)} />
            </HStack>
          ) : null}
        </VStack>

        <Card padding={6} className="sticky">
          <VStack gap={4}>
            <GroupTitle title={`Preview · ${preview.length} ${preview.length === 1 ? 'photo' : 'photos'}`} hint="The gallery in order. Hidden photos are faded: visitors do not see them until they are published." />
            {preview.length === 0 ? (
              <Text color="secondary">No photos yet. Set a filter or add photos by hand.</Text>
            ) : (
              <ul className="preview-grid" aria-label="Gallery preview" data-count={preview.length}>
                {preview.map((p) => (
                  <li key={p.id} title={p.published ? p.title.en : `${p.title.en} (hidden)`} data-hidden={!p.published || undefined}>
                    <PhotoThumb photo={p} ratio="square" />
                  </li>
                ))}
              </ul>
            )}
          </VStack>
        </Card>
      </div>

      <AlertDialog
        isOpen={confirmPublish === 'all'}
        onOpenChange={(open) => setConfirmPublish(open ? 'all' : false)}
        title={`${publishLabel}?`}
        description={`${hidden.length > 0 ? `${hidden.length} hidden ${hidden.length === 1 ? 'photo goes' : 'photos go'} live` : 'The gallery goes live'}${!draft.published && hidden.length > 0 ? ', and so does the gallery' : ''}, on the next site build.`}
        actionLabel="Publish"
        onAction={() => void publishAll()}
      />
      <AlertDialog
        isOpen={confirmPublish === 'photos'}
        onOpenChange={(open) => setConfirmPublish(open ? 'photos' : false)}
        title={`Publish ${hidden.length} ${photosWord} and keep the gallery hidden?`}
        description={`${hidden.length === 1 ? 'The photo goes' : `The ${hidden.length} photos go`} live on the next site build and ${hidden.length === 1 ? 'shows' : 'show'} in Photos. The gallery stays off the site until you publish it.`}
        actionLabel="Publish photos"
        onAction={() => void publishAll(true)}
      />
      <AlertDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this gallery?"
        description={`"${draft.title.en}" will be removed. The photos themselves stay.`}
        actionLabel="Delete gallery"
        onAction={() => void remove()}
      />
    </Page>
  );
}
