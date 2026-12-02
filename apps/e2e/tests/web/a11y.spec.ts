/**
 * Automated accessibility checks (axe-core, WCAG 2.1 A and AA rules) on every
 * page type, in both languages, plus the interactive states. Automated checks
 * catch roughly a third of real issues; keyboard and screen-reader passes are
 * still needed for a full audit.
 */
import AxeBuilder from '@axe-core/playwright';
import {expect, test, type Page} from '@playwright/test';
import {galleries, photos} from './content';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];

async function scan(page: Page, disable: string[] = []) {
  const results = await new AxeBuilder({page}).withTags(TAGS).disableRules(disable).analyze();
  const summary = results.violations.map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0]?.html.slice(0, 160)}`);
  expect(summary, summary.join('\n')).toEqual([]);
}

const pages = (lang: string) => [
  `/${lang}/`,
  `/${lang}/photos/`,
  `/${lang}/photos/?show=all`,
  `/${lang}/photos/${photos[0]!.id}/`,
  `/${lang}/galleries/`,
  `/${lang}/galleries/${galleries[0].slug}/`,
  `/${lang}/prints/`,
  `/${lang}/about/`,
];

for (const lang of ['en', 'pl']) {
  for (const path of pages(lang)) {
    test(`no accessibility violations on ${path}`, async ({page}) => {
      await page.goto(path);
      await page.waitForLoadState('load');
      await scan(page);
    });
  }
}

test('no violations with the photo dialog open', async ({page}) => {
  await page.goto('/en/photos/');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  await page.locator('.masonry__link').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // Let the reveal finish: mid-animation colours are not what visitors read.
  await expect(page.locator('dialog.is-settled')).toBeVisible();
  await scan(page);
});

test('keyboard: the dialog traps focus, starts on Close and names itself after the photo', async ({page, isMobile}) => {
  test.skip(isMobile, 'hardware keyboard flow');
  await page.goto('/en/photos/');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  await page.locator('.masonry__link').first().focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', {name: 'Close'})).toBeFocused();
  await expect(dialog).toHaveAccessibleName(/.+/);
  // Tab many times: focus never escapes to the page behind.
  for (let i = 0; i < 25; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true);
});

test('no violations with a filter menu open and filters applied', async ({page}) => {
  await page.goto('/en/photos/?show=all&color=bw');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  await page.getByRole('group', {name: 'Filters'}).getByRole('button', {name: /^Country/}).click();
  await expect(page.getByRole('group', {name: 'Country', exact: true})).toBeVisible();
  await scan(page);
});

test('keyboard: a filter menu works like a select (arrows, Home/End, type-ahead, Space, Enter, Escape)', async ({page, isMobile}) => {
  test.skip(isMobile, 'hardware keyboard flow');
  await page.goto('/en/photos/?show=all');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  const button = page.getByRole('group', {name: 'Filters'}).getByRole('button', {name: /^Tags/});
  const boxes = page.getByRole('group', {name: 'Tags', exact: true}).getByRole('checkbox');
  const total = await boxes.count();
  const focusedLabel = () => page.evaluate(() => document.activeElement?.closest('label')?.querySelector('.filter__text')?.textContent ?? null);

  // ArrowDown on the button opens the list on its first choice.
  await button.focus();
  await page.keyboard.press('ArrowDown');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(boxes.first()).toBeFocused();

  // Arrows move, and wrap at the ends.
  await page.keyboard.press('ArrowDown');
  await expect(boxes.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(boxes.nth(total - 1)).toBeFocused();
  await page.keyboard.press('Home');
  await expect(boxes.first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(boxes.nth(total - 1)).toBeFocused();

  // Typing a letter jumps to a choice that starts with it.
  await page.keyboard.press('m');
  expect((await focusedLabel())?.toLowerCase().startsWith('m')).toBe(true);

  // Space ticks, Enter unticks; the URL follows.
  await page.keyboard.press('Space');
  await expect(page).toHaveURL(/tag=/);
  await page.keyboard.press('Enter');
  await expect(page).not.toHaveURL(/tag=/);

  // Escape closes and hands focus back to the button.
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(button).toBeFocused();

  // ArrowUp opens on the last choice; tabbing away closes the list.
  await page.keyboard.press('ArrowUp');
  await expect(boxes.nth(total - 1)).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+Tab'); // back to the button: still inside the filter
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Shift+Tab'); // out of the filter
  await expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('keyboard: skip link, then tab order reaches navigation and content', async ({page, isMobile}) => {
  test.skip(isMobile, 'hardware keyboard flow');
  await page.goto('/en/photos/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', {name: 'Skip to content'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  // The link past the filters takes up no space on screen until it is focused.
  const skip = page.getByRole('link', {name: 'Skip filters, go to photos'});
  const size = async () => (await skip.boundingBox())!;
  expect((await size()).width).toBeLessThanOrEqual(1);
  expect((await size()).height).toBeLessThanOrEqual(1);
  // The first stop in the content offers a way past the filters.
  await page.keyboard.press('Tab');
  expect((await size()).width).toBeGreaterThan(100);
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#photo-results')).toBeFocused();
  // From there the next stop is the first photo, not a filter.
  await page.keyboard.press('Tab');
  await expect(page.locator('.masonry__link').first()).toBeFocused();
  // And the link is out of sight again.
  expect((await size()).width).toBeLessThanOrEqual(1);
});

test('keyboard: without the skip link, the first control is the Favourites tab', async ({page, isMobile}) => {
  test.skip(isMobile, 'hardware keyboard flow');
  await page.goto('/en/photos/');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  await page.getByRole('link', {name: 'Skip filters, go to photos'}).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', {name: /Favourites/})).toBeFocused();
});

test('keyboard: a tile opens the viewer with Enter and focus returns on close', async ({page, isMobile}) => {
  test.skip(isMobile, 'hardware keyboard flow');
  await page.goto('/en/photos/');
  await expect(page.locator('.masonry[data-ready]')).toBeVisible();
  const first = page.locator('.masonry__link').first();
  await first.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(first).toBeFocused();
});

test('keyboard: a focused photo tile shows the accent ring instead of a boxed outline', async ({page, isMobile}) => {
  test.skip(isMobile, 'hardware keyboard flow');
  await page.goto('/en/galleries/');
  await page.locator('.gallery-card a').first().click();
  const tile = page.locator('.masonry__item').first();
  const sweep = () => tile.evaluate((el) => getComputedStyle(el).getPropertyValue('--frame-sweep').trim());
  expect(await sweep()).toBe('0deg');
  // Reach the tile with the keyboard, so the browser treats focus as visible.
  await tile.getByRole('link').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(tile.getByRole('link')).toBeFocused();
  await expect.poll(sweep).toBe('360deg');
  expect(await tile.getByRole('link').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
  expect(await tile.evaluate((el) => getComputedStyle(el, '::before').paddingTop)).toBe('3px');

  // The other photos step back for keyboard focus exactly as they do for hover.
  const links = page.locator('.masonry__link');
  const opacity = (i: number) => links.nth(i).evaluate((el) => Number(getComputedStyle(el).opacity));
  await expect.poll(() => opacity(1)).toBeCloseTo(0.85, 2);
  expect(await opacity(0)).toBe(1);
  // Moving on with Tab moves the emphasis with it.
  await page.keyboard.press('Tab');
  await expect(links.nth(1)).toBeFocused();
  await expect.poll(() => opacity(0)).toBeCloseTo(0.85, 2);
  await expect.poll(() => opacity(1)).toBe(1);
});

test('footer: paper-coloured text on brand green meets WCAG AA contrast', async ({page}) => {
  await page.goto('/en/about/');
  const ratio = await page.locator('.site-footer p').first().evaluate((el) => {
    const parse = (v: string) => v.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((c) => {
        const s = c / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const text = luminance(parse(getComputedStyle(el).color));
    const back = luminance(parse(getComputedStyle(el.closest('.site-footer')!).backgroundColor));
    return (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05);
  });
  test.info().annotations.push({type: 'contrast ratio', description: ratio.toFixed(2)});
  expect(ratio).toBeGreaterThanOrEqual(4.5);
  // The text is the page's own background colour.
  const colours = await page.evaluate(() => ({
    text: getComputedStyle(document.querySelector('.site-footer p')!).color,
    page: getComputedStyle(document.body).backgroundColor,
  }));
  expect(colours.text).toBe(colours.page);
});

test('zoom: the header sticks at normal size but scrolls away when zoomed far in', async ({page, isMobile}) => {
  test.skip(isMobile, 'desktop zoom check');
  const header = page.locator('.site-header');
  const top = async () => (await header.boundingBox())!.y;

  await page.setViewportSize({width: 1280, height: 1024});
  await page.goto('/en/galleries/');
  await page.evaluate(() => window.scrollTo(0, 600));
  expect(await top()).toBe(0); // pinned

  // 400% zoom of that window: 320 x 256 CSS pixels (WCAG 1.4.10 reflow).
  await page.setViewportSize({width: 320, height: 256});
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => window.scrollTo(0, 600));
  expect(await top()).toBeLessThan(-100); // scrolled out of the way
  // And the page still fits its width: no sideways scrolling.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
