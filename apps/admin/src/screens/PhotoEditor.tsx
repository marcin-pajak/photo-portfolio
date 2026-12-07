import {useEffect, useMemo, useRef, useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {FileInput} from '@astryxdesign/core/FileInput';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Switch} from '@astryxdesign/core/Switch';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useToast} from '@astryxdesign/core/Toast';
import {slugify, resolveGallery, type Photo} from '@portfolio/content';
import {api, errorMessage, toFieldErrors, type FieldErrors} from '../api.ts';
import {navigate, useDirty} from '../router.ts';
import {GroupTitle, LocalizedField, Page, TokenField, fieldStatus, thumbUrl, useLoad} from '../ui.tsx';

/**
 * `review` is a gallery's address: the editor then steps through that gallery's
 * photos, hidden ones included, with "Save and next".
 */
export function PhotoEditor({id, review}: {id: string; review?: string}) {
  const toast = useToast();
  const loaded = useLoad(() => api.photo(id), [id]);
  const reviewGallery = useLoad(() => (review ? api.gallery(review) : Promise.resolve(undefined)), [review]);
  const reviewPhotos = useLoad(() => (review ? api.photos() : Promise.resolve(undefined)), [review]);
  // The gallery's photos in the order it shows them.
  const sequence = useMemo(() => (reviewGallery.data && reviewPhotos.data ? resolveGallery(reviewGallery.data, reviewPhotos.data) : []), [reviewGallery.data, reviewPhotos.data]);
  const at = sequence.findIndex((p) => p.id === id);
  const previous = at > 0 ? sequence[at - 1] : undefined;
  const following = at >= 0 ? sequence[at + 1] : undefined;
  const reviewPath = (photoId: string) => `/galleries/${review}/review/${photoId}`;
  // Cmd/Ctrl + Enter saves and moves on, from any field.
  const saveAndNext = useRef<() => void>(() => {});
  useEffect(() => {
    if (!review) return;
    const keys = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      saveAndNext.current();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [review]);
  const facets = useLoad(() => api.facets(), [id]);
  const [draft, setDraft] = useState<Photo>();
  const [saved, setSaved] = useState<Photo>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [year, setYear] = useState('');
  const [saving, setSaving] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmAddress, setConfirmAddress] = useState(false);
  const [bust, setBust] = useState(0);

  useEffect(() => {
    if (!loaded.data) return;
    setDraft(loaded.data);
    setSaved(loaded.data);
    setYear(loaded.data.year ? String(loaded.data.year) : '');
  }, [loaded.data]);

  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
  useDirty(dirty);

  if (loaded.error) {
    return (
      <Page title="Photo">
        <Banner status="error" title="Could not open this photo" description={loaded.error} />
        <Link href="#/photos">Back to photos</Link>
      </Page>
    );
  }
  if (!draft) {
    return (
      <Page title="Photo">
        <Spinner label="Loading photo" />
      </Page>
    );
  }

  const set = (change: Partial<Photo>) => setDraft({...draft, ...change});
  const setCredit = (key: 'author' | 'license' | 'licenseUrl' | 'source', value: string) => {
    const credit = {...draft.credit, [key]: value || undefined};
    set({credit: Object.values(credit).some(Boolean) ? credit : undefined});
  };

  // Where this editor lives for a given photo: on its own, or within a gallery's review.
  const editorPath = (photoId: string) => (review ? reviewPath(photoId) : `/photos/${photoId}`);

  /** `stay`: after a save that changed the photo's address, reopen the editor at the new one. */
  const save = async (change: Partial<Photo> = {}, opts: {stay?: boolean} = {}) => {
    setSaving(true);
    try {
      const photo = await api.savePhoto({...draft, ...change});
      setDraft(photo);
      setSaved(photo);
      setErrors({});
      facets.reload();
      toast({body: photo.published ? 'Saved. The photo is live on the next site build.' : 'Saved as hidden.'});
      // A hidden photo's address follows its title, so the save may have moved it.
      if (photo.id !== id && opts.stay !== false) navigate(editorPath(photo.id), {force: true});
      return true;
    } catch (err) {
      setErrors(toFieldErrors(err));
      toast({body: errorMessage(err), type: 'error'});
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Review: save, then open the next photo of the gallery; after the last one, the gallery itself.
  saveAndNext.current = () => {
    if (saving) return;
    void save({}, {stay: false}).then((ok) => {
      if (ok) navigate(following ? reviewPath(following.id) : `/galleries/${review}`, {force: true});
    });
  };

  // What the address would be if it followed the title as saved.
  const titleAddress = saved ? slugify(saved.title.en) : '';
  const addressDiffers = Boolean(saved && titleAddress && titleAddress !== saved.id);
  const changeAddress = async () => {
    setConfirmAddress(false);
    try {
      const photo = await api.changeAddress(id);
      toast({body: `The address is now /photos/${photo.id}/. The old one redirects to it.`});
      navigate(editorPath(photo.id), {force: true});
    } catch (err) {
      toast({body: errorMessage(err), type: 'error'});
    }
  };

  const replace = async (picked: File | File[] | null) => {
    const file = Array.isArray(picked) ? picked[0] : picked;
    if (!file) return;
    setReplacing(true);
    try {
      const photo = await api.replaceImage(id, file);
      // Keep unsaved text edits; only the image-owned fields change.
      setDraft({...draft, file: photo.file, image: photo.image, exif: photo.exif});
      setSaved(saved ? {...saved, file: photo.file, image: photo.image, exif: photo.exif} : photo);
      setBust((n) => n + 1);
      toast({body: 'Image replaced and resized.'});
    } catch (err) {
      toast({body: errorMessage(err), type: 'error'});
    } finally {
      setReplacing(false);
    }
  };

  const remove = async () => {
    try {
      await api.deletePhoto(id);
      toast({body: `Deleted "${draft.title.en}".`});
      navigate('/photos', {force: true});
    } catch (err) {
      setConfirmDelete(false);
      toast({body: errorMessage(err), type: 'error'});
    }
  };

  // The two parts of the camera details, each with its own switch.
  const gear = [draft.exif?.camera, draft.exif?.lens].filter(Boolean) as string[];
  const settings = [draft.exif?.focalLength, draft.exif?.aperture, draft.exif?.shutter, draft.exif?.iso ? `ISO ${draft.exif.iso}` : null].filter(Boolean) as string[];
  const hasGear = gear.length > 0;
  const hasSettings = settings.length > 0;
  const exif = draft.exif ? [draft.exif.camera, draft.exif.lens, draft.exif.focalLength, draft.exif.aperture, draft.exif.shutter, draft.exif.iso ? `ISO ${draft.exif.iso}` : null].filter(Boolean) : [];

  return (
    <Page
      title={saved?.title.en ?? 'Photo'}
      description={
        <>
          <Link href="#/photos">Photos</Link> / {id}
        </>
      }
      actions={
        <>
          <Text type="supporting" color="secondary" aria-live="polite">
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </Text>
          {!draft.published && !review ? <Button label="Save & publish" onClick={() => void save({published: true})} isDisabled={saving} /> : null}
          <Button label="Save" variant={review ? 'secondary' : 'primary'} onClick={() => void save()} isLoading={saving} />
          {review ? <Button label={following ? 'Save and next' : 'Save and finish'} variant="primary" onClick={() => saveAndNext.current()} isDisabled={saving} /> : null}
        </>
      }
    >
      {review && reviewGallery.data ? (
        <Card padding={4}>
          <VStack gap={3}>
            <HStack hAlign="between" vAlign="center" wrap="wrap" gap={3}>
              <Text weight="medium" aria-live="polite">
                Reviewing <Link href={`#/galleries/${review}`}>{reviewGallery.data.title.en}</Link>
                {at >= 0 ? ` · photo ${at + 1} of ${sequence.length}` : ''}
              </Text>
              <HStack gap={2} vAlign="center">
                <Text type="supporting" color="secondary">
                  Ctrl or ⌘ + Enter saves and moves on
                </Text>
                <Button label="Previous" variant="secondary" size="sm" onClick={() => previous && navigate(reviewPath(previous.id))} isDisabled={!previous} />
                <Button label="Skip" variant="secondary" size="sm" onClick={() => following && navigate(reviewPath(following.id))} isDisabled={!following} />
              </HStack>
            </HStack>
            <ul className="review-strip" aria-label="Photos in this gallery">
              {sequence.map((p, i) => (
                <li key={p.id}>
                  <a href={`#${reviewPath(p.id)}`} aria-current={p.id === id ? 'true' : undefined} aria-label={`${i + 1}. ${p.title.en}${p.published ? '' : ' (hidden)'}`} data-hidden={!p.published || undefined}>
                    <img className="thumb thumb-square" src={thumbUrl(p)} alt="" width={56} height={56} loading="lazy" />
                  </a>
                </li>
              ))}
            </ul>
          </VStack>
        </Card>
      ) : null}
      {!draft.published ? <Banner status="warning" title="Hidden" description="This photo is not shown on the site until you publish it." collapsible={false} /> : null}

      <div className="editor-columns">
        <VStack gap={4} className="sticky">
          <Card padding={4}>
            <VStack gap={3}>
              <img className="preview" src={`${thumbUrl(draft, 1280)}?v=${bust}`} alt={draft.title.en} width={draft.image.width} height={draft.image.height} style={{backgroundColor: draft.image.dominant}} />
              <Text type="supporting" color="secondary">
                {draft.image.width} × {draft.image.height} px · {draft.file}
              </Text>
              {exif.length > 0 ? (
                <Text type="supporting" color="secondary">
                  {exif.join(' · ')}
                </Text>
              ) : (
                <Text type="supporting" color="secondary">
                  No camera data in this file.
                </Text>
              )}
            </VStack>
          </Card>
          <Card padding={4}>
            <VStack gap={3}>
              <FileInput label="Replace image" description="Keeps all details; every size is regenerated." accept="image/jpeg,image/png,image/webp,image/tiff,image/avif" value={null} onChange={(f) => void replace(f)} isLoading={replacing} isDisabled={replacing} placeholder="Choose a new file" />
              <HStack>
                <Button label="Delete photo" variant="destructive" size="sm" onClick={() => setConfirmDelete(true)} />
              </HStack>
            </VStack>
          </Card>
        </VStack>

        <VStack gap={4}>
          <Card padding={6}>
            <VStack gap={4}>
              <GroupTitle title="Text" hint="Polish is optional; the site shows English where Polish is empty." />
              <LocalizedField label="Title" path="title" value={draft.title} onChange={(title) => set({title})} errors={errors} isRequired />
              <LocalizedField label="Description" path="description" value={draft.description} onChange={(description) => set({description})} errors={errors} multiline />
              <VStack gap={2}>
                <Text weight="medium">Address</Text>
                <Text type="supporting" color="secondary">
                  <code className="id">/photos/{id}/</code>{' '}
                  {draft.published
                    ? 'Fixed while the photo is published, so links to it keep working.'
                    : 'Follows the English title each time you save, until the photo is published.'}
                </Text>
                {draft.published && addressDiffers ? (
                  <HStack gap={3} vAlign="center" wrap="wrap">
                    <Button label={`Change address to /photos/${titleAddress}/`} variant="secondary" size="sm" onClick={() => setConfirmAddress(true)} isDisabled={dirty || saving} />
                    {dirty ? (
                      <Text type="supporting" color="secondary">
                        Save your changes first.
                      </Text>
                    ) : null}
                  </HStack>
                ) : null}
                {draft.aliases.length > 0 ? (
                  <Text type="supporting" color="secondary">
                    Earlier addresses that redirect here: {draft.aliases.map((a) => `/photos/${a}/`).join(', ')}
                  </Text>
                ) : null}
              </VStack>
            </VStack>
          </Card>

          <Card padding={6}>
            <VStack gap={4}>
              <GroupTitle title="Categories" hint="Pick existing values or type a new one and press Enter. New values show up in the site filters automatically." />
              <TokenField label="Photography type" options={facets.data?.types ?? []} value={draft.types} onChange={(types) => set({types})} canCreate htmlName="types" status={fieldStatus(errors, 'types')} description="One photo can have several, e.g. Landscape and Travel." />
              <Grid columns={{minWidth: 220}} gap={3}>
                <TokenField label="Country" options={facets.data?.countries ?? []} value={draft.country ? [draft.country] : []} onChange={(ids) => set({country: ids.at(-1)})} canCreate max={1} htmlName="country" status={fieldStatus(errors, 'country')} />
                <TextInput label="Region or place" value={draft.region ?? ''} onChange={(v) => set({region: v || undefined})} placeholder="e.g. Dolomites" htmlName="region" status={fieldStatus(errors, 'region')} />
              </Grid>
              <TokenField label="Tags" options={facets.data?.tags ?? []} value={draft.tags} onChange={(tags) => set({tags})} canCreate htmlName="tags" status={fieldStatus(errors, 'tags')} />
              <Grid columns={{minWidth: 220}} gap={3} align="end">
                <TextInput
                  label="Date taken"
                  isOptional
                  description="Decides the photo's place in “newest first”. Read from the file on upload."
                  value={(draft.takenAt ?? '').slice(0, 10)}
                  placeholder="YYYY-MM-DD"
                  htmlName="takenAt"
                  onChange={(v) => {
                    const date = v.trim();
                    // Keep the stored time of day when the date itself is unchanged.
                    const takenAt = !date ? undefined : saved?.takenAt?.startsWith(date) ? saved.takenAt : date;
                    // Only a complete date sets the year, not one still being typed.
                    const y = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Number(date.slice(0, 4)) : undefined;
                    if (y) setYear(String(y));
                    set(y ? {takenAt, year: y} : {takenAt});
                  }}
                  status={fieldStatus(errors, 'takenAt')}
                />
                <TextInput
                  label="Year"
                  isOptional
                  value={year}
                  inputMode="numeric"
                  placeholder="e.g. 2024"
                  isDisabled={Boolean(draft.takenAt)}
                  description={draft.takenAt ? 'Follows the date taken.' : 'Enough on its own when the exact date is not known.'}
                  htmlName="year"
                  onChange={(v) => {
                    const digits = v.replace(/\D/g, '').slice(0, 4);
                    setYear(digits);
                    set({year: digits ? Number(digits) : undefined});
                  }}
                  status={fieldStatus(errors, 'year')}
                />
                <SegmentedControl label="Colour" value={draft.color} onChange={(v) => set({color: v as Photo['color']})} layout="fill">
                  <SegmentedControlItem value="color" label="Colour" />
                  <SegmentedControlItem value="bw" label="Black & white" />
                </SegmentedControl>
              </Grid>
            </VStack>
          </Card>

          <Card padding={6}>
            <VStack gap={4}>
              <GroupTitle title="Visibility" />
              <Switch label="Favourite" description="Favourites are what visitors see first on the Photos page." value={draft.favorite} onChange={(favorite) => set({favorite})} htmlName="favorite" />
              <Switch label="Published" description="Turn off to keep the photo in the back panel only." value={draft.published} onChange={(published) => set({published})} htmlName="published" />
              <Switch
                label="Show camera and lens"
                description={hasGear ? `From the file: ${gear.join(' · ')}` : 'This photo\'s file does not name a camera or lens, so there is nothing to show.'}
                value={draft.showCamera}
                onChange={(showCamera) => set({showCamera})}
                htmlName="showCamera"
              />
              <Switch
                label="Show exposure settings"
                description={hasSettings ? `From the file: ${settings.join(' · ')}` : 'This photo\'s file has no exposure settings, so there is nothing to show.'}
                value={draft.showSettings}
                onChange={(showSettings) => set({showSettings})}
                htmlName="showSettings"
              />
              <Switch label="Available as a print" description="Lists the photo on the Prints page and marks it on its own page." value={draft.print} onChange={(print) => set({print})} htmlName="print" />
            </VStack>
          </Card>

          <Card padding={6}>
            <VStack gap={4}>
              <GroupTitle title="Credit" hint="Only needed for photos that are not your own." />
              <Grid columns={{minWidth: 220}} gap={3}>
                <TextInput label="Author" value={draft.credit?.author ?? ''} onChange={(v) => setCredit('author', v)} htmlName="credit.author" />
                <TextInput label="Licence" value={draft.credit?.license ?? ''} onChange={(v) => setCredit('license', v)} placeholder="e.g. CC BY-SA 4.0" htmlName="credit.license" />
              </Grid>
              <TextInput label="Source link" type="url" value={draft.credit?.source ?? ''} onChange={(v) => setCredit('source', v)} htmlName="credit.source" />
            </VStack>
          </Card>
        </VStack>
      </div>

      <AlertDialog
        isOpen={confirmAddress}
        onOpenChange={setConfirmAddress}
        title="Change this photo's address?"
        description={`It moves from /photos/${id}/ to /photos/${titleAddress}/. The old address keeps working: it redirects to the new one after the next site build.`}
        actionLabel="Change address"
        onAction={() => void changeAddress()}
      />
      <AlertDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this photo?"
        description={`"${draft.title.en}", its original file and all resized versions will be removed, and it will be taken out of any gallery. This cannot be undone from the back panel.`}
        actionLabel="Delete photo"
        onAction={() => void remove()}
      />
    </Page>
  );
}
