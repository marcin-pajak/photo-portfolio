import {expect, test} from '@playwright/test';
import {galleries, photos, site, newest} from './content';

test.describe('home', () => {
  test('shows the hero photo, the quote and the main navigation', async ({page}) => {
    await page.goto('/en/');
    await expect(page).toHaveTitle(new RegExp(site.name));
    await expect(page.getByRole('heading', {level: 1})).toContainText(site.name);
    const hero = page.locator('.hero img');
    await expect(hero).toBeVisible();
    await expect.poll(() => hero.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(page.locator('.quote blockquote')).toHaveText(site.home.quote.en);
    const nav = page.getByRole('navigation', {name: 'Main'});
    for (const name of ['Photos', 'Galleries', 'Prints', 'About']) await expect(nav.getByRole('link', {name})).toBeVisible();
  });

  test('home: the pointer is a pebble over the photo while the photo reacts to it, and a hand over links', async ({page}) => {
    await page.goto('/en/');
    // Each state is set and read in one step in the page, so the effect's own
    // start-up (which sets the same mark whenever it is ready) cannot slip in between.
    const cursorWhen = (ready: boolean) =>
      page.evaluate((on) => {
        const canvas = document.querySelector('.hero__canvas')!;
        if (on) canvas.setAttribute('data-ready', 'true');
        else canvas.removeAttribute('data-ready');
        return getComputedStyle(document.querySelector('.hero')!).cursor;
      }, ready);
    // Before the effect is running (or where it never runs) the pointer is the ordinary one.
    expect(await cursorWhen(false)).toBe('auto');
    expect(await cursorWhen(true)).toMatch(/^url\("data:image\/svg\+xml.*"\) 12 12, auto$/);
    for (const link of await page.locator('.hero a').all()) expect(await link.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer');
    // The header above the photo is not part of it.
    expect(await page.getByRole('navigation', {name: 'Main'}).getByRole('link', {name: 'About'}).evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer');
  });

  test('visitors who prefer reduced motion get no effect and so no pebble pointer', async ({browser}) => {
    const context = await browser.newContext({reducedMotion: 'reduce', baseURL: 'http://127.0.0.1:4399'});
    const page = await context.newPage();
    await page.goto('/en/');
    await page.waitForLoadState('load');
    await page.waitForTimeout(500);
    expect(await page.locator('.hero').evaluate((el) => getComputedStyle(el).cursor)).toBe('auto');
    await context.close();
  });

  test('the name sits in the centre of the header, between the two halves of the navigation', async ({page}) => {
    await page.goto('/en/galleries/');
    const nav = page.getByRole('navigation', {name: 'Main'});
    // Reading order matches the screen: links, name, links.
    expect(await nav.getByRole('link').allInnerTexts()).toEqual(['Photos', 'Galleries', site.name, 'Prints', 'About']);
    const name = (await nav.getByRole('link', {name: site.name}).boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(Math.abs(name.x + name.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(1);
    const left = (await nav.getByRole('link', {name: 'Galleries'}).boundingBox())!;
    const right = (await nav.getByRole('link', {name: 'Prints'}).boundingBox())!;
    expect(left.x + left.width).toBeLessThan(name.x);
    expect(right.x).toBeGreaterThan(name.x + name.width);
    // A pebble separates neighbouring links, but never precedes the first of a pair.
    const marks = await nav.locator('.site-nav__list li').evaluateAll((els) => els.map((el) => getComputedStyle(el, '::before').content !== 'none'));
    expect(marks).toEqual([false, true, false, true]);
  });

  test('the pebble left of the name is one of two stones, picked at random per page load', async ({browser}) => {
    const shapeWith = async (roll: number) => {
      const context = await browser.newContext();
      await context.addInitScript((value) => { Math.random = () => value; }, roll);
      const page = await context.newPage();
      await page.goto('/en/about/');
      const result = {
        flag: await page.locator('html').getAttribute('data-pebble'),
        shape: await page.locator('.wordmark').evaluate((el) => getComputedStyle(el, '::before').clipPath),
      };
      await context.close();
      return result;
    };
    const low = await shapeWith(0.1);
    const high = await shapeWith(0.9);
    expect(low.flag).toBe('a');
    expect(high.flag).toBeNull();
    expect(low.shape).toContain('shape(');
    expect(high.shape).toContain('shape(');
    expect(low.shape).not.toBe(high.shape);
  });

  test('the quote is written stroke by stroke, with a still version for reduced motion', async ({page, browser}) => {
    await page.goto('/en/');
    // Real text for screen readers and search engines; the drawing is decorative.
    await expect(page.locator('.quote blockquote')).toHaveText(site.home.quote.en);
    const ink = page.locator('.quote svg.quote__ink');
    await expect(ink).toBeVisible();
    await expect(ink).toHaveAttribute('aria-hidden', 'true');
    expect(await ink.locator('animate').count()).toBeGreaterThan(10);
    await expect(page.locator('.quote__svg--still')).toBeHidden();
    // No script is involved in the writing.
    expect(await page.locator('.quote script').count()).toBe(0);
    // It is written in about four and a half seconds: not six or seven as before, and not rushed.
    const seconds = await ink.evaluate((svg) => Math.max(...[...svg.querySelectorAll('animate')].map((a) => parseFloat(a.getAttribute('begin') ?? '0') + parseFloat(a.getAttribute('dur') ?? '0'))));
    expect(seconds).toBeGreaterThan(4);
    expect(seconds).toBeLessThan(5.2);
    // The Polish page is written the same way (the typeface has Polish letters).
    await page.goto('/pl/');
    await expect(page.locator('.quote svg.quote__ink')).toBeVisible();

    const calm = await browser.newContext({reducedMotion: 'reduce'});
    const still = await calm.newPage();
    await still.goto('/en/');
    await expect(still.locator('.quote svg.quote__ink')).toBeHidden();
    await expect(still.locator('.quote__svg--still')).toBeVisible();
    await calm.close();
  });

  test('starts the canvas effect on top of the image', async ({page}) => {
    await page.goto('/en/');
    await expect(page.locator('canvas[data-hero-canvas]')).toHaveAttribute('data-ready', 'true', {timeout: 15_000});
  });

  test('leaves the plain image when the visitor prefers reduced motion', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.goto('/en/');
    await expect(page.locator('.hero img')).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.locator('canvas[data-hero-canvas]')).not.toHaveAttribute('data-ready', 'true');
  });
});

test.describe('languages', () => {
  test('root forwards English browsers to /en/', async ({page}) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/en\/$/);
  });

  test('root forwards Polish browsers to /pl/', async ({browser}) => {
    const context = await browser.newContext({locale: 'pl-PL'});
    const page = await context.newPage();
    await page.goto('/');
    await expect(page).toHaveURL(/\/pl\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
    await context.close();
  });

  test('the switch keeps you on the same page in the other language', async ({page}) => {
    await page.goto('/en/galleries/');
    await page.getByRole('link', {name: 'Przełącz na polski'}).click();
    await expect(page).toHaveURL(/\/pl\/galleries\/$/);
    await expect(page.getByRole('heading', {level: 1})).toHaveText('Galerie');
    await page.getByRole('link', {name: 'Switch to English'}).click();
    await expect(page).toHaveURL(/\/en\/galleries\/$/);
  });

  test('content falls back to English when Polish is missing, and uses Polish when present', async ({page}) => {
    const withPl = photos.find((p) => p.title.pl && p.title.pl !== p.title.en)!;
    await page.goto(`/pl/photos/${withPl.id}/`);
    await expect(page.getByRole('heading', {level: 1})).toHaveText(withPl.title.pl!);
  });
});

test.describe('pages', () => {
  test('galleries list every published gallery that has photos', async ({page}) => {
    await page.goto('/en/galleries/');
    await expect(page.locator('.gallery-card')).toHaveCount(galleries.length);
    await page.getByRole('link', {name: galleries[0].title.en, exact: true}).click();
    await expect(page.getByRole('heading', {level: 1})).toHaveText(galleries[0].title.en);
    await expect(page.locator('.masonry__item').first()).toBeVisible();
  });

  test('gallery covers are framed, show the title only, and the frame reacts to hover and focus', async ({page}) => {
    await page.goto('/en/galleries/');
    const card = page.locator('.gallery-card').first();
    const described = galleries.find((g) => g.description?.en);
    if (described) await expect(page.getByText(described.description.en)).toHaveCount(0);
    await expect(card.locator('.organic img')).toBeVisible();
    const sweep = () => card.locator('.organic').evaluate((el) => getComputedStyle(el).getPropertyValue('--frame-sweep').trim());
    expect(await sweep()).toBe('0deg');
    await card.hover();
    await expect.poll(sweep).toBe('360deg');
    await page.mouse.move(0, 0);
    await expect.poll(sweep).toBe('0deg');
    await card.getByRole('link').focus();
    await expect.poll(sweep).toBe('360deg');
    // The description stays on the gallery's own page.
    if (described) {
      await page.goto(`/en/galleries/${described.slug}/`);
      await expect(page.getByText(described.description.en)).toBeVisible();
    }
  });

  test('a gallery page gathers back link, count and explore link on one line above the title', async ({page}) => {
    // A gallery defined purely by a saved filter can be opened in the explorer.
    const filtered = galleries.find((g) => g.include.length === 0 && g.exclude.length === 0 && g.filter.countries.length > 0)!;
    await page.goto(`/en/galleries/${filtered.slug}/`);
    const meta = page.locator('.gallery-head__meta');
    await expect(meta.getByRole('listitem')).toHaveCount(3);
    await expect(meta.getByRole('listitem').nth(1)).toHaveText(/^\d+ photos?$/);
    await expect(page.getByRole('heading', {level: 1})).toHaveText(filtered.title.en);
    await meta.getByRole('link', {name: 'Open in Photos with filters'}).click();
    await expect(page).toHaveURL(new RegExp(`/en/photos/\\?country=${filtered.filter.countries[0]}`));
    await page.goBack();
    await meta.getByRole('link', {name: 'All galleries'}).click();
    await expect(page).toHaveURL(/\/en\/galleries\/$/);
  });

  test('gallery grids use at most three columns and lead with a wide first photo when it is a landscape', async ({page}) => {
    await page.goto('/en/galleries/');
    const slugs = await page.locator('.gallery-card a').evaluateAll((as) => as.map((a) => a.getAttribute('href')!));
    let sawLead = false;
    for (const href of slugs) {
      await page.goto(href);
      await expect(page.locator('.masonry--gallery[data-ready]')).toBeVisible();
      const boxes = await page.locator('.masonry__item').evaluateAll((els) => els.map((e) => ({x: Math.round(e.getBoundingClientRect().left), w: e.getBoundingClientRect().width, lead: e.classList.contains('masonry__item--lead')})));
      expect(new Set(boxes.map((b) => b.x)).size, `${href} columns`).toBeLessThanOrEqual(3);
      // Only the first tile may be wide, and then it is two columns wide.
      expect(boxes.slice(1).some((b) => b.lead)).toBe(false);
      if (boxes[0]!.lead && boxes.length > 1) {
        sawLead = true;
        expect(boxes[0]!.w / boxes[1]!.w).toBeCloseTo(2, 1);
        const ratio = await page.locator('.masonry__item--lead img').evaluate((img: HTMLImageElement) => Number(img.getAttribute('width')) / Number(img.getAttribute('height')));
        expect(ratio).toBeGreaterThanOrEqual(1.2);
      }
    }
    test.info().annotations.push({type: 'lead image seen', description: String(sawLead)});

    // Hovering one photo lets the others step back slightly; leaving restores them.
    const links = page.locator('.masonry__link');
    const opacity = (i: number) => links.nth(i).evaluate((el) => Number(getComputedStyle(el).opacity));
    await links.nth(0).hover();
    await expect.poll(() => opacity(1)).toBeCloseTo(0.85, 2);
    expect(await opacity(0)).toBe(1);
    await page.mouse.move(2, 2);
    await expect.poll(() => opacity(1)).toBe(1);
    // The Photos archive keeps the regular grid.
    await page.goto('/en/photos/');
    await expect(page.locator('.masonry[data-ready]')).toBeVisible();
    await expect(page.locator('.masonry--gallery, .masonry__item--lead')).toHaveCount(0);
  });

  test('a photo page shows its details, credit and neighbours', async ({page}) => {
    const p = photos.find((x) => x.country && x.tags.length > 0)!;
    await page.goto(`/en/photos/${p.id}/`);
    await expect(page.getByRole('heading', {level: 1})).toHaveText(p.title.en);
    await expect(page.locator('.photo-view img')).toHaveAttribute('alt', p.title.en);
    await expect(page.locator('.chip').first()).toBeVisible();
    await expect(page.locator('.credit')).toHaveCount(p.credit?.author ? 1 : 0);
  });

  test('a favourite says so on its page and links to the Favourites view; other photos do not', async ({page}) => {
    const favourite = photos.find((p) => p.favorite);
    const other = photos.find((p) => !p.favorite);
    test.skip(!favourite || !other, 'needs a favourite and a photo that is not one');
    await page.goto(`/en/photos/${favourite!.id}/`);
    const note = page.locator('.favourite-note');
    await expect(note).toHaveText('A favourite');
    await note.getByRole('link').click();
    await expect(page).toHaveURL(/\/en\/photos\/$/);
    await expect(page.getByRole('radio', {name: /^Favourites/})).toBeChecked();
    await page.goto(`/pl/photos/${favourite!.id}/`);
    await expect(page.locator('.favourite-note')).toHaveText('Ulubione');
    await page.goto(`/en/photos/${other!.id}/`);
    await expect(page.locator('.favourite-note')).toHaveCount(0);
  });

  test('a photo page can show its photo full screen, from the button or the photo itself', async ({page}) => {
    const p = photos[0]!;
    await page.goto(`/en/photos/${p.id}/`);
    const full = page.locator('dialog.photo-full');
    await expect(full).toBeHidden();
    const small = (await page.locator('.photo-view__image img').boundingBox())!;

    await page.getByRole('button', {name: 'Full screen', exact: true}).click();
    await expect(full).toBeVisible();
    const img = full.locator('img');
    await expect(img).toHaveAttribute('alt', p.title.en);
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    const big = (await img.boundingBox())!;
    const view = page.viewportSize()!;
    expect(big.width * big.height).toBeGreaterThan(small.width * small.height);
    expect(big.width >= view.width - 1 || big.height >= view.height - 1).toBe(true);
    await expect(full.getByRole('button', {name: 'Exit full screen'})).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(full).toBeHidden();
    await expect(page.getByRole('button', {name: 'Full screen', exact: true})).toBeFocused();

    // The photo itself opens it too, and a click on it closes it again.
    await page.locator('.photo-view__image img').click();
    await expect(full).toBeVisible();
    await full.locator('.viewer__slide').click();
    await expect(full).toBeHidden();
  });

  test('full screen on a photo page: arrows load the neighbouring page and stay full screen', async ({page}) => {
    const [first, second] = newest; // photo pages are ordered newest first
    await page.goto(`/en/photos/${first!.id}/`);
    const full = page.locator('dialog.photo-full');
    await page.getByRole('button', {name: 'Full screen', exact: true}).click();
    await expect(full).toBeVisible();
    await expect(page).toHaveURL(/#full$/);
    // The first photo has no previous one.
    await expect(full.locator('a[rel="prev"]')).toBeHidden();

    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(new RegExp(`/en/photos/${second!.id}/#full$`));
    await expect(full).toBeVisible(); // still full screen on the new page
    await expect(full.locator('img')).toHaveAttribute('alt', second!.title.en);
    await expect(full.getByRole('button', {name: 'Exit full screen'})).toBeFocused();

    await full.locator('a[rel="prev"]').click();
    await expect(page).toHaveURL(new RegExp(`/en/photos/${first!.id}/#full$`));
    await expect(full).toBeVisible();

    // Leaving full screen clears the marker, so a reload shows the normal page.
    await page.keyboard.press('Escape');
    await expect(full).toBeHidden();
    await expect(page).not.toHaveURL(/#full/);
    await page.reload();
    await expect(full).toBeHidden();
  });

  test('a photo opened from a gallery keeps previous and next within that gallery', async ({page}) => {
    // Take a gallery's real order from its page.
    await page.goto('/en/galleries/');
    const galleryHref = (await page.locator('.gallery-card a').first().getAttribute('href'))!;
    const slug = galleryHref.split('/').filter(Boolean).at(-1)!;
    await page.goto(galleryHref);
    const galleryTitle = await page.getByRole('heading', {level: 1}).innerText();
    const ids = await page.locator('.masonry__link').evaluateAll((els) => els.map((el) => el.getAttribute('data-photo')!));
    test.skip(ids.length < 3, 'needs a gallery with three photos');
    const url = (id: string, extra = '') => new RegExp(`/en/photos/${id}/\\?gallery=${slug}${extra}$`);

    // The middle photo's own page, as a shared link or a reload would open it.
    await page.goto(`/en/photos/${ids[1]}/?gallery=${slug}`);
    await expect(page.locator('html')).toHaveAttribute('data-gallery-context', slug);
    const back = page.locator('[data-photo-context] a');
    await expect(back).toHaveText(`← ${galleryTitle}`);
    await expect(back).toHaveAttribute('href', galleryHref);
    await expect(page.locator('[data-position-text]')).toHaveText(`Photo 2 of ${ids.length}`);
    const pager = page.getByRole('navigation', {name: 'Pages'});
    await expect(pager.locator('a[rel="prev"]')).toHaveAttribute('href', url(ids[0]!));
    await pager.locator('a[rel="next"]').click();
    await expect(page).toHaveURL(url(ids[2]!));
    await expect(page.locator('[data-position-text]')).toHaveText(`Photo 3 of ${ids.length}`);

    // The gallery's last photo has no next, even though the archive has more photos.
    await page.goto(`/en/photos/${ids.at(-1)}/?gallery=${slug}`);
    await expect(page.locator('html')).toHaveAttribute('data-gallery-context', slug);
    await expect(pager.locator('a[rel="next"]')).toBeHidden();
    await expect(pager.locator('a[rel="prev"]')).toHaveAttribute('href', url(ids.at(-2)!));

    // Full screen follows the gallery too.
    await page.goto(`/en/photos/${ids[0]}/?gallery=${slug}`);
    await expect(page.locator('html')).toHaveAttribute('data-gallery-context', slug);
    await page.getByRole('button', {name: 'Full screen', exact: true}).click();
    await expect(page.locator('dialog.photo-full a[rel="prev"]')).toBeHidden();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(url(ids[1]!, '#full'));
    await expect(page.locator('dialog.photo-full')).toBeVisible();
  });

  test('without a gallery, or with one the photo is not in, a photo page follows the archive', async ({page}) => {
    const [first, second] = newest;
    const pager = page.getByRole('navigation', {name: 'Pages'});
    for (const query of ['', '?gallery=no-such-gallery', '?gallery=<script>']) {
      await page.goto(`/en/photos/${first!.id}/${query}`);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('html')).not.toHaveAttribute('data-gallery-context', /.+/);
      await expect(page.locator('[data-photo-context] a')).toHaveText('← All photos');
      await expect(pager.locator('a[rel="next"]')).toHaveAttribute('href', new RegExp(`/en/photos/${second!.id}/$`));
      await expect(pager.locator('a[rel="prev"]')).toBeHidden();
    }
  });

  test('camera and lens, and exposure settings, each show only when their switch is on', async ({page}) => {
    const withGear = photos.filter((p) => p.exif?.camera);
    test.skip(withGear.length === 0, 'no photo with camera details in the content');
    for (const p of withGear.slice(0, 4)) {
      const res = await page.goto(`/en/photos/${p.id}/`);
      const source = await res!.text();
      const details = page.locator('.photo-view__info');
      // Camera and lens.
      if (p.showCamera === false) {
        await expect(details).not.toContainText(p.exif!.camera!);
        expect(source).not.toContain(p.exif!.camera!); // not in the page source either
      } else {
        await expect(details.locator('.meta-list')).toContainText(p.exif!.camera!);
      }
      // Exposure settings.
      const settings = details.locator('.meta-list dt', {hasText: 'Settings'});
      if (p.exif!.aperture) await expect(settings).toHaveCount(p.showSettings === false ? 0 : 1);
    }
  });

  test('prints lists the photos marked as prints, or says they are in preparation', async ({page}) => {
    const prints = photos.filter((p) => p.print);
    await page.goto('/en/prints/');
    if (prints.length === 0) {
      await expect(page.locator('.lede')).toHaveText('Fine-art prints are in preparation.');
      await expect(page.locator('.masonry__item')).toHaveCount(0);
      return;
    }
    await expect(page.locator('.masonry__item')).toHaveCount(prints.length);
    await page.goto(`/en/photos/${prints[0]!.id}/`);
    await page.locator('.print-note a').click();
    await expect(page).toHaveURL(/\/en\/prints\/$/);
  });

  test('prints and about render', async ({page}) => {
    await page.goto('/en/prints/');
    await expect(page.getByRole('heading', {level: 1})).toHaveText('Prints');
    await page.goto('/pl/about/');
    await expect(page.getByRole('heading', {level: 1})).toHaveText(site.about.heading.pl);
  });

  test('about: framed photo, a Bio section, and Contact only when contact details exist', async ({page}) => {
    await page.goto('/en/about/');
    await expect(page.locator('.about__photo.organic img')).toBeVisible();
    await expect(page.getByRole('heading', {level: 2, name: 'Bio'})).toBeVisible();
    await expect(page.locator('.about__section .prose p').first()).toContainText(site.about.body.en.split('\n')[0]!.slice(0, 40));
    const hasContact = !!(site.contact?.email || site.contact?.instagram || site.contact?.fivehundredpx);
    await expect(page.getByRole('heading', {level: 2, name: 'Contact'})).toHaveCount(hasContact ? 1 : 0);
    // The short stroke only appears between sections, never above the first:
    // one above Contact (when there is one) and one above Copyright.
    await expect(page.locator('.about__section .organic-rule--short')).toHaveCount(hasContact ? 2 : 1);

    // An email address must never be written whole in the HTML (harvesters),
    // yet visitors get a working link.
    const email: string | undefined = site.contact?.email;
    if (email) {
      const html = await (await page.request.get('/en/about/')).text();
      expect(html).not.toContain(email);
      await expect(page.locator(`.about__contact a[href="mailto:${email}"]`)).toHaveText(email);
    }

    // The 500px field takes a user name or a full profile link; either way the page links to the profile.
    const px: string | undefined = site.contact?.fivehundredpx;
    if (px) {
      const name = px.replace(/^https?:\/\/(www\.)?500px\.com\/(p\/)?/i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
      // The visible text is the name; a note for screen readers follows it.
      await expect(page.locator(`.about__contact a[href="https://500px.com/p/${name}"]`)).toHaveText(new RegExp(`^${name} `));
    }
  });

  test('a hidden About photo shows on About only: no page of its own, not in Photos or the sitemap', async ({page}) => {
    const id: string | undefined = site.about?.photo;
    test.skip(!id || photos.some((p) => p.id === id), 'the About photo is a published one');
    await page.goto('/en/about/');
    const img = page.locator('.about__photo.organic img');
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    expect((await page.request.get(`/en/photos/${id}/`)).status()).toBe(404);
    expect(await (await page.request.get('/sitemap-0.xml')).text()).not.toContain(`/photos/${id}/`);
    expect(await (await page.request.get('/en/photos/?show=all')).text()).not.toContain(`/photos/${id}/`);
  });

  test('a photograph shown large does not offer the browser menu or dragging; thumbnails and everything else do', async ({page}) => {
    // What a right click or a drag does by default, on the element at a selector.
    const allowed = (selector: string, type: 'contextmenu' | 'dragstart') =>
      page.locator(selector).first().evaluate((el, t) => el.dispatchEvent(new MouseEvent(t, {bubbles: true, cancelable: true})), type);
    await page.goto(`/en/photos/${photos[0]!.id}/`);
    expect(await allowed('.photo-view__image img', 'contextmenu')).toBe(false);
    expect(await allowed('.photo-view__image img', 'dragstart')).toBe(false);
    expect(await allowed('dialog.photo-full img', 'contextmenu')).toBe(false); // its full-screen view
    expect(await allowed('.photo-view__info h1', 'contextmenu')).toBe(true); // text keeps its menu (copy, look up)
    await page.goto('/en/photos/');
    await expect(page.locator('.masonry[data-ready]')).toBeVisible();
    // A thumbnail is a link: its menu ("Open in new tab") stays.
    expect(await allowed('.masonry__link img', 'contextmenu')).toBe(true);
    await page.locator('.masonry__link').first().click();
    await expect(page.locator('dialog.is-settled')).toBeVisible();
    expect(await allowed('dialog .viewer__pic img', 'contextmenu')).toBe(false);
    expect(await allowed('dialog .viewer__pic img', 'dragstart')).toBe(false);
    // Gallery covers and the home photo are not large views of one photograph either.
    await page.goto('/en/galleries/');
    expect(await allowed('.gallery-card img', 'contextmenu')).toBe(true);
    await page.goto('/en/');
    expect(await allowed('.hero__canvas', 'contextmenu')).toBe(true);
  });

  test('every link that leaves the site opens in a new tab and says so', async ({page}) => {
    // Every page in the sitemap, as built. Links within the site are left as they are.
    const sitemap = await (await page.request.get('/sitemap-0.xml')).text();
    const paths = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]!);
    expect(paths.length).toBeGreaterThan(10);
    const offenders: string[] = [];
    let external = 0;
    for (const path of paths) {
      const html = await (await page.request.get(path)).text();
      for (const [tag, href] of html.matchAll(/<a\b[^>]*\bhref="(https?:\/\/[^"]+)"[^>]*>/g)) {
        external++;
        if (!/\btarget="_blank"/.test(tag) || !/\brel="[^"]*\bnoopener\b/.test(tag)) offenders.push(`${path}: ${href}`);
      }
    }
    expect(offenders).toEqual([]);
    expect(external).toBeGreaterThan(0); // the About page links to Instagram and 500px

    await page.goto('/en/about/');
    const instagram = page.locator('.about__contact a[href^="https://www.instagram.com/"]');
    await expect(instagram).toHaveAttribute('target', '_blank');
    await expect(instagram).toHaveAccessibleName(/opens in a new tab/);
    await page.goto('/pl/about/');
    await expect(page.locator('.about__contact a[href^="https://500px.com/"]')).toHaveAccessibleName(/otwiera się w nowej karcie/);
  });

  test('copyright: stated on About, in the photo page data, and reserved in a form machines read', async ({page}) => {
    // The terms, in both languages, with a way to ask for a licence.
    await page.goto('/en/about/');
    const terms = page.locator('.about__rights');
    await expect(terms.getByRole('heading', {level: 2, name: 'Copyright'})).toBeVisible();
    await expect(terms).toContainText(`All photographs on this site are © ${site.name}. All rights reserved.`);
    await expect(terms).toContainText('without written permission');
    await expect(terms).toContainText('To license a photograph or order a print, please get in touch.');
    await page.goto('/pl/about/');
    await expect(page.locator('.about__rights').getByRole('heading', {level: 2, name: 'Prawa autorskie'})).toBeVisible();
    await expect(page.locator('.about__rights')).toContainText('bez pisemnej zgody');
    // The footer's "All rights reserved." leads there from every page.
    await page.goto('/en/photos/');
    await page.locator('.site-footer__rights').click();
    await expect(page).toHaveURL(/\/en\/about\/#copyright$/);

    // A photo page tells search engines whose the photo is, on what terms, and where to ask.
    const photo = photos.find((p) => !p.credit?.author) ?? photos[0]!;
    await page.goto(`/en/photos/${photo.id}/`);
    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect(data.creator.name).toBe(site.name);
    expect(data.copyrightHolder.name).toBe(site.name);
    expect(data.copyrightNotice).toMatch(new RegExp(`^© (\\d{4} )?${site.name}\\. All rights reserved\\.$`));
    expect(data.creditText).toBe(site.name);
    expect(data.license).toMatch(/\/en\/about\/#copyright$/);
    expect(data.acquireLicensePage).toMatch(/\/en\/about\/#contact-heading$/);

    // Every page reserves rights for machines; indexing by search engines stays allowed.
    for (const path of ['/en/', '/pl/photos/', `/en/photos/${photo.id}/`]) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noai, noimageai');
      await expect(page.locator('meta[name="tdm-reservation"]')).toHaveAttribute('content', '1');
      await expect(page.locator('meta[name="tdm-policy"]')).toHaveAttribute('content', /\/en\/about\/#copyright$/);
    }
    const robots = await (await page.request.get('/robots.txt')).text();
    expect(robots).toMatch(/^User-agent: \*\nAllow: \/\n/);
    for (const bot of ['GPTBot', 'ClaudeBot', 'Google-Extended', 'CCBot']) expect(robots).toContain(`User-agent: ${bot}\n`);
    expect(robots).toMatch(/User-agent: img2dataset\nDisallow: \/\n/);
    expect(robots).toContain('Sitemap: ');
    expect(await (await page.request.get('/.well-known/tdmrep.json')).json()).toEqual([{location: '/', 'tdm-reservation': 1}]);
  });

  test('a photo whose address was changed is still found at its old address', async ({page}) => {
    const moved = photos.find((p) => p.aliases?.some((a) => !photos.some((q) => q.id === a)));
    test.skip(!moved, 'no published photo has an earlier address');
    const old = moved!.aliases!.find((a) => !photos.some((q) => q.id === a))!;
    for (const lang of ['en', 'pl']) {
      await page.goto(`/${lang}/photos/${old}/`);
      await expect(page).toHaveURL(new RegExp(`/${lang}/photos/${moved!.id}/$`));
      await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    }
    // The old address tells search engines where the photo is now, and is not listed as a page of its own.
    const html = await (await page.request.get(`/en/photos/${old}/`)).text();
    expect(html).toContain(`<link rel="canonical" href="${new URL(`/en/photos/${moved!.id}/`, site.url).href}">`);
    expect(await (await page.request.get('/sitemap-0.xml')).text()).not.toContain(`/photos/${old}/`);
  });

  test('unknown URLs get the 404 page', async ({page}) => {
    const res = await page.goto('/en/nope/');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', {level: 1})).toHaveText('Page not found');
  });
});

test.describe('SEO', () => {
  test('pages carry canonical, hreflang and social metadata', async ({page}) => {
    await page.goto('/en/photos/');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/photos\/$/);
    await expect(page.locator('link[rel="alternate"][hreflang="pl"]')).toHaveAttribute('href', /\/pl\/photos\/$/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/media\/.+\.jpg$/);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{20,}/);
  });

  test('the sitemap lists every photo in both languages', async ({request}) => {
    const index = await (await request.get('/sitemap-index.xml')).text();
    const first = /<loc>([^<]+)<\/loc>/.exec(index)![1]!;
    const xml = await (await request.get(new URL(first).pathname)).text();
    for (const lang of ['en', 'pl']) expect(xml).toContain(`/${lang}/photos/${photos[0]!.id}/`);
    expect(xml.match(/<url>/g)!.length).toBeGreaterThanOrEqual(photos.length * 2);
  });

  test('the bare address can be indexed: it points search engines at the English home page', async ({request}) => {
    const html = await (await request.get('/')).text();
    expect(html).not.toMatch(/noindex/i);
    expect(html).toMatch(/<link rel="canonical" href="https?:\/\/[^"/]+\/en\/"/);
    expect(html).toMatch(/hreflang="pl" href="https?:\/\/[^"/]+\/pl\/"/);
    // It only forwards, so the sitemap lists the language pages and not the root.
    const xml = await (await request.get('/sitemap-0.xml')).text();
    expect(xml).not.toMatch(/<loc>https?:\/\/[^/<]+\/<\/loc>/);
    expect(xml).toMatch(/<loc>https?:\/\/[^/<]+\/en\/<\/loc>/);
  });

  test('robots.txt names the sitemap with an absolute URL that resolves', async ({request}) => {
    const robots = await (await request.get('/robots.txt')).text();
    const line = /^Sitemap: (\S+)$/m.exec(robots);
    expect(line, robots).not.toBeNull();
    const url = new URL(line![1]!); // throws unless absolute
    expect(url.protocol).toMatch(/^https?:$/);
    expect(url.pathname).toBe('/sitemap-index.xml');
    expect((await request.get(url.pathname)).ok()).toBe(true);
  });

  test('photo pages expose structured data', async ({page}) => {
    await page.goto(`/en/photos/${photos[0]!.id}/`);
    const raw = (await page.locator('script[type="application/ld+json"]').textContent())!;
    // Content must never be able to close the script element.
    expect(raw).not.toContain('<');
    const json = JSON.parse(raw);
    expect(json['@type']).toBe('Photograph');
    expect(json.name).toBe(photos[0]!.title.en);
  });
});

test.describe('fonts', () => {
  test('the font files are preloaded, and the ones preloaded are the ones used', async ({page}) => {
    await page.goto('/pl/about/');
    const preloads = await page.locator('link[rel="preload"][as="font"]').evaluateAll((els) => els.map((el) => (el as HTMLLinkElement).href));
    expect(preloads.length).toBe(4); // Polish needs the extended Latin files too
    await page.evaluate(() => document.fonts.ready);
    const fetched = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.endsWith('.woff2')));
    for (const url of preloads) expect(fetched).toContain(url);
    await page.goto('/en/about/');
    // English pages: body Latin, heading Latin, and heading extended Latin for the "ą" in the name.
    await expect(page.locator('link[rel="preload"][as="font"]')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    const used = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.endsWith('.woff2')));
    const preloaded = await page.locator('link[rel="preload"][as="font"]').evaluateAll((els) => els.map((el) => (el as HTMLLinkElement).href));
    for (const url of preloaded) expect(used).toContain(url);
  });

  for (const path of ['/pl/about/', '/pl/photos/', '/en/galleries/']) {
    test(`text does not jump when the web fonts arrive late on ${path}`, async ({page}) => {
      // This measures against locally installed fonts, so it only means something
      // where the stand-ins exist (Arial and Georgia: macOS and Windows, not the
      // Linux CI image). Elsewhere it is skipped rather than failing on the machine.
      // Probed on a blank page, so the site's fonts are not fetched (and cached) early.
      await page.setContent('<p>probe</p>');
      const installed = await page.evaluate(() => {
        const width = (family: string) => {
          const s = document.createElement('span');
          s.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:400 72px ${family}`;
          s.textContent = 'Marcin Pajak mmmmiiii';
          document.body.append(s);
          const w = s.getBoundingClientRect().width;
          s.remove();
          return w;
        };
        // A named font that is missing renders in the generic one, at the same width.
        return width('Arial, monospace') !== width('monospace') && width('Georgia, monospace') !== width('monospace');
      });
      test.skip(!installed, 'Arial or Georgia is not installed on this machine');

      // Worst case: hold the fonts back so the fallback is painted first.
      await page.route('**/*.woff2', async (route) => {
        await new Promise((r) => setTimeout(r, 1200));
        await route.continue();
      });
      await page.addInitScript(() => {
        (window as any).__cls = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as any[]) if (!e.hadRecentInput) (window as any).__cls += e.value;
        }).observe({type: 'layout-shift', buffered: true});
      });
      await page.goto(path, {waitUntil: 'domcontentloaded'});
      const width = (selector: string) =>
        page.locator(selector).first().evaluate((el) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect().width;
        });
      await page.waitForTimeout(500);
      // Guard the test itself: the web fonts must still be on their way here.
      expect(await page.evaluate(() => document.fonts.check('16px "Fraunces Variable"'))).toBe(false);
      const before = {name: await width('.wordmark'), h1: await width('h1')};
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1500);
      const after = {name: await width('.wordmark'), h1: await width('h1')};
      // The stand-in fonts are within 2% of the real ones.
      expect(Math.abs(after.name - before.name) / before.name).toBeLessThan(0.02);
      expect(Math.abs(after.h1 - before.h1) / before.h1).toBeLessThan(0.02);
      // And nothing on the page moves in a way a visitor would notice.
      expect(await page.evaluate(() => (window as any).__cls)).toBeLessThan(0.005);
    });
  }
});

test.describe('data saver', () => {
  test('swaps to small images, announces it and remembers the choice', async ({page}) => {
    await page.goto('/en/galleries/');
    const source = page.locator('.gallery-card source[type="image/avif"]').first();
    const full = await source.getAttribute('srcset');
    expect(full).toContain('1280.avif');
    await page.getByRole('button', {name: 'Data saver'}).click();
    await expect(page.getByRole('button', {name: 'Data saver'})).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-saver-status]')).toContainText('Data saver is on');
    await expect(source).not.toHaveAttribute('srcset', /1280\.avif/);
    await expect(source).toHaveAttribute('srcset', /400\.avif/);

    // Still on after a reload, and applied before images are requested.
    const requested: string[] = [];
    page.on('request', (r) => r.url().includes('/media/') && requested.push(r.url()));
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-saver', 'on');
    await page.waitForLoadState('load');
    expect(requested.length).toBeGreaterThan(0);
    expect(requested.filter((u) => /\/(1280|1920|2560)\./.test(u))).toEqual([]);

    await page.getByRole('button', {name: 'Data saver'}).click();
    await expect(source).toHaveAttribute('srcset', full!);
  });

  test('honours the browser-level Save-Data preference by default', async ({browser}) => {
    const context = await browser.newContext();
    await context.addInitScript(() => Object.defineProperty(navigator, 'connection', {value: {saveData: true}, configurable: true}));
    const page = await context.newPage();
    await page.goto('/en/galleries/');
    await expect(page.locator('html')).toHaveAttribute('data-saver', 'on');
    await context.close();
  });
});

test.describe('without JavaScript', () => {
  test.use({javaScriptEnabled: false});

  test('photos are still listed and link to their own pages', async ({page}) => {
    await page.goto('/en/photos/');
    const first = page.locator('.masonry__link').first();
    await expect(first).toBeVisible();
    await first.click();
    await expect(page).toHaveURL(/\/en\/photos\/[a-z0-9-]+\/$/);
    await expect(page.locator('.photo-view img')).toBeVisible();
  });
});
