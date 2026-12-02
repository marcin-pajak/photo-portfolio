import {useEffect, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useToast} from '@astryxdesign/core/Toast';
import {humanize, type Taxonomy, type TaxonomyKind} from '@portfolio/content';
import {api, errorMessage, toFieldErrors, type FieldErrors} from '../api.ts';
import {useDirty} from '../router.ts';
import {Page, fieldStatus, useLoad} from '../ui.tsx';

const KINDS: {kind: TaxonomyKind; label: string; one: string}[] = [
  {kind: 'types', label: 'Photography types', one: 'type'},
  {kind: 'countries', label: 'Countries', one: 'country'},
  {kind: 'tags', label: 'Tags', one: 'tag'},
];

export function Categories() {
  const toast = useToast();
  const loaded = useLoad(() => api.taxonomy(), []);
  const facets = useLoad(() => api.facets(), []);
  const [kind, setKind] = useState<TaxonomyKind>('types');
  const [draft, setDraft] = useState<Taxonomy>();
  const [saved, setSaved] = useState<Taxonomy>();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loaded.data) return;
    setDraft(loaded.data);
    setSaved(loaded.data);
  }, [loaded.data]);

  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
  useDirty(dirty);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const result = await api.saveTaxonomy(draft);
      setDraft(result);
      setSaved(result);
      setErrors({});
      facets.reload();
      toast({body: 'Category labels saved.'});
    } catch (err) {
      setErrors(toFieldErrors(err));
      toast({body: errorMessage(err), type: 'error'});
    } finally {
      setSaving(false);
    }
  };

  const counts = new Map((facets.data?.[kind] ?? []).map((o) => [o.id, o.count]));
  const ids = draft ? Object.keys(draft[kind]).sort() : [];
  const meta = KINDS.find((k) => k.kind === kind)!;

  const setLabel = (id: string, lang: 'en' | 'pl', text: string) => {
    if (!draft) return;
    const current = draft[kind][id] ?? {en: ''};
    const next = {...current, [lang]: text};
    setDraft({...draft, [kind]: {...draft[kind], [id]: next.pl ? {en: next.en, pl: next.pl} : {en: next.en}}});
  };
  const removeUnused = (id: string) => {
    if (!draft) return;
    const {[id]: _gone, ...rest} = draft[kind];
    setDraft({...draft, [kind]: rest});
  };

  return (
    <Page
      title="Categories"
      description="Categories come from your photos: the first photo that uses a new type, country or tag creates it. Here you only set how each one is displayed in English and Polish."
      actions={
        <>
          <Text type="supporting" color="secondary" aria-live="polite">
            {dirty ? 'Unsaved changes' : 'All changes saved'}
          </Text>
          <Button label="Save labels" variant="primary" onClick={() => void save()} isLoading={saving} isDisabled={!draft} />
        </>
      }
    >
      {loaded.error ? <Banner status="error" title="Could not load categories" description={loaded.error} /> : null}
      {!draft && !loaded.error ? <Spinner label="Loading categories" /> : null}
      {draft ? (
        <>
          <HStack>
            <SegmentedControl label="Category kind" value={kind} onChange={(v) => setKind(v as TaxonomyKind)}>
              {KINDS.map((k) => (
                <SegmentedControlItem key={k.kind} value={k.kind} label={`${k.label} (${Object.keys(draft[k.kind]).length})`} />
              ))}
            </SegmentedControl>
          </HStack>
          <Card padding={6}>
            {ids.length === 0 ? (
              <Text color="secondary">No {meta.label.toLowerCase()} yet. Add one by setting it on a photo.</Text>
            ) : (
              <VStack gap={4} as="ul" style={{listStyle: 'none', margin: 0, padding: 0}} aria-label={meta.label}>
                {ids.map((id) => {
                  const used = counts.get(id) ?? 0;
                  const name = draft[kind][id]?.en || humanize(id);
                  return (
                    <li key={id} className="tax-row" data-id={id}>
                      <VStack gap={1}>
                        <code className="id">{id}</code>
                        <HStack>
                          <Badge label={used === 1 ? '1 photo' : `${used} photos`} variant={used ? 'neutral' : 'warning'} />
                        </HStack>
                      </VStack>
                      <TextInput label={`English label for ${id}`} value={draft[kind][id]?.en ?? ''} onChange={(v) => setLabel(id, 'en', v)} status={fieldStatus(errors, `${kind}.${id}.en`)} htmlName={`${kind}.${id}.en`} />
                      <TextInput label={`Polish label for ${id}`} value={draft[kind][id]?.pl ?? ''} onChange={(v) => setLabel(id, 'pl', v)} placeholder={`Same as English (${name})`} status={fieldStatus(errors, `${kind}.${id}.pl`)} htmlName={`${kind}.${id}.pl`} />
                      {used === 0 ? <Button label="Remove" size="sm" variant="ghost" onClick={() => removeUnused(id)} /> : <span />}
                    </li>
                  );
                })}
              </VStack>
            )}
          </Card>
        </>
      ) : null}
    </Page>
  );
}
