import {AppShell} from '@astryxdesign/core/AppShell';
import {Banner} from '@astryxdesign/core/Banner';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {ToastViewport} from '@astryxdesign/core/Toast';
import {api} from './api.ts';
import {useRoute} from './router.ts';
import {Categories} from './screens/Categories.tsx';
import {Galleries} from './screens/Galleries.tsx';
import {GalleryEditor} from './screens/GalleryEditor.tsx';
import {PhotoEditor} from './screens/PhotoEditor.tsx';
import {Photos} from './screens/Photos.tsx';
import {SiteSettings} from './screens/SiteSettings.tsx';
import {Upload} from './screens/Upload.tsx';
import {GalleryIcon, PhotoIcon, SiteIcon, TagIcon, UploadIcon, useLoad} from './ui.tsx';

const NAV = [
  {id: 'photos', label: 'Photos', Icon: PhotoIcon},
  {id: 'upload', label: 'Upload', Icon: UploadIcon},
  {id: 'galleries', label: 'Galleries', Icon: GalleryIcon},
  {id: 'categories', label: 'Categories', Icon: TagIcon},
  {id: 'site', label: 'Site', Icon: SiteIcon},
] as const;

export function App() {
  const route = useRoute();
  const section = route[0] ?? 'photos';
  const site = useLoad(() => api.site(), [section === 'site']);

  let screen;
  if (section === 'photos' && route[1]) screen = <PhotoEditor key={route[1]} id={route[1]} />;
  else if (section === 'photos') screen = <Photos />;
  else if (section === 'upload') screen = <Upload />;
  // Stepping through a gallery's photos: the photo editor, with the gallery as its context.
  else if (section === 'galleries' && route[1] && route[2] === 'review' && route[3]) screen = <PhotoEditor key={route[3]} id={route[3]} review={route[1]} />;
  else if (section === 'galleries' && route[1]) screen = <GalleryEditor key={route[1]} slug={route[1] === 'new' ? undefined : route[1]} />;
  else if (section === 'galleries') screen = <Galleries />;
  else if (section === 'categories') screen = <Categories />;
  else if (section === 'site') screen = <SiteSettings />;
  else screen = <Photos />;

  return (
    <ToastViewport position="bottomEnd">
      <AppShell
        variant="surface"
        sideNav={
          <SideNav header={<SideNavHeading heading={site.data?.name ?? 'Portfolio'} subheading="Back panel · local only" />}>
            <SideNavSection title="Content" isHeaderHidden>
              {NAV.map(({id, label, Icon}) => (
                <SideNavItem key={id} label={label} href={`#/${id}`} isSelected={section === id} icon={<Icon className="nav-icon" />} />
              ))}
            </SideNavSection>
          </SideNav>
        }
      >
        {site.error ? <Banner status="error" title="The back panel server is not answering" description={site.error} container="section" /> : null}
        {screen}
      </AppShell>
    </ToastViewport>
  );
}
