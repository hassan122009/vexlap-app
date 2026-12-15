-- Roles are named sets of grants the owner edits. Everything starts closed; the
-- owner opens what a role may do. The owner and admins are never lockable-out.

create table if not exists role_grants (
  school_id uuid not null references schools(id) on delete cascade,
  role text not null,
  grants jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (school_id, role)
);
alter table role_grants enable row level security;

drop policy if exists role_grants_read on role_grants;
create policy role_grants_read on role_grants for select
  using (school_id in (select my_school_ids()));

drop policy if exists role_grants_write on role_grants;
create policy role_grants_write on role_grants for all
  using (school_id in (select my_school_ids()) and my_role(school_id) in ('owner', 'admin'))
  with check (school_id in (select my_school_ids()) and my_role(school_id) in ('owner', 'admin'));

-- one question, asked everywhere: may this role do this here?
create or replace function granted(p_school uuid, p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when my_role(p_school) in ('owner', 'admin') then true
    else coalesce((
      select case
               when jsonb_typeof(g.grants -> p_key) = 'boolean' then (g.grants ->> p_key)::boolean
               else false
             end
      from role_grants g
      where g.school_id = p_school and g.role = my_role(p_school)
    ), false)
  end;
$$;
grant execute on function granted(uuid, text) to authenticated;

-- an account under a school is active only after an invitation is accepted or a
-- join request is approved; a pending one reads nothing
alter table memberships add column if not exists status text not null default 'active';
alter table memberships drop constraint if exists memberships_status_check;
alter table memberships add constraint memberships_status_check check (status in ('active', 'pending', 'refused'));

create or replace function my_school_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select m.school_id
  from memberships m
  join schools s on s.id = m.school_id
  where m.user_id = auth.uid()
    and m.status = 'active'
    and s.suspended_at is null;
$$;

-- the same closed defaults, applied to the helpers the policies already use
create or replace function can_attend(p_school uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    my_role(p_school) in ('owner', 'admin', 'supervisor', 'teacher', 'assistant')
    and granted(p_school, 'attendance'),
    false);
$$;

create or replace function can_finance(p_school uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    my_role(p_school) in ('owner', 'admin')
    or (my_role(p_school) is not null and granted(p_school, 'finance')),
    false);
$$;

create or replace function can_manage_students(p_school uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    my_role(p_school) in ('owner', 'admin')
    or (my_role(p_school) is not null and granted(p_school, 'students_write')),
    false);
$$;

-- scope: own classes unless the role is granted the whole school
create or replace function can_see_class(p_class uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_class is null then true
    else coalesce((
      select case
               when my_role(c.school_id) in ('owner', 'admin') then true
               when my_role(c.school_id) is null then false
               when granted(c.school_id, 'data_scope_school') then true
               else exists (select 1 from teacher_classes t
                             where t.teacher_id = auth.uid() and t.class_id = c.id)
             end
      from classes c where c.id = p_class
    ), true)
  end;
$$;

create or replace function can_see_student(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_student is null then true
    else coalesce((
      select case
               when my_role(s.school_id) in ('owner', 'admin') then true
               when my_role(s.school_id) is null then false
               when granted(s.school_id, 'data_scope_school') then true
               else exists (select 1 from teacher_classes t
                             where t.teacher_id = auth.uid() and t.class_id = s.class_id)
                    or exists (select 1 from enrolments e
                               join teacher_classes t on t.class_id = e.group_id
                               where e.student_id = s.id and t.teacher_id = auth.uid())
             end
      from students s where s.id = p_student
    ), true)
  end;
$$;

-- keep today's staff working: every existing school starts with the grants its
-- teachers and assistants effectively had, so nothing silently goes dark. The
-- owner can change or remove any of it.
insert into role_grants (school_id, role, grants)
select s.id, r.role,
       case when r.role = 'teacher'
            then '{"attendance": true, "students_read": true, "students_write": true, "data_scope_school": false}'::jsonb
            else '{"attendance": true, "students_read": true, "data_scope_school": false}'::jsonb
       end
from schools s
cross join (values ('teacher'), ('assistant'), ('supervisor')) as r(role)
on conflict (school_id, role) do nothing;
