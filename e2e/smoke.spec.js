import { test, expect } from '@playwright/test';

// Suitsutestid, mis ei vaja seadet ega myUplinki kontot: töötavad ka CI-s tühja andmebaasiga.
// Täistestid (e2e/app.spec.js) eeldavad töötavat rakendust koos päris seadmega.

test('settings page switches the entire UI between Estonian and English', async ({ page }) => {
  await page.goto('/?ui=classic&page=settings');
  await expect(page.getByRole('heading', { name: 'Seaded ja ühendus', exact: true })).toBeVisible();

  await page.locator('.lang-card', { hasText: 'English' }).getByRole('button').click();
  await expect(page.getByRole('heading', { name: 'Settings & connection', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('aside.sidebar').getByRole('button', { name: 'Home', exact: true })).toBeVisible();

  // Valik peab säilima ka pärast lehe uuestilaadimist.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings & connection', exact: true })).toBeVisible();
});

test('reopening the app restores the last open page', async ({ page }) => {
  await page.goto('/?ui=next&page=water');
  await expect(page.getByRole('heading', { name: 'Tarbevesi', level: 1 })).toBeVisible();

  // Ilma ?page= parameetrita avamine taastab viimase vahekaardi, mitte Kodu.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Tarbevesi', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('soojus.page'))).toBe('water');

  await page.goto('/?page=history');
  await expect(page.getByRole('heading', { name: 'Ajalugu', level: 1 })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ajalugu', level: 1 })).toBeVisible();
});

test('top bar fits TV-sized viewports without a separate right panel', async ({ page }) => {
  await page.goto('/?ui=next&page=overview');
  for (const width of [1280, 1024, 960, 800, 720]) {
    await page.setViewportSize({ width, height: 600 });
    await page.waitForTimeout(120);
    const fit = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector)?.getBoundingClientRect();
      const tools = rect('.nx-tools'), tabs = rect('.nx-tabs');
      return { width: innerWidth, topScroll: document.querySelector('.nx-top').scrollWidth, toolsRight: tools?.right ?? 0, tabsRight: tabs?.right ?? 0 };
    });
    // Kontrollime ülariba enda mahtumist; lehe sisu võib kerimise ajal ajutiselt laiemaks joosta.
    expect(fit.topScroll, `header at ${width}`).toBeLessThanOrEqual(fit.width);
    expect(fit.toolsRight, `tools at ${width}`).toBeLessThanOrEqual(fit.width);
    expect(fit.tabsRight, `tabs at ${width}`).toBeLessThanOrEqual(fit.width);
  }
});

test('TV-width top bar More menu opens and navigates', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await page.goto('/?ui=next&page=overview');
  await page.locator('.nx-tabs').getByRole('button', { name: 'Veel', exact: true }).click();
  const menu = page.locator('.nx-menu');
  await expect(menu).toBeVisible();
  // Klikk peab jõudma menüüpunktini ka siis, kui see ulatub vahekaartide reast allapoole.
  await menu.getByRole('menuitem', { name: 'Energia' }).click();
  await expect(page.getByRole('heading', { name: 'Energia ja kulu', level: 1 })).toBeVisible();
});

test('general settings can turn off page and scroll memory', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.goto('/?ui=next&page=overview');
  await page.locator('.prefs-btn').click();
  const rememberPage = page.getByRole('switch', { name: 'Jäta meelde viimati avatud leht' });
  const rememberScroll = page.getByRole('switch', { name: 'Jäta meelde kerimiskoht' });
  await expect(rememberPage).toHaveAttribute('aria-checked', 'true');
  await expect(rememberScroll).toHaveAttribute('aria-checked', 'true');
  // Mälu lülitid peavad olema menüü alguses kohe nähtavad, ilma kerimiseta.
  const visible = await page.evaluate(() => {
    const menu = document.querySelector('.prefs-menu').getBoundingClientRect();
    const box = document.querySelector('[aria-label="Jäta meelde viimati avatud leht"]').getBoundingClientRect();
    return { top: box.top >= menu.top, bottom: box.bottom <= menu.bottom };
  });
  expect(visible).toEqual({ top: true, bottom: true });
  // TV-puldi OK/Enter peab lüliti aktiveerima ka ilma hiirekursorita.
  await rememberPage.focus();
  await page.keyboard.press('Enter');
  await expect(rememberPage).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Enter');
  await expect(rememberPage).toHaveAttribute('aria-checked', 'true');
  await rememberPage.click();
  await rememberScroll.click();
  expect(await page.evaluate(() => [localStorage.getItem('soojus.rememberPage'), localStorage.getItem('soojus.rememberScroll')])).toEqual(['0', '0']);
  await page.reload();
  await page.locator('.prefs-btn').click();
  await expect(page.getByRole('switch', { name: 'Jäta meelde viimati avatud leht' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Jäta meelde kerimiskoht' })).toHaveAttribute('aria-checked', 'false');

  // Väljalülitatud lehemäluga ei taastata viimast lehte.
  await page.goto('/?ui=next&page=water');
  await expect(page.getByRole('heading', { name: 'Tarbevesi', level: 1 })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Kodu', level: 1 })).toBeVisible();
});

test('settings page shows the page and scroll memory switches', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await page.goto('/?ui=next&page=settings');
  const pane = page.locator('.pane').filter({ has: page.locator('.pane-heading b', { hasText: /^Üldseaded$/ }) });
  const pageSwitch = pane.getByRole('switch', { name: 'Jäta meelde viimati avatud leht' });
  const scrollSwitch = pane.getByRole('switch', { name: 'Jäta meelde kerimiskoht' });
  await expect(pageSwitch).toHaveAttribute('aria-checked', 'true');
  await expect(scrollSwitch).toHaveAttribute('aria-checked', 'true');
  await expect(pageSwitch).toBeInViewport();
  await expect(scrollSwitch).toBeInViewport();
});

test('reopening the app restores the scroll position on the same page', async ({ page }) => {
  await page.goto('/?ui=next&page=settings');
  await expect(page.getByRole('heading', { name: 'Seaded ja ühendus', level: 1 })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('soojus.scroll') || 'null')?.page)).toBe('settings');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Seaded ja ühendus', level: 1 })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 6000 }).toBeGreaterThan(500);
});

test('switching back to Estonian works from the English UI', async ({ page }) => {
  await page.goto('/?ui=classic&page=settings');
  await page.locator('.lang-card', { hasText: 'English' }).getByRole('button').click();
  await expect(page.getByRole('heading', { name: 'Settings & connection', exact: true })).toBeVisible();

  await page.locator('.lang-card', { hasText: 'Eesti' }).getByRole('button').click();
  await expect(page.getByRole('heading', { name: 'Seaded ja ühendus', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'et');
});

test('both interfaces load without uncaught browser errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.goto('/?ui=classic&page=overview');
  await page.waitForTimeout(1000);
  await page.goto('/?ui=next&page=overview');
  await page.waitForTimeout(1500);

  expect(errors).toEqual([]);
});

test('notification settings panel renders in both interfaces', async ({ page }) => {
  await page.goto('/?ui=classic&page=settings');
  await expect(page.getByRole('heading', { name: 'Nutikad teavitused' })).toBeVisible();
  await expect(page.locator('.notify-panel input[type="tel"]')).toBeVisible();
  await page.goto('/?ui=next&page=settings');
  await expect(page.getByRole('heading', { name: 'Nutikad teavitused' })).toBeVisible();
  await expect(page.locator('.notify-panel .notify-checks input')).toHaveCount(11);
  await expect(page.getByLabel('Ventilaator manuaalselt suurel kiirusel')).toBeVisible();
  await expect(page.getByLabel('Tarbevesi alla, °C')).toBeVisible();
  await expect(page.getByLabel('Sisetemperatuur alla, °C')).toBeVisible();
});

test('push API issues a VAPID key and stores subscriptions', async ({ request }) => {
  const origin = (process.env.E2E_BASE_URL || 'http://localhost:3210').replace(/\/$/, '');
  const headers = { Origin: origin, 'X-Soojus-Request': '1' };
  const keyResponse = await request.get('/api/push/key');
  expect(keyResponse.ok()).toBe(true);
  const key = await keyResponse.json();
  expect(key.publicKey).toMatch(/^B[A-Za-z0-9_-]{80,}$/);

  const subscribe = await request.post('/api/push/subscribe', {
    headers,
    data: { subscription: { endpoint: 'https://e2e.invalid/push/1', keys: { p256dh: 'test-key', auth: 'test-auth' } }, label: 'e2e' }
  });
  expect(subscribe.ok()).toBe(true);
  expect((await subscribe.json()).count).toBe(key.count + 1);

  const unsubscribe = await request.post('/api/push/unsubscribe', { headers, data: { endpoint: 'https://e2e.invalid/push/1' } });
  expect(unsubscribe.ok()).toBe(true);
  expect((await unsubscribe.json()).count).toBe(key.count);
});

test('settings cards collapse and remember the state', async ({ page }) => {
  await page.goto('/?ui=next&page=settings');
  const headings = page.locator('.pane-heading b');
  await expect(headings.nth(0)).toHaveText('Üldseaded');
  await expect(headings.nth(1)).toHaveText('Keel');

  const music = page.locator('.pane').filter({ has: page.locator('.pane-heading b', { hasText: /^Muusika$/ }) });
  await expect(music.locator('.button-row').first()).toBeVisible();
  await music.locator('.pane-toggle').click();
  await expect(music.locator('.button-row')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('soojus.panes') || '{}')['settings.music'])).toBe(false);

  // Suletud kaart jääb suletuks ka pärast lehe uuestilaadimist.
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Muusika/ })).toBeVisible();
  await expect(music.locator('.button-row')).toHaveCount(0);
  await music.locator('.pane-toggle').click();
  await expect(music.locator('.button-row').first()).toBeVisible();
});

test('card layout mode reorders cards and remembers it', async ({ page }) => {
  await page.goto('/?ui=next&page=settings');
  await page.getByRole('button', { name: 'Paiguta kaarte' }).click();
  const dialog = page.getByRole('dialog', { name: 'Paiguta kaarte' });
  await expect(dialog).toBeVisible();
  const rows = dialog.locator('.co-row:not(.pinned)');
  await expect(rows.first()).toContainText('Üldseaded');

  // Nooltega esimene kaart alla ja salvesta.
  await rows.first().getByRole('button', { name: 'Liiguta alla' }).click();
  await expect(rows.first()).toContainText('Keel');
  await dialog.getByRole('button', { name: 'Salvesta' }).click();
  await expect(page.locator('.pane-heading b').first()).toHaveText('Keel');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('soojus.cardOrder.settings'))[0])).toBe('settings.language');

  // Järjekord jääb ka pärast lehe uuestilaadimist.
  await page.reload();
  await expect(page.locator('.pane-heading b').first()).toHaveText('Keel');

  // Tühista ei muuda salvestatud järjekorda.
  await page.getByRole('button', { name: 'Paiguta kaarte' }).click();
  await rows.first().getByRole('button', { name: 'Liiguta alla' }).click();
  await dialog.getByRole('button', { name: 'Tühista' }).click();
  await expect(page.locator('.pane-heading b').first()).toHaveText('Keel');

  // Vaikejärjestuse taastamine.
  await page.getByRole('button', { name: 'Paiguta kaarte' }).click();
  await dialog.getByRole('button', { name: 'Taasta vaikejärjestus' }).click();
  await dialog.getByRole('button', { name: 'Salvesta' }).click();
  await expect(page.locator('.pane-heading b').first()).toHaveText('Üldseaded');
});

test('card layout mode supports drag and drop', async ({ page }) => {
  await page.goto('/?ui=next&page=settings');
  await page.getByRole('button', { name: 'Paiguta kaarte' }).click();
  const dialog = page.getByRole('dialog', { name: 'Paiguta kaarte' });
  const rows = dialog.locator('.co-row:not(.pinned)');
  const grip = await rows.nth(0).locator('.co-row-title').boundingBox();
  const second = await rows.nth(1).boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, second.y + second.height * 0.9, { steps: 10 });
  await page.mouse.up();
  await expect(rows.first()).toContainText('Keel');
  await dialog.getByRole('button', { name: 'Salvesta' }).click();
  await expect(page.locator('.pane-heading b').first()).toHaveText('Keel');
});

test('backup panel renders in both interfaces', async ({ page }) => {
  await page.goto('/?ui=classic&page=settings');
  await expect(page.getByRole('heading', { name: 'Varukoopia ja taastamine' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Loo varukoopia kohe' })).toBeVisible();
  await expect(page.getByText('Automaatne öine varukoopia')).toBeVisible();

  await page.goto('/?ui=next&page=settings');
  await expect(page.getByRole('heading', { name: 'Varukoopia ja taastamine' })).toBeVisible();
});

test('backup API creates, downloads and deletes a database snapshot', async ({ request }) => {
  const origin = (process.env.E2E_BASE_URL || 'http://localhost:3210').replace(/\/$/, '');
  const headers = { Origin: origin, 'X-Soojus-Request': '1' };
  const created = await request.post('/api/backups', { headers, data: {} });
  expect(created.ok()).toBe(true);
  const backup = await created.json();
  expect(backup.name).toMatch(/-manual\.sqlite$/);
  expect(backup.bytes).toBeGreaterThan(0);

  const listed = await (await request.get('/api/backups')).json();
  expect(listed.files.some(file => file.name === backup.name)).toBe(true);

  const download = await request.get(`/api/backups/${encodeURIComponent(backup.name)}`, { headers: { Range: 'bytes=0-15' } });
  expect(download.status()).toBe(206);
  expect((await download.body()).toString()).toBe('SQLite format 3\u0000');

  const removed = await request.delete(`/api/backups/${encodeURIComponent(backup.name)}`, { headers });
  expect(removed.ok()).toBe(true);
  const after = await (await request.get('/api/backups')).json();
  expect(after.files.some(file => file.name === backup.name)).toBe(false);
});

test('a failed lazy chunk shows the recoverable error boundary', async ({ page }) => {
  // Uus liides on alati lazy chunk ja laetakse ka siis, kui seade pole ühendatud.
  await page.route('**/assets/NextUI-*.js', route => route.abort());
  await page.goto('/?ui=next&page=overview');
  await expect(page.getByRole('heading', { name: 'Midagi läks valesti' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Laadi leht uuesti' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Proovi uuesti' })).toBeVisible();
});

test('general settings switch the theme, language and the music player', async ({ page }) => {
  // Menüü on pikk; kõrgem aken hoiab kõik valikud korraga nähtavad.
  await page.setViewportSize({ width: 1440, height: 1500 });
  await page.goto('/?ui=next&page=overview');
  await page.getByRole('button', { name: 'Üldseaded' }).click();
  const menu = page.getByRole('dialog', { name: 'Üldseaded' });
  await expect(menu).toBeVisible();

  await menu.getByRole('button', { name: 'Tume' }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  expect(await page.evaluate(() => localStorage.getItem('soojus.theme'))).toBe('dark');

  // Kodu graafiku periood salvestub samasse võtmesse, mida ülevaate graafik kasutab.
  await menu.getByRole('button', { name: 'Nädal', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('soojus.ovHours'))).toBe('168');

  // Automaatse värskenduse intervall salvestub (300 s = 5 min).
  await menu.getByRole('button', { name: '5 min', exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem('soojus.refresh'))).toBe('300');

  // Keel ja liides vahetuvad kohe ning menüü sulgub.
  await menu.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('button', { name: 'General settings' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('soojus.lang'))).toBe('en');

  // Muusikamängija peitmine jääb meelde ja kaob Elava kodu lehelt.
  await page.getByRole('button', { name: 'General settings' }).click();
  await page.getByRole('switch', { name: 'Show music player' }).click();
  expect(await page.evaluate(() => localStorage.getItem('soojus.music.hidden'))).toBe('1');
  await page.keyboard.press('Escape');
  await page.goto('/?ui=next&page=live');
  await expect(page.locator('.live-controls')).toBeVisible();
  await expect(page.locator('.live-sound')).toHaveCount(0);

  // Sama nupp on ka klassikalises liideses.
  await page.goto('/?ui=classic&page=overview');
  await page.getByRole('button', { name: 'General settings' }).click();
  const classic = page.getByRole('dialog', { name: 'General settings' });
  await expect(classic).toBeVisible();

  // Vormingud: temperatuur °F, kell 12 h ja ISO-kuupäev salvestuvad kohe.
  await classic.getByRole('button', { name: '°F', exact: true }).click();
  await classic.getByRole('button', { name: '12 h', exact: true }).click();
  await classic.getByRole('button', { name: 'YYYY-MM-DD', exact: true }).click();
  expect(await page.evaluate(() => [localStorage.getItem('soojus.temp'), localStorage.getItem('soojus.clock'), localStorage.getItem('soojus.date')])).toEqual(['f', '12', 'iso']);
  await expect(classic.getByRole('button', { name: '°F', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
