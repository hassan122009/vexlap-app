-- Owners and admins could not update their own school row: schools had a SELECT policy only,
-- so "احفظ الإعدادات" reported success while zero rows changed.
drop policy if exists schools_update_manager on public.schools;
create policy schools_update_manager on public.schools
for update
using (
  exists (
    select 1 from public.memberships m
    where m.school_id = schools.id
      and m.user_id = auth.uid()
      and m.role in ('owner', 'admin')
  )
)
with check (
  exists (
    select 1 from public.memberships m
    where m.school_id = schools.id
      and m.user_id = auth.uid()
      and m.role in ('owner', 'admin')
  )
);
