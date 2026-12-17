-- A visibility check must fail closed. Both functions ended in coalesce(..., true),
-- so an id that does not exist read as visible. Missing means not visible.
-- A null argument still means "no class chosen yet", which stays true so an
-- owner can add a student before placing them.

create or replace function public.can_see_class(p_class uuid)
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
    ), false)
  end;
$$;

create or replace function public.can_see_student(p_student uuid)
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
    ), false)
  end;
$$;
