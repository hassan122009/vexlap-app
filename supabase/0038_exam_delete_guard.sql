-- Exam deletion: only the creator, plus owner/admin. An exam with no recorded
-- creator (older rows) belongs to the owner/admin only.
create or replace function can_delete_exam(p_exam_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
             when e.created_by is null then my_role(e.school_id) in ('owner','admin')
             when e.created_by = auth.uid() then can_attend(e.school_id)
             else my_role(e.school_id) in ('owner','admin')
           end
    from exams e
    where e.id = p_exam_id
  ), false);
$$;
grant execute on function can_delete_exam(uuid) to authenticated;

drop policy if exists exams_staff on exams;
drop policy if exists exams_read on exams;
drop policy if exists exams_insert on exams;
drop policy if exists exams_update on exams;
drop policy if exists exams_delete on exams;

create policy exams_read on exams for select using (can_attend(school_id));
create policy exams_insert on exams for insert
  with check (can_attend(school_id) and created_by = auth.uid());
create policy exams_update on exams for update
  using (can_attend(school_id)) with check (can_attend(school_id));
create policy exams_delete on exams for delete using (can_delete_exam(id));
