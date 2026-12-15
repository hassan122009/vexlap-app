-- The headline counts people, not students: three siblings on one phone are one
-- guardian. Denominator is distinct guardian phones, numerator is distinct phones
-- that have a guardian session.
create or replace function public.guardian_access_counts(p_school_id uuid)
returns table (phones integer, signed_in integer)
language sql
security definer
set search_path to 'public'
as $$
  with ph as (
    select distinct regexp_replace(coalesce(st.guardian_phone, ''), '\s+', '', 'g') as phone,
           st.id as student_id
    from students st
    where st.school_id = p_school_id
      and coalesce(st.guardian_phone, '') <> ''
      and can_finance(p_school_id)
  )
  select count(*)::int,
         count(*) filter (where exists (select 1 from guardian_sessions gs where gs.student_id = ph.student_id))::int
  from ph;
$$;
grant execute on function guardian_access_counts(uuid) to authenticated;
