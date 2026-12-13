-- 060: Polish without waiting for approval + who asked for it.
--   • The polish team (Polish ticked on the Team screen, e.g. Lucas) can put a car
--     straight on the Polish list (adds 'polish' to the car's jobs + what to polish).
--     No suggestion / approval step any more for polish.
--   • polish_asked_by / _at and smart_asked_by / _at: who put the car on the list and
--     when, stamped here (can't be faked). Shown on the Polish / Smart repair lists.
-- Run after 059_dent_done_log.sql. Safe to run again.
-- (Replaces vehicles_services_guard from 036 and vehicles_polish_guard from 044.)

alter table public.vehicles
  add column if not exists polish_asked_by uuid references public.profiles(id) on delete set null,
  add column if not exists polish_asked_at timestamptz,
  add column if not exists smart_asked_by  uuid references public.profiles(id) on delete set null,
  add column if not exists smart_asked_at  timestamptz;

create or replace function public.on_polish_team() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select 'polish' = any(services) from profiles where id = auth.uid()), false)
$$;

-- true when this update only adds 'polish' to the car's jobs
create or replace function public.only_adds_polish(o text[], n text[]) returns boolean
language sql immutable as $$
  select not ('polish' = any(o)) and 'polish' = any(n)
    and (select coalesce(array_agg(x order by x), '{}') from unnest(n) x where x <> 'polish')
      = (select coalesce(array_agg(x order by x), '{}') from unnest(o) x)
$$;

create or replace function public.vehicles_services_guard() returns trigger
language plpgsql as $$
declare
  k text;
  drops_first boolean;
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  -- Full Valet finished now, First Clean never started: it may be taken off
  drops_first := 'first' = any(old.services)
    and new.services = array_remove(old.services, 'first')
    and old.first_state = 'pending' and new.first_state = 'pending'
    and new.full_state = 'done' and old.full_state is distinct from 'done';
  if new.services is distinct from old.services and not drops_first
     and not (public.on_polish_team() and public.only_adds_polish(old.services, new.services)) then
    raise exception 'Only managers can change the jobs a car needs' using errcode = '42501';
  end if;
  foreach k in array public.service_keys() loop
    if not (k = any(new.services))
       and (to_jsonb(new) ->> (k || '_state')) is distinct from (to_jsonb(old) ->> (k || '_state')) then
      raise exception 'That job wasn''t asked for on this car' using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;

-- What to polish: managers, or the polish team when they put the car on the list.
-- A suggestion (old way, still allowed): the polish team. Who / when stamped here.
create or replace function public.vehicles_polish_guard() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.polish_note is distinct from old.polish_note
       and not (public.on_polish_team() and public.only_adds_polish(old.services, new.services)) then
      raise exception 'Only managers can change what to polish' using errcode = '42501';
    end if;
    if (new.polish_suggested_at is null) is distinct from (old.polish_suggested_at is null)
       or new.polish_suggest_note is distinct from old.polish_suggest_note then
      if not public.on_polish_team() then
        raise exception 'Only the polish team can suggest a polish' using errcode = '42501';
      end if;
    end if;
  end if;
  if new.polish_suggested_at is not null and old.polish_suggested_at is null then
    new.polish_suggested_at := now();
    new.polish_suggested_by := coalesce(auth.uid(), new.polish_suggested_by);
  elsif new.polish_suggested_at is null then
    new.polish_suggested_by := null;
    new.polish_suggest_note := '';
  else
    new.polish_suggested_at := old.polish_suggested_at;
    new.polish_suggested_by := old.polish_suggested_by;
  end if;
  -- Polish added to the car: the suggestion has its answer
  if 'polish' = any(new.services) and not ('polish' = any(old.services)) then
    new.polish_suggested_at := null;
    new.polish_suggested_by := null;
    new.polish_suggest_note := '';
  end if;
  return new;
end $$;

-- Who put the car on the Polish / Smart repair list, and when
create or replace function public.vehicles_job_asked() returns trigger
language plpgsql as $$
declare
  k text;
  was boolean;
  now_on boolean;
begin
  foreach k in array array['polish', 'smart'] loop
    was := tg_op = 'UPDATE' and k = any(old.services);
    now_on := k = any(new.services);
    if now_on and not was then
      new := jsonb_populate_record(new, jsonb_build_object(k || '_asked_by', coalesce(auth.uid()::text,
               to_jsonb(new) ->> (k || '_asked_by')), k || '_asked_at', now()));
    elsif not now_on then
      new := jsonb_populate_record(new, jsonb_build_object(k || '_asked_by', null, k || '_asked_at', null));
    elsif auth.uid() is not null then
      new := jsonb_populate_record(new, jsonb_build_object(k || '_asked_by', to_jsonb(old) -> (k || '_asked_by'),
               k || '_asked_at', to_jsonb(old) -> (k || '_asked_at')));
    end if;
  end loop;
  return new;
end $$;

drop trigger if exists vehicles_job_asked on public.vehicles;
create trigger vehicles_job_asked before insert or update on public.vehicles
  for each row execute function public.vehicles_job_asked();

select count(*) filter (where 'polish' = any(services)) as cars_with_polish from public.vehicles;
