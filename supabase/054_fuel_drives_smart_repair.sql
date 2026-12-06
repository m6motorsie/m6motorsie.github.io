-- M6 Motors — fuel level, stock cars that need a drive, and the Smart Repair list.
-- Run after 053_powertrain_admin_only.sql. Safe to run again.
--
-- 1. Fuel: like the battery (052) — a fuel gauge next to the plate on every car
--    that isn't fully electric; anyone on staff taps Full / Half / Low / Empty.
--    Who / when stamped here; each change goes on the car's work log.
-- 2. Drives: a stock car sitting 30+ days without a drive is flagged for the
--    sales team (app + 8am push). "🚗 Driven" (sales team) or coming back from a
--    test drive resets the clock (last_drive_at, stamped here).
-- 3. Smart Repair (Andrej): a job like Polish — the sales managers ask for it
--    with what to repair (smart_note); whoever has Smart Repair ticked can
--    suggest one, which the sales managers approve or turn down.

-- ---------- 1. Fuel ----------
alter table public.vehicles
  add column if not exists fuel_level text,                       -- null = not checked yet
  add column if not exists fuel_at    timestamptz,
  add column if not exists fuel_by    uuid references public.profiles(id) on delete set null;

do $$
begin
  alter table public.vehicles add constraint vehicles_fuel_level_check
    check (fuel_level is null or fuel_level in ('full', 'half', 'low', 'empty'));
exception when duplicate_object then null;
end $$;

create or replace function public.vehicles_fuel_stamp() returns trigger
language plpgsql as $$
begin
  if new.fuel_level is distinct from old.fuel_level then
    if new.fuel_level is null then
      new.fuel_at := null; new.fuel_by := null;
    else
      new.fuel_at := now(); new.fuel_by := coalesce(auth.uid(), new.fuel_by);
    end if;
  else
    new.fuel_at := old.fuel_at; new.fuel_by := old.fuel_by;
  end if;
  return new;
end $$;

drop trigger if exists vehicles_fuel_stamp on public.vehicles;
create trigger vehicles_fuel_stamp before update on public.vehicles
  for each row execute function public.vehicles_fuel_stamp();

create or replace function public.vehicles_fuel_to_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.fuel_level is not null and new.fuel_level is distinct from old.fuel_level then
    insert into vehicle_work_log (vehicle_id, note, created_by)
    values (new.id, '⛽ Fuel: ' || initcap(new.fuel_level), coalesce(auth.uid(), new.fuel_by));
  end if;
  return null;
end $$;

drop trigger if exists vehicles_fuel_to_log on public.vehicles;
create trigger vehicles_fuel_to_log after update of fuel_level on public.vehicles
  for each row execute function public.vehicles_fuel_to_log();

-- ---------- 2. Drives ----------
alter table public.vehicles
  add column if not exists last_drive_at timestamptz,             -- null = not driven since it arrived
  add column if not exists last_drive_by uuid references public.profiles(id) on delete set null;

-- Back from a test drive counts as a drive; "Driven" is the sales team's.
-- (Named to run before vehicles_testdrive_guard, which clears testdrive_by.)
create or replace function public.vehicles_drive_stamp() returns trigger
language plpgsql as $$
begin
  if old.testdrive_since is not null and new.testdrive_since is null then
    new.last_drive_at := now();
    new.last_drive_by := coalesce(old.testdrive_by, auth.uid());
  elsif new.last_drive_at is distinct from old.last_drive_at then
    if auth.uid() is not null and not public.can_testdrive() and not public.is_admin() then
      raise exception 'Only the sales team can mark a car as driven' using errcode = '42501';
    end if;
    new.last_drive_at := now();
    new.last_drive_by := coalesce(auth.uid(), new.last_drive_by);
  else
    new.last_drive_by := old.last_drive_by;
  end if;
  return new;
end $$;

drop trigger if exists vehicles_drive_stamp on public.vehicles;
create trigger vehicles_drive_stamp before update on public.vehicles
  for each row execute function public.vehicles_drive_stamp();

-- "Driven" → the work log (a test drive already logs itself, 028)
create or replace function public.vehicles_drive_to_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.last_drive_at is distinct from old.last_drive_at and old.testdrive_since is null then
    insert into vehicle_work_log (vehicle_id, note, created_by)
    values (new.id, '🚗 Taken for a drive', coalesce(auth.uid(), new.last_drive_by));
  end if;
  return null;
end $$;

drop trigger if exists vehicles_drive_to_log on public.vehicles;
create trigger vehicles_drive_to_log after update of last_drive_at on public.vehicles
  for each row execute function public.vehicles_drive_to_log();

-- ---------- 3. Smart Repair ----------
alter table public.vehicles
  add column if not exists smart_state        text not null default 'pending',
  add column if not exists smart_by           uuid references public.profiles(id) on delete set null,
  add column if not exists smart_done_at      timestamptz,
  add column if not exists smart_note         text not null default '',
  add column if not exists smart_suggested_at timestamptz,
  add column if not exists smart_suggested_by uuid references public.profiles(id) on delete set null,
  add column if not exists smart_suggest_note text not null default '';

alter table public.vehicles drop constraint if exists vehicles_smart_state_check;
alter table public.vehicles add constraint vehicles_smart_state_check
  check (smart_state in ('pending', 'doing', 'done'));

-- The job keys (used by the job checks and the completions log)
create or replace function public.service_keys() returns text[]
language sql immutable as $$
  select array['first', 'full', 'polish', 'decrome', 'windscreen', 'repair', 'bodykit', 'smart']
$$;

alter table public.vehicles drop constraint if exists vehicles_services_check;
alter table public.vehicles add constraint vehicles_services_check
  check (services <@ array['first', 'full', 'polish', 'decrome', 'windscreen', 'repair', 'bodykit', 'smart']);

alter table public.profiles drop constraint if exists profiles_services_check;
alter table public.profiles add constraint profiles_services_check
  check (services <@ array['first', 'full', 'polish', 'decrome', 'windscreen', 'repair', 'bodykit', 'smart']);

-- What to repair: managers. A suggestion: the smart repair person (or managers). Who / when stamped here.
create or replace function public.vehicles_smart_guard() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.smart_note is distinct from old.smart_note then
      raise exception 'Only managers can change what to repair' using errcode = '42501';
    end if;
    if (new.smart_suggested_at is null) is distinct from (old.smart_suggested_at is null)
       or new.smart_suggest_note is distinct from old.smart_suggest_note then
      if not exists (select 1 from public.profiles p where p.id = auth.uid() and 'smart' = any(p.services)) then
        raise exception 'Only the smart repair team can suggest a repair' using errcode = '42501';
      end if;
    end if;
  end if;
  if new.smart_suggested_at is not null and old.smart_suggested_at is null then
    new.smart_suggested_at := now();
    new.smart_suggested_by := coalesce(auth.uid(), new.smart_suggested_by);
  elsif new.smart_suggested_at is null then
    new.smart_suggested_by := null;
    new.smart_suggest_note := '';
  else
    new.smart_suggested_at := old.smart_suggested_at;
    new.smart_suggested_by := old.smart_suggested_by;
  end if;
  -- Smart Repair added to the car: the suggestion has its answer
  if 'smart' = any(new.services) and not ('smart' = any(old.services)) then
    new.smart_suggested_at := null;
    new.smart_suggested_by := null;
    new.smart_suggest_note := '';
  end if;
  return new;
end $$;

drop trigger if exists vehicles_smart_guard on public.vehicles;
create trigger vehicles_smart_guard before update on public.vehicles
  for each row execute function public.vehicles_smart_guard();

create or replace function public.notify_smart() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if 'smart' = any(new.services) and new.status <> 'delivered'
     and (tg_op = 'INSERT' or not ('smart' = any(old.services))) then
    perform public.call_notify(jsonb_build_object('vehicle_id', new.id, 'event', 'smart_requested'));
  end if;
  if tg_op = 'UPDATE' and new.smart_suggested_at is not null and old.smart_suggested_at is null then
    perform public.call_notify(jsonb_build_object('vehicle_id', new.id, 'event', 'smart_suggested'));
  end if;
  return null;
exception when others then
  raise warning 'notify_smart failed: %', sqlerrm;
  return null;
end $$;

drop trigger if exists vehicles_notify_smart on public.vehicles;
create trigger vehicles_notify_smart after insert or update of services, smart_suggested_at on public.vehicles
  for each row execute function public.notify_smart();

-- Who has Smart Repair ticked (tick it for Andrej on the Team screen)
select display_name, services from public.profiles where 'smart' = any(services) order by display_name;
