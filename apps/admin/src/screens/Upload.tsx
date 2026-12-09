import {useEffect, useMemo, useRef, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {FileInput} from '@astryxdesign/core/FileInput';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Selector} from '@astryxdesign/core/Selector';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {slugify, type Photo} from '@portfolio/content';
import {api, errorMessage, type UploadDefaults} from '../api.ts';
import {navigate} from '../router.ts';
import {GroupTitle, Page, TokenField, thumbUrl, useLoad} from '../ui.tsx';

interface Job {
  key: string;
  name: string;
  size: number;
  state: 'waiting' | 'working' | 'done' | 'failed';
  photo?: Photo;
  error?: string;
}

const mb = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

const IMAGE_NAME = /\.(jpe?g|png|webp|tiff?|avif|heic|heif)$/i;
const NO_GALLERY = '-none';
const NEW_GALLERY = '+new';
/** File-name order, with numbers compared as numbers (IMG_9 before IMG_10): the order photos are numbered in. */
const byName = (a: File, b: File) => a.name.localeCompare(b.name, 'en', {numeric: true, sensitivity: 'base'});

/** Every image file inside a dropped folder, however deep. */
async function filesInFolder(dir: FileSystemDirectoryEntry): Promise<File[]> {
  const reader = dir.createReader();
  const entries: FileSystemEntry[] = [];
  // readEntries hands the folder over in chunks; an empty chunk ends it.
  for (;;) {
    const chunk = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (chunk.length === 0) break;
    entries.push(...chunk);
  }
  const files: File[] = [];
  for (const entry of entries) {
    if (entry.isDirectory) files.push(...(await filesInFolder(entry as FileSystemDirectoryEntry)));
    else if (IMAGE_NAME.test(entry.name)) files.push(await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)));
  }
  return files;
}

export function Upload() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const counter = useRef(0);
  const galleries = useLoad(() => api.galleries(), []);
  const facets = useLoad(() => api.facets(), []);
  // Where the photos go: no gallery, a new one (named below) or an existing one (its address).
  const [target, setTarget] = useState(NO_GALLERY);
  const [newTitle, setNewTitle] = useState('');
  // Details shared by every photo of this upload; each can be changed per photo afterwards.
  const [defaults, setDefaults] = useState<UploadDefaults>({});
  // Photos chosen for a gallery wait here until "Upload" is pressed.
  const [staged, setStaged] = useState<File[]>([]);
  const [problem, setProblem] = useState('');
  const [finished, setFinished] = useState<string>();
  const folderInput = useRef<HTMLInputElement>(null);

  const patch = (key: string, change: Partial<Job>) => setJobs((list) => list.map((j) => (j.key === key ? {...j, ...change} : j)));
  const newSlug = slugify(newTitle);
  const existing = useMemo(() => galleries.data ?? [], [galleries.data]);
  const sharedDefaults = (): UploadDefaults => ({
    ...(defaults.types?.length ? {types: defaults.types} : {}),
    ...(defaults.country ? {country: defaults.country} : {}),
    ...(defaults.tags?.length ? {tags: defaults.tags} : {}),
  });

  const start = async (files: File[], gallery?: string) => {
    if (files.length === 0) return;
    const batch = files.map((file) => ({file, job: {key: `u${counter.current++}`, name: file.name, size: file.size, state: 'waiting'} satisfies Job}));
    setJobs((list) => [...list, ...batch.map((b) => b.job)]);
    setBusy(true);
    const created: Photo[] = [];
    // One at a time: resizing is CPU-heavy and order stays predictable.
    for (const {file, job} of batch) {
      patch(job.key, {state: 'working'});
      try {
        const photo = await api.uploadPhoto(file, {gallery, defaults: sharedDefaults()});
        created.push(photo);
        patch(job.key, {state: 'done', photo});
      } catch (err) {
        patch(job.key, {state: 'failed', error: errorMessage(err)});
      }
    }
    setBusy(false);
    // A single successful upload outside a gallery goes straight to its editor.
    if (!gallery && files.length === 1 && created.length === 1) navigate(`/photos/${created[0]!.id}`);
  };

  /** A folder was dropped or chosen: its name suggests the gallery, its images wait for "Upload". */
  const takeFolder = (name: string, files: File[]) => {
    setProblem(files.length === 0 ? `No photos found in "${name}".` : '');
    setFinished(undefined);
    const match = existing.find((g) => g.slug === slugify(name));
    if (match) setTarget(match.slug);
    else {
      setTarget(NEW_GALLERY);
      setNewTitle(name.trim());
    }
    setStaged([...files].sort(byName));
  };

  // A folder can be dropped anywhere on this screen.
  const takeFolderRef = useRef(takeFolder);
  takeFolderRef.current = takeFolder;
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      const entries = [...(e.dataTransfer?.items ?? [])].map((item) => item.webkitGetAsEntry?.());
      const dir = entries.find((entry) => entry?.isDirectory) as FileSystemDirectoryEntry | undefined;
      if (!dir) return; // loose files: the drop zone below takes them
      e.preventDefault();
      e.stopPropagation();
      void filesInFolder(dir).then((files) => takeFolderRef.current(dir.name, files));
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop, true);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop, true);
    };
  }, []);

  const picked = (value: File | File[] | null) => {
    const files = (value ? (Array.isArray(value) ? value : [value]) : []).sort(byName);
    if (target === NO_GALLERY) void start(files);
    else {
      setFinished(undefined);
      setStaged((list) => [...list, ...files]);
    }
  };

  /** Creates the gallery if it is new, then uploads the waiting photos into it. */
  const uploadIntoGallery = async () => {
    setProblem('');
    let slug = target;
    if (target === NEW_GALLERY) {
      try {
        const order = existing.reduce((max, g) => Math.max(max, g.order), -1) + 1;
        // Hidden until it is confirmed: nothing shows on the site half-done.
        const made = await api.createGallery({slug: newSlug, title: {en: newTitle.trim()}, published: false, order});
        slug = made.slug;
        galleries.reload();
        setTarget(slug);
      } catch (err) {
        setProblem(errorMessage(err));
        return;
      }
    }
    const files = staged;
    setStaged([]);
    await start(files, slug);
    facets.reload();
    setFinished(slug);
  };

  const options = [
    {value: NO_GALLERY, label: 'No gallery'},
    {value: NEW_GALLERY, label: 'New gallery…'},
    ...existing.map((g) => ({value: g.slug, label: g.published ? g.title.en : `${g.title.en} (hidden)`})),
  ];
  const galleryName = target === NEW_GALLERY ? newTitle.trim() : existing.find((g) => g.slug === target)?.title.en;
  const namedAfter = target === NEW_GALLERY ? newSlug : target;
  const canUpload = !busy && staged.length > 0 && (target !== NEW_GALLERY || newSlug.length > 0);

  const done = jobs.filter((j) => j.state === 'done').length;
  const failed = jobs.filter((j) => j.state === 'failed').length;

  return (
    <Page title="Upload" description="Each photo is resized into web sizes and stays hidden until you publish it. The file kept is no larger than the site shows (2560 px) and does not keep the camera's own data, such as serial numbers.">
      <Card padding={6}>
        <VStack gap={4}>
          <GroupTitle
            title="Into a gallery"
            hint="Optional. Drop a whole folder anywhere on this screen and its name becomes the gallery. Photos are renamed after the gallery and numbered, and are added to it."
          />
          <HStack gap={3} vAlign="end" wrap="wrap">
            <Selector label="Gallery" options={options} value={target} onChange={(v) => setTarget(v ?? NO_GALLERY)} width={280} />
            {target === NEW_GALLERY ? (
              <TextInput
                label="New gallery title"
                value={newTitle}
                onChange={setNewTitle}
                htmlName="gallery.title"
                description={newSlug ? `Photos will be named ${newSlug}-1, ${newSlug}-2, …` : 'You can change it later.'}
              />
            ) : null}
            <Button label="Choose a folder" variant="secondary" onClick={() => folderInput.current?.click()} isDisabled={busy} />
          </HStack>
          <input
            ref={folderInput}
            type="file"
            hidden
            multiple
            aria-label="Folder to upload"
            {...({webkitdirectory: ''} as object)}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])].filter((f) => IMAGE_NAME.test(f.name));
              const name = (e.target.files?.[0]?.webkitRelativePath ?? '').split('/')[0] ?? '';
              e.target.value = '';
              if (name) takeFolder(name, files);
            }}
          />
          <GroupTitle title="Shared details" hint="Applied to every photo of this upload. Change the exceptions per photo afterwards." />
          <TokenField label="Photography type" options={facets.data?.types ?? []} value={defaults.types ?? []} onChange={(types) => setDefaults((d) => ({...d, types}))} canCreate htmlName="defaults.types" />
          <TokenField label="Country" options={facets.data?.countries ?? []} value={defaults.country ? [defaults.country] : []} onChange={(ids) => setDefaults((d) => ({...d, country: ids.at(-1)}))} canCreate max={1} htmlName="defaults.country" />
          <TokenField label="Tags" options={facets.data?.tags ?? []} value={defaults.tags ?? []} onChange={(tags) => setDefaults((d) => ({...d, tags}))} canCreate htmlName="defaults.tags" />
        </VStack>
      </Card>

      <Card padding={6}>
        <VStack gap={4}>
          <FileInput
            label="Photos to upload"
            description="JPEG, PNG, WebP, TIFF or AVIF, up to 80 MB each."
            mode="dropzone"
            isMultiple
            accept="image/jpeg,image/png,image/webp,image/tiff,image/avif"
            placeholder="Drop photos here or choose files"
            value={null}
            onChange={picked}
            isDisabled={busy}
          />
          {problem ? <Banner status="error" title="Could not upload" description={problem} /> : null}
          {target !== NO_GALLERY && (staged.length > 0 || finished) ? (
            <HStack gap={3} vAlign="center" wrap="wrap" aria-live="polite">
              {staged.length > 0 ? (
                <>
                  <Text>
                    {staged.length} {staged.length === 1 ? 'photo' : 'photos'} ready{namedAfter ? `, to be named ${namedAfter}-…` : ''}.
                  </Text>
                  <Button
                    label={`Upload ${staged.length} ${staged.length === 1 ? 'photo' : 'photos'}${galleryName ? ` into ${galleryName}` : ''}`}
                    variant="primary"
                    onClick={() => void uploadIntoGallery()}
                    isDisabled={!canUpload}
                  />
                  <Button label="Clear" variant="ghost" onClick={() => setStaged([])} isDisabled={busy} />
                </>
              ) : null}
              {finished && !busy && staged.length === 0 ? <Button label="Open gallery" variant="primary" onClick={() => navigate(`/galleries/${finished}`)} /> : null}
            </HStack>
          ) : null}
        </VStack>
      </Card>

      {jobs.length > 0 ? (
        <Card padding={6}>
          <VStack gap={4}>
            <HStack hAlign="between" vAlign="center" wrap="wrap" gap={3}>
              <GroupTitle title="This session" hint={`${done} uploaded${failed ? ` · ${failed} failed` : ''}${busy ? ' · working…' : ''}`} />
              {!busy && done > 0 ? <Button label="Go to photos" onClick={() => navigate('/photos')} /> : null}
            </HStack>
            <VStack gap={2} as="ul" aria-live="polite" style={{listStyle: 'none', margin: 0, padding: 0}}>
              {jobs.map((job) => (
                <HStack key={job.key} as="li" gap={3} vAlign="center" hAlign="between" data-state={job.state}>
                  <HStack gap={3} vAlign="center">
                    {job.photo ? (
                      <img src={thumbUrl(job.photo)} alt="" width={56} height={56} className="thumb" style={{width: 56, height: 56}} />
                    ) : (
                      <HStack width={56} height={56} hAlign="center" vAlign="center">
                        {job.state === 'working' ? <Spinner size="sm" aria-label={`Processing ${job.name}`} /> : null}
                      </HStack>
                    )}
                    <VStack gap={0.5}>
                      <Text weight="medium">{job.name}</Text>
                      <Text type="supporting" color="secondary">
                        {job.state === 'failed' ? job.error : job.state === 'working' ? 'Resizing and analysing…' : job.state === 'waiting' ? 'Waiting' : `${job.photo!.image.width} × ${job.photo!.image.height} · ${mb(job.size)}`}
                      </Text>
                    </VStack>
                  </HStack>
                  <HStack gap={3} vAlign="center">
                    {job.state === 'done' ? <Badge label="Uploaded" variant="success" /> : null}
                    {job.state === 'failed' ? <Badge label="Failed" variant="error" /> : null}
                    {job.photo ? <Link href={`#/photos/${job.photo.id}`}>Edit details</Link> : null}
                  </HStack>
                </HStack>
              ))}
            </VStack>
          </VStack>
        </Card>
      ) : null}
    </Page>
  );
}
