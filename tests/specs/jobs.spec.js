import { test, expect } from '../support/fixtures.js';
import { car } from '../support/data.js';

const PLATE = '221-G-10001';

test('start and finish a Full Valet: the car moves to In prep and back to Stock', async ({ app, backend, staff }) => {
  backend.tables.vehicles.push(car({ reg_ie: PLATE }));
  await app.signIn('Vic');
  await app.openTab('stock');
  await app.card(PLATE).getByRole('button', { name: 'Start Full Valet' }).click();
  await expect(app.tab('in_prep')).toHaveAttribute('aria-selected', 'true');
  await app.card(PLATE).getByRole('button', { name: 'Finish Full Valet' }).click();
  await expect(app.tab('stock')).toHaveAttribute('aria-selected', 'true');
  await expect(app.card(PLATE)).toContainText('All services done');
  const saved = backend.tables.vehicles[0];
  expect(saved).toMatchObject({ full_state: 'done', full_by: staff.valeter.id });
  expect(saved.full_done_at).toBeTruthy();
});

test('a job someone else finished is locked', async ({ app, backend, staff }) => {
  backend.tables.vehicles.push(car({
    reg_ie: PLATE, full_state: 'done', full_by: staff.otherValeter.id, full_done_at: '2026-02-01T10:00:00Z', done_at: '2026-02-01T10:00:00Z',
  }));
  await app.signIn('Vic');
  await app.openTab('stock');
  await app.card(PLATE).locator('.svc.locked').click();
  await expect(app.toast(/Full Valet is Sam’s job/)).toBeVisible();
  expect(backend.writes.filter(w => w.table === 'vehicles')).toHaveLength(0);
});

test('undoing your own finished job needs a second tap', async ({ app, backend, staff }) => {
  backend.tables.vehicles.push(car({
    reg_ie: PLATE, full_state: 'done', full_by: staff.valeter.id, full_done_at: '2026-02-01T10:00:00Z', done_at: '2026-02-01T10:00:00Z',
  }));
  await app.signIn('Vic');
  await app.openTab('stock');
  const job = app.card(PLATE).locator('[data-act=svc]');
  await job.click();
  await expect(job).toHaveText('Tap again to reset');
  expect(backend.tables.vehicles[0].full_state).toBe('done');
  await job.click();
  await expect(app.card(PLATE).getByRole('button', { name: 'Start Full Valet' })).toBeVisible();
  expect(backend.tables.vehicles[0].full_state).toBe('pending');
});

test('if saving fails, the job goes back to how it was', async ({ app, backend }) => {
  backend.tables.vehicles.push(car({ reg_ie: PLATE }));
  await app.signIn('Vic');
  await app.openTab('stock');
  backend.failNext = { method: 'PATCH', table: 'vehicles', message: 'Connection lost' };
  await app.card(PLATE).getByRole('button', { name: 'Start Full Valet' }).click();
  await expect(app.toast('Connection lost')).toBeVisible();
  await expect(app.card(PLATE).getByRole('button', { name: 'Start Full Valet' })).toBeVisible();
});
