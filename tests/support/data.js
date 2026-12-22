// Made-up people and cars. No real plates, customers or staff.
import { randomUUID } from 'node:crypto';

const person = (name, extra = {}) => ({
  id: randomUUID(), display_name: name, email: `${name.toLowerCase()}@m6.local`, is_admin: false, system_admin: false,
  can_testdrive: false, does_refresh: false, handles_sold: false, can_dent: false, can_bodyshop: false, services: [], ...extra,
});

export const people = () => ({
  manager: person('Morgan', { is_admin: true, can_testdrive: true }),
  valeter: person('Vic', { services: ['full'] }),
  otherValeter: person('Sam', { services: ['full'] }),
});

const LONG_AGO = '2026-01-10T09:00:00Z';

export const car = (extra = {}) => ({
  id: randomUUID(), status: 'stock', reg_ie: '221-G-10001', reg_imp: null, make: 'Toyota', model: 'Corolla', color: 'Blue', notes: '',
  services: ['full'], urgent: false, stock_status: 'in_stock', hold: null, photo_path: null, ready_state: 'pending',
  first_state: 'pending', polish_state: 'pending', full_state: 'pending', bodykit_state: 'pending', smart_state: 'pending',
  created_at: LONG_AGO, updated_at: LONG_AGO, sold_at: null, done_at: null, delivered_at: null, ...extra,
});

export const soldCar = (extra = {}) => car({ status: 'in_prep', sold_at: '2026-02-01T09:00:00Z', ...extra });

// A plain local day, like the app stores delivery dates
export const day = offset => {
  const d = new Date(Date.now() + offset * 864e5);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin' }).format(d);
};
