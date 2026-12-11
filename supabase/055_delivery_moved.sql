-- =====================================================================
-- M6 Motors — tell people when a sold car's delivery date changes
-- Run once: SQL Editor → New query → paste → Run. Safe to run again.
-- =====================================================================
-- A customer moves the handover, a manager changes the date in the app, and
-- nobody notices — the team preps a car that isn't going out. Now the change
-- is stamped (from which day, who, when), written to the car's work log and
-- pushed (event delivery_moved) to the sold-cars people and to anyone working
-- on the car. The card shows "📅 MOVED · was …" for 3 days.

alter table public.vehicles
  add column if not exists delivery_moved_at   timestamptz,
  add column if not exists delivery_moved_by   uuid references public.profiles(id) on delete set null,
  add column if not exists delivery_moved_from date,
  add column if not exists delivery_moved_from_time text;

-- Before update: stamp a change of day on a sold car that already had a day
create or replace function public.vehicles_delivery_moved() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from 'in_prep' then
    -- back in Stock / delivered: forget it
    new.delivery_moved_at := null;
    new.delivery_moved_by := null;
    new.delivery_moved_from := null;
    new.delivery_moved_from_time := null;
  elsif old.status = 'in_prep' and old.delivery_date is not null
        and new.delivery_date is distinct from old.delivery_date then
    new.delivery_moved_at := now();
    new.delivery_moved_by := auth.uid();
    new.delivery_moved_from := old.delivery_date;
    new.delivery_moved_from_time := coalesce(old.delivery_time, '');
  elsif auth.uid() is not null then
    -- nobody can fake these
    new.delivery_moved_at := old.delivery_moved_at;
    new.delivery_moved_by := old.delivery_moved_by;
    new.delivery_moved_from := old.delivery_moved_from;
    new.delivery_moved_from_time := old.delivery_moved_from_time;
  end if;
  return new;
end $$;

drop trigger if exists vehicles_delivery_moved on public.vehicles;
create trigger vehicles_delivery_moved before update on public.vehicles
  for each row execute function public.vehicles_delivery_moved();

-- After update: work log line + push
create or replace function public.vehicles_delivery_moved_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.delivery_moved_at is not null and new.delivery_moved_at is distinct from old.delivery_moved_at then
    insert into vehicle_work_log (vehicle_id, note, created_by)
    values (new.id,
      '📅 Delivery moved: ' || to_char(new.delivery_moved_from, 'Dy DD Mon') || ' → '
        || coalesce(to_char(new.delivery_date, 'Dy DD Mon'), 'no date yet'),
      coalesce(auth.uid(), new.delivery_moved_by));
    perform public.call_notify(jsonb_build_object('vehicle_id', new.id, 'event', 'delivery_moved'));
  end if;
  return null;
end $$;

drop trigger if exists vehicles_delivery_moved_notify on public.vehicles;
create trigger vehicles_delivery_moved_notify after update of delivery_date on public.vehicles
  for each row execute function public.vehicles_delivery_moved_notify();

select count(*) as sold_cars_with_a_date from public.vehicles where status = 'in_prep' and delivery_date is not null;
