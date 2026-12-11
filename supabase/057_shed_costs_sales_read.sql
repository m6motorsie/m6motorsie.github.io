-- =====================================================================
-- M6 Motors — the sales team can see the valet shed costs (read only)
-- Run once: SQL Editor → New query → paste → Run. Safe to run again.
-- =====================================================================
-- Seeing: "💶 Valet shed costs" people (Bart) + the sales team (can_testdrive).
-- Adding / editing / deleting stays with the "💶 Valet shed costs" people.

create or replace function public.can_see_shed_costs() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select shed_costs or can_testdrive from profiles where id = auth.uid()), false)
$$;

drop policy if exists "shed costs read" on public.shed_costs;
create policy "shed costs read" on public.shed_costs for select to authenticated using (public.can_see_shed_costs());

select display_name, shed_costs, can_testdrive from public.profiles
where shed_costs or can_testdrive order by display_name;
