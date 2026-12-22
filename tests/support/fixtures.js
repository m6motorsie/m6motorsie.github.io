import { test as base, expect } from '@playwright/test';
import { FakeBackend, PASSWORD } from './fake-backend.js';
import { people } from './data.js';

// Page object for the app: what a person on the yard does, in their words.
class DealerApp {
  constructor(page) { this.page = page; }

  async signIn(name, password = PASSWORD) {
    await this.page.goto('/');
    await this.page.getByLabel('Name').fill(name);
    await this.page.getByLabel('Password').fill(password);
    await this.page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }

  async openTab(key) {
    // Data loaded (sales managers then start on the Overview, everyone else on the tabs)
    await expect(this.page.locator('#list')).not.toContainText('Loading…');
    if (await this.page.locator('#overviewView').isVisible()) await this.page.getByRole('button', { name: 'Back' }).click();
    await this.tab(key).click();
    await expect(this.tab(key)).toHaveAttribute('aria-selected', 'true');
  }

  tab(key) { return this.page.locator(`.tabs [data-tab="${key}"]`); }
  card(plate) { return this.page.locator('#list .card').filter({ hasText: plate }); }
  get cards() { return this.page.locator('#list .card'); }
  get form() { return this.page.locator('#vform'); }
  toast(text) { return this.page.locator('#toasts').getByText(text); }
}

export const test = base.extend({
  staff: async ({}, use) => use(people()),
  backend: async ({ staff }, use) => {
    const backend = new FakeBackend({ profiles: Object.values(staff) });
    await use(backend);
    expect(backend.escaped, 'no request may leave the test').toEqual([]);
  },
  app: async ({ page, backend }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await backend.attach(page);
    await use(new DealerApp(page));
    expect(errors, 'no JavaScript errors on the page').toEqual([]);
  },
});
export { expect };
