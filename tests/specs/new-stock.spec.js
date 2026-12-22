import { test, expect } from '../support/fixtures.js';
import { car } from '../support/data.js';

test.beforeEach(async ({ app, page, backend }) => {
  backend.tables.vehicles.push(car({ reg_ie: '221-G-10001' }));
  await app.signIn('Morgan');
  await app.openTab('stock');
  await page.locator('#fab').click();
  await expect(app.form).toBeVisible();
});

const save = app => app.form.locator('#saveBtn').click();
const all = app => app.form.locator('#svcPills').getByText('All', { exact: true }).click();
const error = app => app.form.locator('#formError');
const added = backend => backend.writes.filter(w => w.table === 'vehicles' && w.method === 'POST');

test('a car needs at least one registration', async ({ app, backend }) => {
  await all(app);
  await save(app);
  await expect(error(app)).toHaveText('Enter at least one registration (IRL or IMP).');
  expect(added(backend)).toHaveLength(0);
});

test('a car needs at least one service', async ({ app, backend }) => {
  await app.form.locator('[name=reg_ie]').fill('231-G-20002');
  await save(app);
  await expect(error(app)).toContainText('Choose the services this car needs');
  expect(added(backend)).toHaveLength(0);
});

for (const typed of ['221-G-10001', '221g10001', '221 G 10001']) {
  test(`the same plate typed as "${typed}" is refused as a duplicate`, async ({ app, backend }) => {
    await app.form.locator('[name=reg_ie]').fill(typed);
    await all(app);
    await save(app);
    await expect(error(app)).toContainText('is already in the app — Stock tab');
    expect(added(backend)).toHaveLength(0);
  });
}

test('"All" adds the cleaning jobs only, and the car lands in Stock', async ({ app, backend }) => {
  await app.form.locator('[name=reg_ie]').fill('231-G-20002');
  await app.form.locator('[name=make]').fill('Skoda');
  await app.form.locator('[name=model]').fill('Octavia');
  await all(app);
  await save(app);
  await expect(app.toast('Vehicle added')).toBeVisible();
  await expect(app.card('231-G-20002')).toContainText('Octavia');
  expect(added(backend)[0].body).toMatchObject({ status: 'stock', services: ['first', 'polish', 'full'] });
});

test('if the database refuses the car, the form stays open with what was typed', async ({ app, backend }) => {
  backend.failNext = { method: 'POST', table: 'vehicles', message: 'duplicate_plate: That car is already in the app' };
  await app.form.locator('[name=reg_ie]').fill('231-G-20002');
  await all(app);
  await save(app);
  await expect(error(app)).toHaveText('That car is already in the app');
  await expect(app.form.locator('[name=reg_ie]')).toHaveValue('231-G-20002');
  await expect(app.form.locator('#saveBtn')).toBeEnabled();
});
