-- M6 Motors — a notification when a car is marked sold.
-- Run after 060_polish_direct_and_asked_by.sql. Safe to run again.
--   • profiles.sale_alerts (Team screen, "💰 New sale notifications"):
--     a push the moment a car is marked sold (Mark sold, or New stock → Already sold),
--     to everyone with the switch on except whoever marked it.
--   • Starts on for the system admin and for the people who already get the sold-car
--     notifications or prepare sold cars — change it per person on the Team screen.
-- Then redeploy the Edge Function (swift-responder) with supabase/functions/notify/index.ts.

alter table public.profiles add column if not exists sale_alerts boolean not null default false;

-- sold_at is set by the database when a car leaves Stock (schema / 020)
create or replace function public.vehicles_notify_sold() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sold_at is not null and (tg_op = 'INSERT' or old.sold_at is null) then
    perform public.call_notify(jsonb_build_object(
      'vehicle_id', new.id, 'event', 'car_sold',
      'by', coalesce(auth.uid(), new.created_by)));
  end if;
  return null;
exception when others then
  raise warning 'vehicles_notify_sold failed: %', sqlerrm;
  return null;
end $$;

drop trigger if exists vehicles_notify_sold on public.vehicles;
create trigger vehicles_notify_sold after insert or update of sold_at on public.vehicles
  for each row execute function public.vehicles_notify_sold();

-- ---------- Profiles: only admins change jobs / switches (058 + sale_alerts) ----------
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
    or new.doe_nct         is distinct from old.doe_nct
    or new.sale_alerts     is distinct from old.sale_alerts) then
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

-- First time only: switch it on for the people who follow the sold cars
update public.profiles set sale_alerts = true
where (system_admin or sold_alerts or handles_sold)
  and not exists (select 1 from public.profiles where sale_alerts);

select display_name, sale_alerts from public.profiles order by sale_alerts desc, display_name;
