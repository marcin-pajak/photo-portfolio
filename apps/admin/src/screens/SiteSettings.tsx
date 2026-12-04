import {useEffect, useMemo, useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {VStack} from '@astryxdesign/core/Layout';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useToast} from '@astryxdesign/core/Toast';
import type {Photo, Site} from '@portfolio/content';
import {api, errorMessage, toFieldErrors, type FieldErrors} from '../api.ts';
import {useDirty} from '../router.ts';
import {GroupTitle, LocalizedField, Page, PhotoList, fieldStatus, useLoad} from '../ui.tsx';

export function SiteSettings() {
  const toast = useToast();
  const loaded = useLoad(() => api.site(), []);
  const photos = useLoad(() => api.photos(), []);
  const [draft, setDraft] = useState<Site>();
  const [saved, setSaved] = useState<Site>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loaded.data) return;
    setDraft(loaded.data);
    setSaved(loaded.data);
  }, [loaded.data]);

  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
  useDirty(dirty);
  const published = useMemo<Photo[]>(() => (photos.data ?? []).filter((p) => p.published), [photos.data]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const result = await api.saveSite(draft);
      setDraft(result);
      setSaved(result);
      setErrors({});
      toast({body: 'Site settings saved.'});
    } catch (err) {
      setErrors(toFieldErrors(err));
      toast({body: errorMessage(err), type: 'error'});
    } finally {
      setSaving(false);
    }
  };

  if (!draft) {
    return (
      <Page title="Site">
        {loaded.error ? <Banner status="error" title="Could not load settings" description={loaded.error} /> : <Spinner label="Loading settings" />}
      </Page>
    );
  }

  const set = (change: Partial<Site>) => setDraft({...draft, ...change});
  const setHome = (change: Partial<Site['home']>) => set({home: {...draft.home, ...change}});
  const setAbout = (change: Partial<Site['about']>) => set({about: {...draft.about, ...change}});
  const setContact = (key: 'email' | 'instagram' | 'fivehundredpx', value: string) => set({contact: {...draft.contact, [key]: value || undefined}});

  return (
    <Page
      title="Site"
      description="Name, home page and About page. Changes appear on the site after its next build."
      actions={
        <>
          <Text type="supporting" color="secondary" aria-live="polite">
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </Text>
          <Button label="Save settings" variant="primary" onClick={() => void save()} isLoading={saving} />
        </>
      }
    >
      <Card padding={6}>
        <VStack gap={4}>
          <GroupTitle title="Identity" />
          <Grid columns={{minWidth: 240}} gap={3}>
            <TextInput label="Site name" description="Shown as the logo and in page titles." value={draft.name} onChange={(name) => set({name})} isRequired status={fieldStatus(errors, 'name')} htmlName="name" />
            <TextInput label="Public address" description="Used for canonical links and the sitemap." type="url" value={draft.url} onChange={(url) => set({url})} status={fieldStatus(errors, 'url')} htmlName="url" />
          </Grid>
          <LocalizedField label="Tagline" path="tagline" value={draft.tagline} onChange={(tagline) => set({tagline})} errors={errors} />
        </VStack>
      </Card>

      <Card padding={6}>
        <VStack gap={4}>
          <GroupTitle title="Home page" hint="One large photo with a handwritten quote drawn over it." />
          <PhotoList label="Home photo" photos={published} value={draft.home.photo ? [draft.home.photo] : []} onChange={(ids) => setHome({photo: ids[0]})} />
          <LocalizedField label="Quote" path="home.quote" value={draft.home.quote} onChange={(quote) => setHome({quote})} errors={errors} multiline rows={2} />
          <TextInput label="Quote author" value={draft.home.quoteAuthor} onChange={(quoteAuthor) => setHome({quoteAuthor})} width={320} htmlName="home.quoteAuthor" status={fieldStatus(errors, 'home.quoteAuthor')} />
        </VStack>
      </Card>

      <Card padding={6}>
        <VStack gap={4}>
          <GroupTitle title="About page" hint="Blank lines separate paragraphs." />
          <PhotoList
            label="About photo"
            hint="A hidden photo can be used: it then shows on the About page only, not in Photos. Handy for a portrait."
            photos={photos.data ?? []}
            value={draft.about.photo ? [draft.about.photo] : []}
            onChange={(ids) => setAbout({photo: ids[0]})}
          />
          <LocalizedField label="Heading" path="about.heading" value={draft.about.heading} onChange={(heading) => setAbout({heading})} errors={errors} />
          <LocalizedField label="Text" path="about.body" value={draft.about.body} onChange={(body) => setAbout({body})} errors={errors} multiline rows={8} />
        </VStack>
      </Card>

      <Card padding={6}>
        <VStack gap={4}>
          <GroupTitle title="Contact" />
          <Grid columns={{minWidth: 240}} gap={3}>
            <TextInput label="Email" type="email" isOptional value={draft.contact.email ?? ''} onChange={(v) => setContact('email', v)} htmlName="contact.email" />
            <TextInput label="Instagram" isOptional placeholder="@handle or link" value={draft.contact.instagram ?? ''} onChange={(v) => setContact('instagram', v)} htmlName="contact.instagram" />
            <TextInput label="500px" isOptional placeholder="user name or link" value={draft.contact.fivehundredpx ?? ''} onChange={(v) => setContact('fivehundredpx', v)} htmlName="contact.fivehundredpx" />
          </Grid>
        </VStack>
      </Card>
    </Page>
  );
}
