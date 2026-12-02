import {useRef, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {FileInput} from '@astryxdesign/core/FileInput';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Text} from '@astryxdesign/core/Text';
import type {Photo} from '@portfolio/content';
import {api, errorMessage} from '../api.ts';
import {navigate} from '../router.ts';
import {GroupTitle, Page, thumbUrl} from '../ui.tsx';

interface Job {
  key: string;
  name: string;
  size: number;
  state: 'waiting' | 'working' | 'done' | 'failed';
  photo?: Photo;
  error?: string;
}

const mb = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export function Upload() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const counter = useRef(0);

  const patch = (key: string, change: Partial<Job>) => setJobs((list) => list.map((j) => (j.key === key ? {...j, ...change} : j)));

  const start = async (picked: File | File[] | null) => {
    const files = picked ? (Array.isArray(picked) ? picked : [picked]) : [];
    if (files.length === 0) return;
    const batch = files.map((file) => ({file, job: {key: `u${counter.current++}`, name: file.name, size: file.size, state: 'waiting'} satisfies Job}));
    setJobs((list) => [...list, ...batch.map((b) => b.job)]);
    setBusy(true);
    const created: Photo[] = [];
    // One at a time: resizing is CPU-heavy and order stays predictable.
    for (const {file, job} of batch) {
      patch(job.key, {state: 'working'});
      try {
        const photo = await api.uploadPhoto(file);
        created.push(photo);
        patch(job.key, {state: 'done', photo});
      } catch (err) {
        patch(job.key, {state: 'failed', error: errorMessage(err)});
      }
    }
    setBusy(false);
    // A single successful upload goes straight to its editor.
    if (files.length === 1 && created.length === 1) navigate(`/photos/${created[0]!.id}`);
  };

  const done = jobs.filter((j) => j.state === 'done').length;
  const failed = jobs.filter((j) => j.state === 'failed').length;

  return (
    <Page title="Upload" description="Originals are kept untouched. Each photo is resized into web sizes and stays hidden until you publish it.">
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
            onChange={(files) => void start(files)}
            isDisabled={busy}
          />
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
