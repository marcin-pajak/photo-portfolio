/**
 * Records two guided-tour videos with Playwright:
 *   demo/out/site.webm    the public site (production build)
 *   demo/out/admin.webm   the back panel, on a throwaway copy of the content
 *
 *   pnpm build && pnpm --filter @portfolio/e2e demo
 */
import {spawn} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '../../..');
const out = join(here, 'out');
const SITE = 'http://127.0.0.1:4398';
const ADMIN = 'http://127.0.0.1:4318';
const SIZE = {width: 1440, height: 900};
const only = process.argv[2];

mkdirSync(out, {recursive: true});
const children = [];
const start = (cmd, args, opts = {}) => {
  const child = spawn(cmd, args, {stdio: 'ignore', ...opts});
  children.push(child);
  return child;
};
const waitFor = async (url) => {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
};

/** A visible pointer, so viewers can follow what is being clicked. */
const CURSOR = `
(() => {
  const add = () => {
    if (document.getElementById('demo-cursor')) return;
    const dot = document.createElement('div');
    dot.id = 'demo-cursor';
    dot.style.cssText = 'position:fixed;z-index:2147483647;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(231,69,54,.55);border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.25);pointer-events:none;transition:transform .12s';
    document.documentElement.appendChild(dot);
    addEventListener('mousemove', (e) => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => { dot.style.transform = 'scale(.6)'; }, true);
    addEventListener('mouseup', () => { dot.style.transform = ''; }, true);
  };
  if (document.documentElement) add(); else addEventListener('DOMContentLoaded', add);
  addEventListener('DOMContentLoaded', add);
})();`;

async function session(name, fn) {
  const browser = await chromium.launch();
  const context = await browser.newContext({viewport: SIZE, recordVideo: {dir: out, size: SIZE}, locale: 'en-GB'});
  await context.addInitScript(CURSOR);
  const page = await context.newPage();
  const pause = (ms) => page.waitForTimeout(ms);
  /** Moves the pointer to an element, then clicks it, at a watchable pace. */
  const click = async (locator, after = 900) => {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {steps: 22});
    await pause(250);
    await locator.click();
    await pause(after);
  };
  const type = async (locator, text) => {
    await click(locator, 200);
    await locator.fill('');
    await locator.pressSequentially(text, {delay: 35});
    await pause(400);
  };
  const scroll = async (y, ms = 900) => {
    await page.evaluate((top) => window.scrollTo({top, behavior: 'smooth'}), y);
    await pause(ms);
  };
  try {
    await fn({page, pause, click, type, scroll});
  } finally {
    const video = page.video();
    await context.close();
    await browser.close();
    if (video) renameSync(await video.path(), join(out, `${name}.webm`));
    console.log(`recorded demo/out/${name}.webm`);
  }
}

async function siteTour({page, pause, click, scroll}) {
  // Home: reveal, handwritten quote, ripples under the pointer.
  await page.goto(`${SITE}/en/`);
  await pause(5500);
  for (const [x, y] of [[400, 300], [900, 380], [1100, 250], [700, 500], [300, 420]]) {
    await page.mouse.move(x, y, {steps: 28});
    await pause(350);
  }
  await page.mouse.click(760, 330);
  await pause(2200);

  // Photos: favourites by default.
  await click(page.getByRole('navigation', {name: 'Main'}).getByRole('link', {name: 'Photos'}), 1800);
  await scroll(500, 1400);
  await scroll(0, 900);

  // Combine filters.
  await click(page.getByRole('radio', {name: /All photos/}), 1200);
  await click(page.getByRole('group', {name: 'Filters'}).getByRole('button', {name: /^Country/}), 900);
  await click(page.locator('.filter__option', {hasText: /^Italy/}), 600);
  await click(page.locator('.filter__option', {hasText: /^Poland/}), 900);
  await page.keyboard.press('Escape');
  await pause(900);
  await click(page.getByRole('group', {name: 'Filters'}).getByRole('button', {name: /^Type/}), 900);
  await click(page.locator('.filter__option', {hasText: /^Landscape/}), 900);
  await page.keyboard.press('Escape');
  await pause(1200);
  await scroll(420, 1500);

  // Lightbox with keyboard navigation; the URL tracks the photo.
  await click(page.locator('.masonry__link').nth(1), 2200);
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowRight');
    await pause(1500);
  }
  await page.keyboard.press('Escape');
  await pause(900);

  // Clear, sort, paginate.
  await scroll(0, 800);
  await click(page.getByRole('list', {name: 'Active filters'}).getByRole('button', {name: 'Clear filters'}), 1200);
  await page.getByRole('combobox', {name: 'Sort'}).selectOption({label: 'Oldest first'});
  await pause(1200);
  await page.evaluate(() => window.scrollTo({top: document.body.scrollHeight, behavior: 'smooth'}));
  await pause(1800);
  await click(page.getByRole('navigation', {name: 'Pages'}).getByRole('link', {name: /2/}).first(), 2000);

  // Black & white only.
  await click(page.getByRole('group', {name: 'Filters'}).getByRole('button', {name: /^Colour/}), 800);
  await click(page.locator('.filter__option', {hasText: /^Black/}), 1200);
  await page.keyboard.press('Escape');
  await scroll(450, 1500);

  // Galleries.
  await scroll(0, 600);
  await click(page.getByRole('navigation', {name: 'Main'}).getByRole('link', {name: 'Galleries'}), 1800);
  await click(page.getByRole('link', {name: 'Dolomites', exact: true}), 1800);
  await scroll(350, 1500);
  await click(page.locator('.masonry__link').first(), 2000);
  await page.keyboard.press('ArrowRight');
  await pause(1500);
  await page.keyboard.press('Escape');
  await pause(700);

  // A photo's own page.
  await page.goto(`${SITE}/en/photos/lago-di-braies-dolomites/`);
  await pause(2500);

  // Polish, data saver, About.
  await scroll(0, 300);
  await click(page.getByRole('link', {name: /Przełącz na polski/}), 2000);
  await click(page.getByRole('button', {name: /Oszczędzanie danych/}), 1500);
  await click(page.getByRole('navigation').getByRole('link', {name: 'Zdjęcia'}), 2200);
  await click(page.getByRole('navigation').getByRole('link', {name: 'O mnie'}), 2200);
  await click(page.getByRole('navigation').getByRole('link', {name: 'Wydruki'}), 1800);
  await click(page.getByRole('link', {name: 'Marcin Pająk'}), 6000);
}

async function adminTour({page, pause, click, type, scroll}) {
  await page.goto(`${ADMIN}/#/photos`);
  await pause(2000);
  await type(page.getByRole('searchbox', {name: 'Search'}), 'dolomites');
  await pause(1200);
  await page.getByRole('searchbox', {name: 'Search'}).fill('');
  await click(page.getByRole('radio', {name: 'Favourites'}), 1200);
  await click(page.getByRole('radio', {name: 'All'}), 800);

  // Upload a new photo.
  await click(page.getByRole('link', {name: 'Upload', exact: true}), 1200);
  await page.locator('input[type="file"]').setInputFiles(join(root, 'content/originals/seljalandsfoss-iceland.jpg'));
  await page.waitForURL(/#\/photos\/.+/, {timeout: 60_000});
  await pause(1800);

  // Describe it: bilingual text, categories (one brand new), flags.
  await type(page.getByRole('textbox', {name: 'Title (English)'}), 'Behind the waterfall');
  await type(page.getByRole('textbox', {name: 'Title (Polish)'}), 'Za wodospadem');
  await type(page.getByRole('textbox', {name: 'Description (English)'}), 'Evening light through the falling water.');
  const token = async (label, text) => {
    const input = page.getByRole('combobox', {name: label});
    await click(input, 200);
    await input.pressSequentially(text, {delay: 40});
    await pause(500);
    await input.press('Enter');
    await pause(600);
  };
  await token('Photography type', 'Landscape');
  await token('Country', 'Faroe Islands'); // a country no photo has used yet
  await type(page.getByRole('textbox', {name: 'Region or place'}), 'Vágar');
  await token('Tags', 'Waterfall');
  await token('Tags', 'Sunset');
  await type(page.getByRole('textbox', {name: 'Year'}), '2026');
  await scroll(600, 900);
  await click(page.getByRole('switch', {name: 'Favourite'}), 700);
  await scroll(0, 700);
  await click(page.getByRole('button', {name: 'Save & publish'}), 2200);

  // The new country shows up in the category labels, ready for a Polish name.
  await click(page.getByRole('link', {name: 'Categories', exact: true}), 1500);
  await click(page.getByRole('radio', {name: /^Countries/}), 1200);
  const pl = page.getByRole('textbox', {name: 'Polish label for faroe-islands'});
  await type(pl, 'Wyspy Owcze');
  await click(page.getByRole('button', {name: 'Save labels'}), 1800);

  // A gallery from a saved filter, with a live preview.
  await click(page.getByRole('link', {name: 'Galleries', exact: true}), 1800);
  await page.goto(`${ADMIN}/#/galleries/new`);
  await pause(1200);
  await type(page.getByRole('textbox', {name: 'Title (English)'}), 'Waterfalls');
  await type(page.getByRole('textbox', {name: 'Title (Polish)'}), 'Wodospady');
  await scroll(350, 800);
  await token('Tags', 'Waterfall');
  await pause(1500);
  await page.evaluate(() => window.scrollTo({top: document.body.scrollHeight, behavior: 'smooth'}));
  await pause(2000);
  await scroll(0, 700);
  await click(page.getByRole('button', {name: 'Create gallery'}), 2200);

  // Site settings.
  await click(page.getByRole('link', {name: 'Site', exact: true}), 1800);
  await scroll(400, 1500);
  await scroll(0, 800);
  await click(page.getByRole('link', {name: 'Photos', exact: true}), 2500);
}

try {
  if (!only || only === 'site') {
    start('node', [join(here, '../serve-dist.mjs'), '4398']);
    await waitFor(`${SITE}/en/`);
    await session('site', siteTour);
  }
  if (!only || only === 'admin') {
    // Work on a copy so the tour never changes real content.
    const tmp = mkdtempSync(join(tmpdir(), 'portfolio-demo-'));
    cpSync(join(root, 'content'), join(tmp, 'content'), {recursive: true});
    cpSync(join(root, 'apps/web/public/media'), join(tmp, 'media'), {recursive: true});
    start('pnpm', ['--filter', '@portfolio/admin', 'dev'], {
      cwd: root,
      env: {...process.env, ADMIN_PORT: '4318', PORTFOLIO_CONTENT: join(tmp, 'content'), PORTFOLIO_MEDIA: join(tmp, 'media')},
    });
    await waitFor(`${ADMIN}/api/health`);
    try {
      await session('admin', adminTour);
    } finally {
      rmSync(tmp, {recursive: true, force: true});
    }
  }
} finally {
  for (const c of children) c.kill('SIGTERM');
  for (const f of readdirSync(out)) if (!/^(site|admin)\.webm$/.test(f)) rmSync(join(out, f), {force: true});
}
