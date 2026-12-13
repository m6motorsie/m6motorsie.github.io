-- 058: for Bart —
--   (1) "✓ Delivered" button: profiles.can_deliver (the sales team can already)
--   (2) Overview screen: profiles.see_overview (the sales managers see it already)
--   (3) DOE / NCT bookings list: table doe_nct, only profiles.doe_nct can read / write
-- Three switches on the Team screen; this turns all three on for Bart.
-- (Replaces profiles_guard from 056 and vehicles_deliver_guard from 036.)

alter table public.profiles add column if not exists can_deliver  boolean not null default false;
alter table public.profiles add column if not exists see_overview boolean not null default false;
alter table public.profiles add column if not exists doe_nct      boolean not null default false;

create or replace function public.can_doe_nct() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select doe_nct from profiles where id = auth.uid()), false)
$$;

create or replace function public.can_deliver() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select can_deliver from profiles where id = auth.uid()), false)
$$;

-- (1) Delivered: the sales team or anyone with can_deliver
create or replace function public.vehicles_deliver_guard() returns trigger
language plpgsql as $$
begin
  if auth.uid() is null then return new; end if;
  if new.status = 'delivered' and old.status is distinct from 'delivered'
     and not (public.can_testdrive() or public.can_deliver()) then
    raise exception 'Only the sales team can mark a car delivered' using errcode = '42501';
  end if;
  if old.status = 'delivered' and new.status is distinct from 'delivered'
     and not (public.can_testdrive() or public.can_deliver() or public.is_admin()) then
    raise exception 'Only the sales team or a manager can reopen a delivered car' using errcode = '42501';
  end if;
  return new;
end $$;

-- (3) DOE / NCT bookings. Plate and car are copied in, so the line stays
-- readable after the car is delivered or deleted.
create table if not exists public.doe_nct (
  id          bigint generated always as identity primary key,
  vehicle_id  uuid references public.vehicles(id) on delete set null,
  kind        text not null default 'doe' check (kind in ('doe', 'nct')),
  plate       text not null check (btrim(plate) <> ''),
  car         text not null default '',
  due_at      timestamptz not null,
  note        text not null default '',
  booked_by   uuid default auth.uid() references public.profiles(id) on delete set null,
  booked_at   timestamptz not null default now(),
  done_at     timestamptz,
  done_by     uuid references public.profiles(id) on delete set null,
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz
);

create index if not exists doe_nct_due_idx on public.doe_nct (due_at);

-- Who booked it / who marked it done can't be faked
create or replace function public.doe_nct_stamp() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.booked_by := coalesce(auth.uid(), new.booked_by);
    new.booked_at := now();
    new.updated_by := null;
    new.updated_at := null;
    if new.done_at is not null then new.done_at := now(); new.done_by := auth.uid(); end if;
  else
    new.booked_by := old.booked_by;
    new.booked_at := old.booked_at;
    if new.done_at is null then
      new.done_by := null;
    elsif old.done_at is null then
      new.done_at := now(); new.done_by := auth.uid();
    else
      new.done_at := old.done_at; new.done_by := old.done_by;
    end if;
    if row(new.kind, new.plate, new.car, new.due_at, new.note, new.vehicle_id)
       is distinct from row(old.kind, old.plate, old.car, old.due_at, old.note, old.vehicle_id) then
      new.updated_by := auth.uid();
      new.updated_at := now();
    else
      new.updated_by := old.updated_by;
      new.updated_at := old.updated_at;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists doe_nct_stamp on public.doe_nct;
create trigger doe_nct_stamp before insert or update on public.doe_nct
  for each row execute function public.doe_nct_stamp();

alter table public.doe_nct enable row level security;
drop policy if exists "doe nct read"   on public.doe_nct;
drop policy if exists "doe nct add"    on public.doe_nct;
drop policy if exists "doe nct edit"   on public.doe_nct;
drop policy if exists "doe nct delete" on public.doe_nct;
create policy "doe nct read"   on public.doe_nct for select to authenticated using (public.can_doe_nct());
create policy "doe nct add"    on public.doe_nct for insert to authenticated with check (public.can_doe_nct());
create policy "doe nct edit"   on public.doe_nct for update to authenticated using (public.can_doe_nct()) with check (public.can_doe_nct());
create policy "doe nct delete" on public.doe_nct for delete to authenticated using (public.can_doe_nct());

-- Only admins switch these on for someone (same as the other Team switches)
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
    or new.shed_costs      is distinct from old.shed_costs
    or new.can_deliver     is distinct from old.can_deliver
    or new.see_overview    is distinct from old.see_overview
    or new.doe_nct         is distinct from old.doe_nct) then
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

-- Bart gets all three (change them on the Team screen)
update public.profiles set can_deliver = true, see_overview = true, doe_nct = true
where display_name ilike 'bart%';

select display_name, can_deliver, see_overview, doe_nct from public.profiles
where can_deliver or see_overview or doe_nct order by display_name;
