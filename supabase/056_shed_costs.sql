-- =====================================================================
-- M6 Motors — Valet shed costs (asked for by Bart)
-- Run once: SQL Editor → New query → paste → Run. Safe to run again.
-- (Replaces profiles_guard from 048.)
-- =====================================================================
-- Every euro spent on the valet shed (products, equipment, cloths, repairs…),
-- with month and year totals in the app (€ button in the top bar).
-- Money: only people with profiles.shed_costs (Team screen switch "💶 Valet
-- shed costs") can see or change it — not every admin, not the valet team.

alter table public.profiles add column if not exists shed_costs boolean not null default false;

create or replace function public.can_shed_costs() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select shed_costs from profiles where id = auth.uid()), false)
$$;

create table if not exists public.shed_costs (
  id          bigint generated always as identity primary key,
  spent_on    date not null default current_date,
  category    text not null default 'products'
              check (category in ('products', 'equipment', 'cloths', 'repairs', 'utilities', 'other')),
  description text not null check (btrim(description) <> ''),
  supplier    text not null default '',
  amount      numeric(10,2) not null check (amount >= 0 and amount < 1000000),
  note        text not null default '',
  created_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz
);

create index if not exists shed_costs_spent_on_idx on public.shed_costs (spent_on);

-- Who / when can't be faked
create or replace function public.shed_costs_stamp() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    new.updated_by := null;
    new.updated_at := null;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_by := auth.uid();
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists shed_costs_stamp on public.shed_costs;
create trigger shed_costs_stamp before insert or update on public.shed_costs
  for each row execute function public.shed_costs_stamp();

alter table public.shed_costs enable row level security;
drop policy if exists "shed costs read"   on public.shed_costs;
drop policy if exists "shed costs add"    on public.shed_costs;
drop policy if exists "shed costs edit"   on public.shed_costs;
drop policy if exists "shed costs delete" on public.shed_costs;
create policy "shed costs read"   on public.shed_costs for select to authenticated using (public.can_shed_costs());
create policy "shed costs add"    on public.shed_costs for insert to authenticated with check (public.can_shed_costs());
create policy "shed costs edit"   on public.shed_costs for update to authenticated using (public.can_shed_costs()) with check (public.can_shed_costs());
create policy "shed costs delete" on public.shed_costs for delete to authenticated using (public.can_shed_costs());

-- Only admins switch it on for someone (same as the other Team switches)
create or replace function public.profiles_guard() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_admin() and (
       new.is_admin        is distinct from old.is_admin
    or new.services        is distinct from old.services
    or new.handles_sold    is distinct from old.handles_sold
    or new.sold_alerts     is distinct from old.sold_alerts
    or new.can_dent        is distinct from old.can_dent
    or new.can_bodyshop    is distinct from old.can_bodyshop
    or new.show_count      is distinct from old.show_count
    or new.loan_alerts     is distinct from old.loan_alerts
    or new.does_refresh    is distinct from old.does_refresh
    or new.can_testdrive   is distinct from old.can_testdrive
    or new.can_finish_dent is distinct from old.can_finish_dent
    or new.issue_alerts    is distinct from old.issue_alerts
    or new.pay_full        is distinct from old.pay_full
    or new.supply_alerts   is distinct from old.supply_alerts
    or new.shed_costs      is distinct from old.shed_costs) then
    raise exception 'Only admins can change this' using errcode = '42501';
  end if;
  if auth.uid() is not null and not public.is_system_admin()
     and new.system_admin is distinct from old.system_admin then
    raise exception 'Only the system admin can change this' using errcode = '42501';
  end if;
  new.id := old.id;
  new.created_at := old.created_at;
  return new;
end $$;

-- Bart gets it (turn others on from the Team screen)
update public.profiles set shed_costs = true
where display_name ilike 'bart%'
  and not exists (select 1 from public.profiles where shed_costs);

select display_name, shed_costs from public.profiles where shed_costs order by display_name;
