import { test, expect } from '../support/fixtures.js';

test('staff sign in with their name, not an email', async ({ app, page }) => {
  await app.signIn('Vic');
  await expect(app.tab('stock')).toBeVisible();
  await expect(page.locator('#loginScreen')).toBeHidden();
});

test('a wrong password shows a clear message and stays on the sign-in screen', async ({ app, page }) => {
  await app.signIn('Vic', 'not-the-password');
  await expect(page.locator('#loginError')).toHaveText('Wrong name or password.');
  await expect(page.locator('#appScreen')).toBeHidden();
});

test('admin screens and actions are not offered to a valeter', async ({ app, page, backend }) => {
  const { car } = await import('../support/data.js');
  backend.tables.vehicles.push(car());
  await app.signIn('Vic');
  await app.openTab('stock');
  await expect(app.card('221-G-10001')).toBeVisible();
  for (const id of ['#teamBtn', '#reportBtn', '#overviewBtn', '#fab']) await expect(page.locator(id)).toBeHidden();
  await expect(app.tab('delivered')).toBeHidden();
  await expect(app.card('221-G-10001').getByText('Mark sold')).toHaveCount(0);
  await expect(app.card('221-G-10001').locator('.card-more')).toHaveCount(0);
});
