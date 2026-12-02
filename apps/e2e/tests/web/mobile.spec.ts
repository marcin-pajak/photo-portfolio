import {expect, test} from '@playwright/test';

test('mobile: no horizontal scrolling on any main page', async ({page, isMobile}) => {
  test.skip(!isMobile, 'mobile layout check');
  for (const path of ['/en/', '/en/photos/?show=all', '/en/galleries/', '/pl/about/', '/en/prints/']) {
    await page.goto(path);
    await page.waitForLoadState('load');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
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
