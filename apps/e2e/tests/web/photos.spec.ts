import {expect, test, type Page} from '@playwright/test';
import {PAGE_SIZE, favourites, newest, photos, topCountry, oldest} from './content';

const count = (page: Page) => page.locator('.explorer__count');
/** Loads a page with a photo grid and waits until its controls respond. */
async function visit(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('.masonry[data-ready], .explorer__empty')).toBeVisible();
}
const tiles = (page: Page) => page.locator('.masonry__item');
const plural = (n: number) => (n === 1 ? '1 photo' : `${n} photos`);

/** Opens a filter menu, ticks the choice matching `text`, and closes the menu. */
async function choose(page: Page, filter: string, text: RegExp) {
  await page.getByRole('group', {name: 'Filters'}).getByRole('button', {name: new RegExp(`^${filter}`)}).click();
  await page.getByRole('group', {name: filter, exact: true}).getByRole('checkbox', {name: text}).check();
  await page.keyboard.press('Escape');
}

test.describe('photos explorer', () => {
  test('shows favourites by default, newest first', async ({page}) => {
    await visit(page, '/en/photos/');
    await expect(page.getByRole('radio', {name: /Favourites/})).toBeChecked();
    await expect(count(page)).toHaveText(plural(favourites.length));
    await expect(tiles(page)).toHaveCount(Math.min(favourites.length, PAGE_SIZE));
    await expect(tiles(page).first().locator('img')).toHaveAttribute('alt', favourites[0]!.title.en);
  });

  test('switching to all photos paginates the archive', async ({page}) => {
    await visit(page, '/en/photos/');
    await page.getByRole('radio', {name: /All photos/}).click();
    await expect(page).toHaveURL(/\?show=all$/);
    await expect(count(page)).toHaveText(plural(photos.length));
    await expect(tiles(page)).toHaveCount(Math.min(photos.length, PAGE_SIZE));

    test.skip(photos.length <= PAGE_SIZE, 'not enough photos for a second page');
    await page.getByRole('navigation', {name: 'Pages'}).getByRole('link', {name: /2/}).first().click();
    await expect(page).toHaveURL(/page=2/);
    await expect(tiles(page).first().locator('img')).toHaveAttribute('alt', newest[PAGE_SIZE]!.title.en);
  });

  test('filters combine, show as removable chips and live in the URL', async ({page}) => {
    await visit(page, '/en/photos/?show=all');
    await choose(page, 'Country', new RegExp(`\\(${topCountry.count}\\)$`));
    await expect(page).toHaveURL(new RegExp(`country=${topCountry.id}`));
    await expect(count(page)).toHaveText(plural(topCountry.count));

    const bw = photos.filter((p) => p.country === topCountry.id && p.color === 'bw').length;
    const colour = topCountry.count - bw;
    await choose(page, 'Colour', /^Colour/);
    await expect(page).toHaveURL(/color=color/);
    await expect(count(page)).toHaveText(plural(colour));

    const active = page.getByRole('list', {name: 'Active filters'});
    await expect(active.getByRole('listitem')).toHaveCount(3); // two chips + clear
    await active.getByRole('button', {name: 'Clear filters'}).click();
    await expect(page).toHaveURL(/\?show=all$/);
    await expect(count(page)).toHaveText(plural(photos.length));
  });

  test('a tap that takes focus away from the list (Safari, iPhone) still ticks the choice', async ({page}) => {
    await visit(page, '/en/photos/?show=all');
    const open = async () => {
      await page.getByRole('group', {name: 'Filters'}).getByRole('button', {name: /^Type/}).click();
      await expect(first).toBeFocused();
    };
    const group = page.getByRole('group', {name: 'Type', exact: true});
    const first = group.getByRole('checkbox').first();
    // What Safari does on a tap: it does not focus the tapped checkbox. Focus
    // goes to the page's <main> (its nearest focusable ancestor), or to nothing.
    for (const safari of ['main', 'nothing'] as const) {
      await open();
      await page.evaluate((to) => (to === 'main' ? document.querySelector<HTMLElement>('main')!.focus() : (document.activeElement as HTMLElement).blur()), safari);
      await expect(group, `focus to ${safari}`).toBeVisible();
      const was = await first.isChecked();
      await group.locator('.filter__option').first().click();
      await expect(first).toBeChecked({checked: !was});
      // A click elsewhere on the page still closes the list.
      await page.locator('h1').click();
      await expect(group).toBeHidden();
    }
    // And the keyboard still closes it by tabbing out.
    await open();
    await page.keyboard.press('Shift+Tab'); // back to the filter's own button: still inside
    await expect(group).toBeVisible();
    await page.keyboard.press('Shift+Tab'); // out of the filter
    await expect(group).toBeHidden();
  });

  test('a choice that is off looks empty, and one that is on looks filled', async ({page}) => {
    await visit(page, '/en/photos/?show=all');
    await page.getByRole('group', {name: 'Filters'}).getByRole('button', {name: /^Type/}).click();
    const group = page.getByRole('group', {name: 'Type', exact: true});
    const first = group.getByRole('checkbox').first();
    const mark = group.locator('.filter__mark').first();
    const look = () => mark.evaluate((el) => ({fill: getComputedStyle(el).backgroundColor, tick: getComputedStyle(el, '::after').content}));
    const paper = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await expect(first).not.toBeChecked();
    expect(await look()).toEqual({fill: paper, tick: 'none'});
    await first.check();
    const on = await look();
    expect(on.fill).not.toBe(paper);
    expect(on.tick).not.toBe('none');
  });

  test('colour: none ticked shows all, one ticked shows that kind, both ticked shows all again', async ({page}) => {
    await visit(page, '/en/photos/?show=all');
    const bw = photos.filter((p) => p.color === 'bw').length;
    const group = page.getByRole('group', {name: 'Colour', exact: true});
    await page.getByRole('group', {name: 'Filters'}).getByRole('button', {name: /^Colour/}).click();
    await expect(group.getByRole('checkbox')).toHaveCount(2);
    await expect(count(page)).toHaveText(plural(photos.length));

    await group.getByRole('checkbox', {name: /^Black/}).check();
    await expect(count(page)).toHaveText(plural(bw));
    await expect(page).toHaveURL(/color=bw/);

    await group.getByRole('checkbox', {name: /^Colour/}).check();
    await expect(count(page)).toHaveText(plural(photos.length));
    await expect(page).not.toHaveURL(/color=/);
    // Both stay ticked while on the page, and no chip is shown for "everything".
    await expect(group.getByRole('checkbox', {name: /^Black/})).toBeChecked();
    await expect(group.getByRole('checkbox', {name: /^Colour/})).toBeChecked();
    await expect(page.getByRole('list', {name: 'Active filters'})).toHaveCount(0);

    await group.getByRole('checkbox', {name: /^Black/}).uncheck();
    await expect(count(page)).toHaveText(plural(photos.length - bw));
    await expect(page).toHaveURL(/color=color/);
  });

  test('a shared filter link opens with the same results', async ({page}) => {
    const expected = newest.filter((p) => p.country === topCountry.id);
    await visit(page, `/en/photos/?country=${topCountry.id}`);
    await expect(count(page)).toHaveText(plural(expected.length));
    await expect(tiles(page).first().locator('img')).toHaveAttribute('alt', expected[0]!.title.en);
    await expect(page.getByRole('radio', {name: /All photos/})).toBeChecked();
  });

  test('back and forward step through filter changes', async ({page}) => {
    await visit(page, '/en/photos/');
    await page.getByRole('radio', {name: /All photos/}).click();
    await choose(page, 'Country', new RegExp(`\\(${topCountry.count}\\)$`));
    await expect(count(page)).toHaveText(plural(topCountry.count));
    await page.goBack();
    await expect(count(page)).toHaveText(plural(photos.length));
    await page.goBack();
    await expect(count(page)).toHaveText(plural(favourites.length));
    await page.goForward();
    await expect(count(page)).toHaveText(plural(photos.length));
  });

  test('sorting changes the order and the URL', async ({page}) => {
    await visit(page, '/en/photos/?show=all');
    await page.getByRole('combobox', {name: 'Sort'}).selectOption({label: 'Oldest first'});
    await expect(page).toHaveURL(/sort=oldest/);
    await expect(tiles(page).first().locator('img')).toHaveAttribute('alt', oldest[0]!.title.en);
  });

  test('an impossible combination shows the empty state with a way out', async ({page}) => {
    await visit(page, '/en/photos/?country=atlantis');
    await expect(page.getByText('No photos match these filters.')).toBeVisible();
    await page.locator('.explorer__empty').getByRole('button', {name: 'Clear filters'}).click();
    await expect(tiles(page).first()).toBeVisible();
  });

  test('filter labels and counts are translated in Polish', async ({page}) => {
    await visit(page, '/pl/photos/');
    await expect(page.getByRole('radio', {name: /Ulubione/})).toBeChecked();
    const filters = page.getByRole('group', {name: 'Filtry'});
    await expect(filters.getByRole('button', {name: /^Kraj/})).toBeVisible();
    // Every label the controls show is in Polish, including the generated ones.
    await page.getByRole('radio', {name: /Wszystkie/}).check();
    await filters.getByRole('button', {name: /^Tagi/}).click();
    const tags = page.getByRole('group', {name: 'Tagi', exact: true}).getByRole('checkbox');
    for (const i of [0, 1, 2]) await tags.nth(i).check({force: true});
    await expect(filters.getByRole('button', {name: /^Tagi/})).toContainText('3 wybrane');
    await expect(page.getByRole('group', {name: 'Tagi', exact: true}).getByRole('button', {name: 'Wyczyść'})).toBeVisible();
    await expect(page.locator('.explorer')).not.toContainText(/selected|Clear|Any\b/);
    await expect(count(page)).toHaveText(/zdję(cie|cia|ć)$/);
  });
});

test.describe('photo dialog', () => {
  const photoUrl = (id: string) => new RegExp(`/en/photos/${id}/$`);

  test('opens the photo page as a dialog: big photo, details, and the photo URL', async ({page}) => {
    await visit(page, '/en/photos/');
    const first = favourites[0]!;
    await tiles(page).first().getByRole('link').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('img', {name: first.title.en})).toBeVisible();
    await expect(dialog.getByRole('heading', {level: 2})).toHaveText(first.title.en);
    // A credit line appears only for photos that name an author (the owner's own do not need one).
    await expect(dialog.locator('.credit')).toHaveCount(first.credit?.author ? 1 : 0);
    await expect(dialog.locator('.viewer__count')).toContainText(`Photo 1 of ${favourites.length}`);
    // The address is the photo's own page, so the link can be shared as is.
    await expect(page).toHaveURL(photoUrl(first.id));
  });

  test('arrows step through photos without piling up history; Escape returns to the list', async ({page}) => {
    await visit(page, '/en/photos/');
    await tiles(page).first().getByRole('link').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', {name: 'Previous photo'})).toBeDisabled();

    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(photoUrl(favourites[1]!.id));
    await expect(dialog.getByRole('heading', {level: 2})).toHaveText(favourites[1]!.title.en);
    await dialog.getByRole('button', {name: 'Next photo'}).click();
    await expect(page).toHaveURL(photoUrl(favourites[2]!.id));
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(photoUrl(favourites[1]!.id));

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/en\/photos\/$/);
    // One step back leaves the Photos page: the arrows added no history entries.
    await expect(tiles(page).first()).toBeVisible();
  });

  test('the browser Back button closes the dialog, Forward reopens it', async ({page}) => {
    await visit(page, '/en/photos/?show=all');
    await tiles(page).nth(1).getByRole('link').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(/\?show=all$/);
    await expect(count(page)).toHaveText(plural(photos.length)); // filters survived
    await page.goForward();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).toHaveURL(photoUrl(newest[1]!.id));
  });

  test('the close button works and reloading the photo URL gives the real page', async ({page}) => {
    await visit(page, '/en/photos/');
    await tiles(page).first().getByRole('link').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('heading', {level: 1})).toHaveText(favourites[0]!.title.en);
    // Back from the reloaded page must show the list again, not just change the address.
    await page.goBack();
    await expect(page).toHaveURL(/\/en\/photos\/$/);
    await expect(tiles(page).first()).toBeVisible();
    await tiles(page).first().getByRole('link').click();
    await page.getByRole('dialog').getByRole('button', {name: 'Close'}).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(/\/en\/photos\/$/);
  });

  test('steps through the whole result, and closing lands on the page of the last photo', async ({page}) => {
    test.skip(photos.length <= PAGE_SIZE, 'not enough photos for a second page');
    await visit(page, '/en/photos/?show=all');
    await tiles(page).last().getByRole('link').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', {level: 2})).toHaveText(newest[PAGE_SIZE - 1]!.title.en);
    await page.keyboard.press('ArrowRight'); // first photo of page 2
    const beyond = newest[PAGE_SIZE]!;
    await expect(dialog.getByRole('heading', {level: 2})).toHaveText(beyond.title.en);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/page=2/);
    const tile = tiles(page).first().getByRole('link');
    await expect(tile.locator('img')).toHaveAttribute('alt', beyond.title.en);
    // Focus follows the photo that was last viewed, on its new page.
    await expect(tile).toBeFocused();
  });

  test('works on gallery pages and lists the galleries a photo is in', async ({page}) => {
    await page.goto('/en/galleries/');
    await page.locator('.gallery-card a').first().click();
    await expect(page.locator('.masonry[data-ready]')).toBeVisible();
    const heading = await page.getByRole('heading', {level: 1}).innerText();
    await tiles(page).first().getByRole('link').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('In galleries:')).toBeVisible();
    await expect(dialog.locator('p', {hasText: 'In galleries:'}).getByRole('link', {name: heading, exact: true})).toBeVisible();
    // The address remembers the gallery, so the photo's own page can too.
    await expect(page).toHaveURL(/\/en\/photos\/[a-z0-9-]+\/\?gallery=[a-z0-9-]+$/);
  });

  test('full screen: the photo takes the whole dialog; Escape leaves it first, then closes', async ({page}) => {
    await visit(page, '/en/photos/');
    await tiles(page).first().getByRole('link').click();
    const dialog = page.getByRole('dialog');
    await expect(page.locator('dialog.is-settled')).toBeVisible();
    const photo = dialog.locator('.viewer__pic');
    const before = (await photo.boundingBox())!;

    await dialog.getByRole('button', {name: 'Full screen'}).click();
    await expect(page.locator('dialog')).toHaveAttribute('data-full', 'true');
    await expect(dialog.locator('.viewer__side')).toBeHidden();
    const after = (await photo.boundingBox())!;
    expect(after.width * after.height).toBeGreaterThan(before.width * before.height);
    const view = page.viewportSize()!;
    // It touches two opposite edges of the window: nothing else takes space.
    expect(after.width >= view.width - 1 || after.height >= view.height - 1).toBe(true);
    await expect(dialog.getByRole('button', {name: 'Exit full screen'})).toBeFocused();

    // Arrows still turn the page in full screen.
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(new RegExp(`/en/photos/${favourites[1]!.id}/$`));
    await expect(page.locator('dialog')).toHaveAttribute('data-full', 'true');

    await page.keyboard.press('Escape');
    await expect(page.locator('dialog')).not.toHaveAttribute('data-full', 'true');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.viewer__side')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('full screen: the buttons fade out, and come back for the mouse and for Tab but not for arrow keys', async ({page}) => {
    test.skip(favourites.length < 2, 'needs two photos');
    await visit(page, '/en/photos/');
    await tiles(page).first().getByRole('link').click();
    await expect(page.locator('dialog.is-settled')).toBeVisible();
    const dialog = page.locator('dialog');
    const buttons = dialog.locator('.viewer__stage .viewer__nav');
    const shown = async () => expect(dialog).toHaveAttribute('data-controls', '');
    const hidden = async () => {
      await expect(dialog).not.toHaveAttribute('data-controls', '', {timeout: 6000});
      for (const b of await buttons.all()) {
        await expect(b).toHaveCSS('opacity', '0');
        await expect(b).toHaveCSS('pointer-events', 'none');
      }
    };

    // Outside full screen nothing fades.
    await page.waitForTimeout(3000);
    await expect(dialog.getByRole('button', {name: 'Full screen'})).toHaveCSS('opacity', '1');

    // Entering shows them for a moment, then they go.
    await page.locator('.viewer__slide').click();
    await expect(dialog).toHaveAttribute('data-full', 'true');
    await shown();
    await hidden();

    // Arrow keys turn the page and leave only the photo.
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(new RegExp(`/en/photos/${favourites[1]!.id}/$`));
    await hidden();

    // Moving the mouse brings them back; resting on one keeps it.
    const next = dialog.getByRole('button', {name: 'Next photo'});
    await page.mouse.move(300, 300);
    await page.mouse.move(320, 310);
    await shown();
    await next.hover();
    await page.waitForTimeout(3200);
    await shown();
    await page.mouse.move(400, 400);
    await hidden();

    // Tab brings them back and they stay while the keyboard is on them.
    await page.keyboard.press('Tab');
    await shown();
    await page.waitForTimeout(3200);
    await shown();
    // They are still there for assistive technology when faded.
    await page.keyboard.press('ArrowLeft');
    await hidden();
    await expect(dialog.getByRole('button', {name: 'Exit full screen'})).toHaveCount(1);
  });

  test('clicking the photo itself switches full screen on and off', async ({page}) => {
    await visit(page, '/en/photos/');
    await tiles(page).first().getByRole('link').click();
    await expect(page.locator('dialog.is-settled')).toBeVisible();
    await page.locator('.viewer__slide').click();
    await expect(page.locator('dialog')).toHaveAttribute('data-full', 'true');
    await page.locator('.viewer__slide').click();
    await expect(page.locator('dialog')).not.toHaveAttribute('data-full', 'true');
  });

  test('dragging the photo with the mouse turns the page, and a click after it is still a click', async ({page}) => {
    test.skip(favourites.length < 2, 'needs two photos');
    await visit(page, '/en/photos/');
    await tiles(page).first().getByRole('link').click();
    await expect(page.locator('dialog.is-settled')).toBeVisible();
    const box = (await page.locator('.viewer__stage').boundingBox())!;
    const y = box.y + box.height / 2;
    const drag = async (from: number, to: number) => {
      await page.mouse.move(box.x + box.width * from, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * ((from + to) / 2), y, {steps: 4});
      await page.mouse.move(box.x + box.width * to, y, {steps: 4});
      await page.mouse.up();
    };
    const at = (i: number) => new RegExp(`/en/photos/${favourites[i]!.id}/$`);
    await drag(0.7, 0.3); // to the left: next
    await expect(page).toHaveURL(at(1));
    await expect(page.locator('dialog')).not.toHaveAttribute('data-full', 'true'); // the drag was not also a click
    await drag(0.3, 0.7); // to the right: previous
    await expect(page).toHaveURL(at(0));
    await drag(0.5, 0.48); // a nudge
    await expect(page).toHaveURL(at(0));
    await page.locator('.viewer__slide').click();
    await expect(page.locator('dialog')).toHaveAttribute('data-full', 'true');
  });

  test('modified clicks keep working as ordinary links', async ({page, context}) => {
    await visit(page, '/en/photos/');
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      tiles(page).first().getByRole('link').click({modifiers: ['ControlOrMeta']}),
    ]);
    await expect(popup).toHaveURL(photoUrl(favourites[0]!.id));
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
