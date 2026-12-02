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
