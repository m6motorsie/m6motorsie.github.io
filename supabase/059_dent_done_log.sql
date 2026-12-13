-- 059: Dent "Done" leaves a trace.
--   • a work log line on the car: "🔨 Dent done — <where the dent was>", stamped with who tapped Done
--   • a history_events line (kind 'dent'), kept even when the car is deleted, for the
--     Dent tab's count by month / year. Everyone on staff can read the dent lines
--     (the other history lines stay admin-only).
-- Undo (the dent put back exactly as it was) takes both lines off again.
-- Run after 058_doe_nct_and_bart.sql. Safe to run again.

alter table public.history_events drop constraint if exists history_events_kind_check;
alter table public.history_events add constraint history_events_kind_check
  check (kind in ('sold', 'delivered', 'viewing', 'dent'));
-- the dent_since of the job that was finished (to recognise an Undo)
alter table public.history_events add column if not exists ref_at timestamptz;

drop policy if exists "staff read dent history" on public.history_events;
create policy "staff read dent history" on public.history_events for select
  using (kind = 'dent' and public.is_staff());

create or replace function public.vehicles_dent_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Done: taken off the Dent list
  if old.dent_since is not null and new.dent_since is null then
    insert into vehicle_work_log (vehicle_id, note, created_by)
    values (new.id,
      '🔨 Dent done' || case when btrim(coalesce(old.dent_notes, '')) <> '' then ' — ' || btrim(old.dent_notes) else '' end,
      auth.uid());
    insert into history_events (kind, vehicle_id, at, make, model, reg_ie, reg_imp, by_id, note, ref_at)
    values ('dent', new.id, now(), coalesce(new.make, ''), coalesce(new.model, ''),
            coalesce(new.reg_ie, ''), coalesce(new.reg_imp, ''), auth.uid(),
            btrim(coalesce(old.dent_notes, '')), old.dent_since)
    on conflict do nothing;
  -- Undo: the same dent put back
  elsif old.dent_since is null and new.dent_since is not null then
    delete from history_events
    where kind = 'dent' and vehicle_id = new.id and ref_at = new.dent_since
      and at > now() - interval '10 minutes';
    if found then
      delete from vehicle_work_log
      where vehicle_id = new.id and note like '🔨 Dent done%'
        and created_at > now() - interval '10 minutes';
    end if;
  end if;
  return null;
end $$;

drop trigger if exists vehicles_dent_done on public.vehicles;
create trigger vehicles_dent_done after update of dent_since on public.vehicles
  for each row execute function public.vehicles_dent_done();
