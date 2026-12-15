import {expect, test, type Page} from '@playwright/test';
import {favourites, galleries, newest} from './content';

test('mobile: no horizontal scrolling on any main page', async ({page, isMobile}) => {
  test.skip(!isMobile, 'mobile layout check');
  for (const path of ['/en/', '/en/photos/?show=all', '/en/galleries/', '/pl/about/', '/en/prints/']) {
    await page.goto(path);
    await page.waitForLoadState('load');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
  }
});

test('mobile: nothing is wider than the screen at 320px, in either language', async ({page, isMobile}) => {
  test.skip(!isMobile, 'mobile layout check');
  // 320px is an iPhone with zoomed display, and the width WCAG asks pages to reflow to.
  // A page wider than the screen makes iPhone zoom the whole page out, leaving empty space around it.
  await page.setViewportSize({width: 320, height: 640});
  const gallery = galleries[0]!.slug;
  for (const lang of ['en', 'pl']) {
    for (const path of ['/', '/photos/', '/photos/?show=all', '/galleries/', `/galleries/${gallery}/`, `/photos/${newest[0]!.id}/`, '/about/', '/prints/']) {
      await page.goto(`/${lang}${path}`);
      await page.waitForLoadState('load');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `/${lang}${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('mobile: the grid uses two columns and the navigation is reachable', async ({page, isMobile}) => {
  test.skip(!isMobile, 'mobile layout check');
  await page.goto('/en/photos/');
  const boxes = await page.locator('.masonry__item').evaluateAll((els) => els.slice(0, 2).map((e) => e.getBoundingClientRect().left));
  expect(boxes[0]).not.toBe(boxes[1]);
  await page.getByRole('navigation', {name: 'Main'}).getByRole('link', {name: 'About'}).click();
  await expect(page).toHaveURL(/\/en\/about\/$/);
});

test('mobile: the name is centred with one header button on each side, and nothing overlaps', async ({page, isMobile}) => {
  test.skip(!isMobile, 'mobile layout check');
  await page.goto('/pl/photos/');
  const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
  const name = await box('.wordmark');
  const saver = await box('[data-saver-toggle]');
  const lang = await box('.site-tools a.tool');
  const width = page.viewportSize()!.width;
  expect(Math.abs(name.x + name.width / 2 - width / 2)).toBeLessThanOrEqual(1);
  const text = await page.locator('.wordmark').evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const b = r.getBoundingClientRect();
    return {left: b.left, right: b.right};
  });
  expect(saver.x + saver.width).toBeLessThanOrEqual(text.left);
  expect(lang.x).toBeGreaterThanOrEqual(text.right);
  // Both buttons still work where the name's row overlaps them.
  await page.locator('[data-saver-toggle]').click();
  await expect(page.locator('[data-saver-toggle]')).toHaveAttribute('aria-pressed', 'true');
});

test('mobile: About reads title, bio, photo, contact; Photos keeps sorting beside the count', async ({page, isMobile}) => {
  test.skip(!isMobile, 'mobile layout check');
  await page.goto('/en/about/');
  const top = async (selector: string) => (await page.locator(selector).first().boundingBox())!.y;
  const order = [await top('.about__title'), await top('.about__bio'), await top('.about__photo')];
  if (await page.locator('.about__contact-section').count()) order.push(await top('.about__contact-section'));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(new Set(order).size).toBe(order.length);

  await page.goto('/en/photos/?country=italy');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
  const tabs = await box('.explorer__tabs');
  const count = await box('.explorer__count');
  const sort = await box('.explorer__sort');
  const chips = await box('.explorer__active');
  expect(sort.y).toBeGreaterThan(tabs.y + tabs.height); // no longer above the tabs
  expect(Math.abs(sort.y + sort.height / 2 - (count.y + count.height / 2))).toBeLessThan(12); // same row as the count
  expect(sort.x).toBeGreaterThan(count.x + count.width);
  expect(chips.y).toBeGreaterThan(count.y + count.height - 1); // active filters on the next row
});

/** A real touch swipe (touch events, hence touch pointer events), not a mouse drag. */
async function swipe(page: Page, fromX: number, toX: number, y: number, steps = 8) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: fromX, y}]});
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: fromX + ((toX - fromX) * i) / steps, y}]});
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  await cdp.detach();
}

test('mobile: swiping the photo turns the page; short swipes and the ends of the set do not', async ({page, isMobile}) => {
  test.skip(!isMobile, 'touch gesture check');
  test.skip(favourites.length < 2, 'needs two photos');
  await page.goto('/en/photos/');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  await page.locator('.masonry__link').first().tap();
  await expect(page.locator('dialog.is-settled')).toBeVisible();
  const at = (i: number) => new RegExp(`/en/photos/${favourites[i]!.id}/$`);
  const width = page.viewportSize()!.width;
  const y = 220;

  await swipe(page, width - 60, 50, y); // to the left: next
  await expect(page).toHaveURL(at(1));
  await swipe(page, 50, width - 60, y); // to the right: previous
  await expect(page).toHaveURL(at(0));
  await swipe(page, 50, width - 60, y); // already at the first photo
  await expect(page).toHaveURL(at(0));
  await swipe(page, 200, 172, y); // a nudge, not a swipe
  await expect(page).toHaveURL(at(0));
  // A flick: shorter than a fifth of the screen, but quick. It counts. One
  // move only, so the test's own pace (slow in CI) does not turn it into a drag.
  expect(70).toBeLessThan(Math.max(56, width * 0.2));
  await swipe(page, 230, 160, y, 1);
  await expect(page).toHaveURL(at(1));
  await swipe(page, 160, 230, y, 1);
  await expect(page).toHaveURL(at(0));
  // A sideways swipe that starts a little diagonally is still a swipe, and is
  // kept from the browser: its default (scrolling) is refused.
  const kept = await page.evaluate(
    () =>
      new Promise<boolean>((done) => {
        const stage = document.querySelector('.viewer__stage')!;
        stage.addEventListener('touchmove', (e) => setTimeout(() => done(e.defaultPrevented)), {once: true});
        const touch = (x: number, y: number) => new Touch({identifier: 7, target: stage, clientX: x, clientY: y});
        stage.dispatchEvent(new TouchEvent('touchstart', {touches: [touch(200, 200)], bubbles: true, cancelable: true}));
        stage.dispatchEvent(new TouchEvent('touchmove', {touches: [touch(188, 207)], bubbles: true, cancelable: true}));
        stage.dispatchEvent(new TouchEvent('touchend', {touches: [], bubbles: true}));
      }),
  );
  expect(kept).toBe(true);
  // A swipe that begins on an arrow button still counts, and does not also press it.
  const next = (await page.getByRole('button', {name: 'Next photo'}).boundingBox())!;
  await swipe(page, next.x + next.width / 2, 40, next.y + next.height / 2);
  await expect(page).toHaveURL(at(1));
  await page.waitForTimeout(400);
  await expect(page).toHaveURL(at(1)); // one step, not two
  // And a plain tap on an arrow still works.
  await page.getByRole('button', {name: 'Previous photo'}).tap();
  await expect(page).toHaveURL(at(0));
  // The photo is back in place after a swipe that did not turn the page.
  await expect.poll(() => page.locator('.viewer__slide').evaluate((el) => (el as HTMLElement).style.transform)).toBe('');
});

test('mobile: on a photo page the previous and next links are stacked, not squeezed side by side', async ({page, isMobile}) => {
  test.skip(!isMobile, 'mobile layout check');
  test.skip(newest.length < 3, 'needs a photo with both neighbours');
  await page.goto(`/en/photos/${newest[0]!.id}/`);
  await page.locator('nav.pager a[rel="next"]').click();
  const box = async (rel: string) => (await page.locator(`nav.pager a[rel="${rel}"]`).boundingBox())!;
  await expect(page.locator('nav.pager a[rel="prev"]')).toBeVisible();
  const prev = await box('prev');
  const next = await box('next');
  const nav = (await page.locator('nav.pager').boundingBox())!;
  expect(next.y).toBeGreaterThanOrEqual(prev.y + prev.height - 1); // one under the other
  expect(Math.abs(prev.x - nav.x)).toBeLessThan(2); // previous at the left edge
  expect(Math.abs(next.x + next.width - (nav.x + nav.width))).toBeLessThan(2); // next at the right edge
});

test('mobile: the two links on the home photo are stacked, with the photo title beside them', async ({page, isMobile}) => {
  test.skip(!isMobile, 'mobile layout check');
  for (const lang of ['en', 'pl']) {
    await page.goto(`/${lang}/`);
    const links = await page.locator('.hero__links a').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    expect(links).toHaveLength(2);
    expect(links[1].top).toBeGreaterThanOrEqual(links[0].bottom); // one under the other
    expect(Math.abs(links[1].left - links[0].left)).toBeLessThan(1);
    const caption = (await page.locator('.hero__caption').boundingBox())!;
    const group = (await page.locator('.hero__links').boundingBox())!;
    expect(caption.x).toBeGreaterThanOrEqual(group.x + group.width); // beside the links, not overlapping
    expect(caption.y + caption.height).toBeLessThanOrEqual(group.y + group.height + 1); // and not on a row below them
  }
});

test('mobile: on a photo page, swiping the photo loads the neighbouring page; a tap still opens full screen', async ({page, isMobile}) => {
  test.skip(!isMobile, 'touch gesture check');
  test.skip(newest.length < 2, 'needs two photos');
  await page.goto(`/en/photos/${newest[0]!.id}/`);
  const first = page.url();
  // The page says which photo is next; a swipe must lead to the same place as that link.
  const next = await page.locator('nav.pager a[data-turn="next"]').evaluate((a) => (a as HTMLAnchorElement).href);
  expect(next).not.toBe(first);
  const swipePhoto = async (direction: 'left' | 'right') => {
    // The page's script marks the image as not draggable when it sets up swiping.
    await expect(page.locator('.photo-view__image img')).toHaveAttribute('draggable', 'false');
    const b = (await page.locator('.photo-view__image').boundingBox())!;
    const [from, to] = direction === 'left' ? [b.x + b.width - 40, b.x + 40] : [b.x + 40, b.x + b.width - 40];
    await swipe(page, from, to, b.y + b.height / 2);
  };
  // Right after a page load the browser may not route a synthetic touch to the
  // photo yet, so a swipe is repeated until the page answers.
  const swipeTo = (direction: 'left' | 'right', url: string) =>
    expect(async () => {
      if (page.url() !== url) await swipePhoto(direction);
      await expect(page).toHaveURL(url, {timeout: 1000});
    }).toPass({timeout: 10_000});

  await swipeTo('left', next);
  await swipeTo('right', first);
  await page.waitForTimeout(1500); // settled, so the next swipe certainly reaches the photo
  await swipePhoto('right'); // the first photo has no previous one
  await expect(page.locator('dialog.photo-full')).toBeHidden(); // a swipe is not a tap
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(first);
  await page.locator('.photo-view__image img').tap();
  await expect(page.locator('dialog.photo-full')).toBeVisible();
});

test('mobile: a tap on the photo goes full screen, and sideways the photo uses the whole height', async ({page, isMobile}) => {
  test.skip(!isMobile, 'touch layout check');
  await page.goto('/en/photos/');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  await page.locator('.masonry__link').first().tap();
  await expect(page.locator('dialog.is-settled')).toBeVisible();

  await page.locator('.viewer__slide').tap();
  await expect(page.locator('dialog')).toHaveAttribute('data-full', 'true');
  await expect(page.locator('.viewer__side')).toBeHidden();
  await page.locator('.viewer__slide').tap();
  await expect(page.locator('dialog')).not.toHaveAttribute('data-full', 'true');

  // A phone held sideways: before, the photo got at most 62% of a 390px-tall screen.
  await page.setViewportSize({width: 844, height: 390});
  const stage = (await page.locator('.viewer__stage').boundingBox())!;
  expect(stage.height).toBeGreaterThanOrEqual(388);
  const photo = (await page.locator('.viewer__pic').boundingBox())!;
  expect(Math.max(photo.height / 390, photo.width / 844)).toBeGreaterThan(0.9);
});

test('mobile: in full screen the buttons fade out by themselves, entered by a tap on the photo or on the button', async ({page, isMobile}) => {
  test.skip(!isMobile, 'touch check');
  await page.goto('/en/photos/');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  await page.locator('.masonry__link').first().tap();
  const dialog = page.locator('dialog');
  await expect(page.locator('dialog.is-settled')).toBeVisible();
  const gone = async () => {
    await expect(dialog).not.toHaveAttribute('data-controls', '', {timeout: 6000});
    await expect(dialog.locator('.viewer__full')).toHaveCSS('opacity', '0');
  };

  // By a tap on the photo: shown for a moment, then gone.
  await page.locator('.viewer__slide').tap();
  await expect(dialog).toHaveAttribute('data-full', 'true');
  await expect(dialog).toHaveAttribute('data-controls', '');
  await gone();
  // A tap on the photo still leaves full screen while they are hidden.
  await page.locator('.viewer__slide').tap();
  await expect(dialog).not.toHaveAttribute('data-full', 'true');

  // By a tap on the button: a finger does not rest on it the way a mouse does.
  await dialog.locator('.viewer__full').tap();
  await expect(dialog).toHaveAttribute('data-full', 'true');
  await gone();
});
