-- Two holes found by probing with a real teacher token: a role with nothing
-- granted still saw its class list, and a pending account still read students.
-- my_role now only answers for an active membership, and the class list asks
-- for its own grant.

create or replace function my_role(p_school_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from memberships
  where school_id = p_school_id and user_id = auth.uid() and status = 'active'
  limit 1;
$$;

create or replace function is_staff(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(my_role(p_school_id) in ('owner', 'admin', 'supervisor', 'teacher', 'assistant'), false);
$$;

drop policy if exists classes_read on classes;
create policy classes_read on classes for select
  using (
    school_id in (select my_school_ids())
    and is_staff(school_id)
    and can_see_class(id)
    and (my_role(school_id) in ('owner', 'admin') or granted(school_id, 'classes_read'))
  );

insert into role_grants (school_id, role, grants)
select s.id, r.role, jsonb_build_object('classes_read', true)
from schools s
cross join (values ('teacher'), ('assistant'), ('supervisor')) as r(role)
on conflict (school_id, role) do update
  set grants = role_grants.grants || jsonb_build_object('classes_read', true);
