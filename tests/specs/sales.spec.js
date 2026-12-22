import { test, expect } from '../support/fixtures.js';
import { car, soldCar, day } from '../support/data.js';

test('selling a car keeps the work already done on it', async ({ app, backend, staff }) => {
  const done = { full_state: 'done', full_by: staff.valeter.id, full_done_at: '2026-02-01T10:00:00Z', done_at: '2026-02-01T10:00:00Z' };
  backend.tables.vehicles.push(car({ reg_ie: '221-G-10001', ...done }));
  await app.signIn('Morgan');
  await app.openTab('stock');
  await app.card('221-G-10001').getByRole('button', { name: 'Mark sold' }).click();
  await app.form.locator('[name=delivery_date]').fill(day(1));
  await app.form.locator('[name=delivery_time]').fill('5PM');
  await app.form.locator('[name=seller]').fill('Morgan');
  await app.form.locator('#saveBtn').click();
  await expect(app.tab('sold')).toHaveAttribute('aria-selected', 'true');
  await expect(app.card('221-G-10001').locator('.delivery-box')).toContainText('5PM');
  expect(backend.tables.vehicles[0]).toMatchObject({
    status: 'in_prep', full_state: 'done', full_by: staff.valeter.id, full_done_at: '2026-02-01T10:00:00Z',
  });
});

test('deliveries are grouped by day, most urgent first', async ({ app, page, backend }) => {
  backend.tables.vehicles.push(
    soldCar({ reg_ie: '221-G-4', delivery_date: null }),
    soldCar({ reg_ie: '221-G-3', delivery_date: day(1) }),
    soldCar({ reg_ie: '221-G-1', delivery_date: day(-1) }),
    soldCar({ reg_ie: '221-G-2', delivery_date: day(0) }),
  );
  await app.signIn('Vic');
  await app.openTab('sold');
  await expect(page.locator('#list .deliv-group h3')).toHaveText([/^Overdue/, /^Today/, /^Tomorrow/, /^No delivery date yet/]);
});

test('Delivered is offered on the day, not before, and can be undone', async ({ app, page, backend }) => {
  backend.tables.vehicles.push(
    soldCar({ reg_ie: '221-G-2', delivery_date: day(0), full_state: 'done', done_at: '2026-02-01T10:00:00Z' }),
    soldCar({ reg_ie: '221-G-5', delivery_date: day(5) }),
  );
  await app.signIn('Morgan');
  await app.openTab('sold');
  await expect(app.card('221-G-5')).toBeVisible();
  await expect(app.card('221-G-5').locator('[data-act=deliver]')).toHaveCount(0);
  await app.card('221-G-2').locator('[data-act=deliver]').click();
  await expect(app.card('221-G-2')).toHaveCount(0);
  expect(backend.tables.vehicles[0].status).toBe('delivered');
  await page.locator('#toasts').getByRole('button', { name: 'Undo' }).click();
  await expect(app.card('221-G-2')).toBeVisible();
  expect(backend.tables.vehicles[0].status).toBe('in_prep');
});

test('delivering a car with jobs still to do needs a second tap', async ({ app, backend }) => {
  backend.tables.vehicles.push(soldCar({ reg_ie: '221-G-2', delivery_date: day(0) }));
  await app.signIn('Morgan');
  await app.openTab('sold');
  const deliver = app.card('221-G-2').locator('[data-act=deliver]');
  await deliver.click();
  await expect(deliver).toHaveText('Not finished — tap again');
  expect(backend.tables.vehicles[0].status).toBe('in_prep');
  await deliver.click();
  await expect(app.card('221-G-2')).toHaveCount(0);
  expect(backend.tables.vehicles[0].status).toBe('delivered');
});
