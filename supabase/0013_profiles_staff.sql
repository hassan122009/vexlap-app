-- Staff can read the name of a guardian linked to their own org, so the guardian list can show it.
drop policy if exists profiles_guardian_of_my_school on profiles;
create policy profiles_guardian_of_my_school on profiles for select
  using (
    exists (
      select 1
      from guardian_links gl
      join memberships m on m.school_id = gl.school_id
      where gl.profile_id = profiles.id
        and m.user_id = auth.uid()
        and m.role in ('owner','admin','teacher','assistant')
    )
  );
