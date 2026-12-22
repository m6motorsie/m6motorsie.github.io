import { test, expect } from '../support/fixtures.js';
import { car } from '../support/data.js';

test.beforeEach(({ backend }) => {
  backend.tables.vehicles.push(
    car({ reg_ie: '221-G-10001', make: 'Toyota', model: 'Corolla' }),
    car({ reg_ie: '231-D-20002', make: 'Skoda', model: 'Octavia' }),
  );
});

test('search finds a car by plate or model, and the ✕ clears it', async ({ app, page }) => {
  await app.signIn('Vic');
  await app.openTab('stock');
  await expect(app.cards).toHaveCount(2);
  await page.locator('#search').fill('octavia');
  await expect(app.cards).toHaveCount(1);
  await page.locator('#search').fill('221g10001');
  await expect(app.cards).toHaveCount(1);
  await expect(app.card('221-G-10001')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(app.cards).toHaveCount(2);
});

test('text typed by staff is shown as text, never run as HTML', async ({ app, page, backend }) => {
  backend.tables.vehicles[0].notes = '<img src=x onerror="window.hacked=true"><b>key in office</b>';
  await app.signIn('Vic');
  await app.openTab('stock');
  await expect(app.card('221-G-10001').locator('.notes')).toContainText('<b>key in office</b>');
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('deleting a car needs a second tap', async ({ app, backend }) => {
  await app.signIn('Morgan');
  await app.openTab('stock');
  const card = app.card('221-G-10001');
  await card.locator('.card-more summary').click();
  const del = card.locator('[data-act=remove]');
  await del.click();
  await expect(del).toHaveText('Tap again to delete');
  expect(backend.tables.vehicles).toHaveLength(2);
  await del.click();
  await expect(card).toHaveCount(0);
  expect(backend.tables.vehicles).toHaveLength(1);
});

test('the page never scrolls sideways', async ({ app, page }) => {
  await app.signIn('Morgan');
  await app.openTab('stock');
  await expect(app.cards).toHaveCount(2);
  const extra = await page.evaluate(() => { window.scrollTo(500, 0); return window.scrollX; });
  expect(extra).toBe(0);
});
