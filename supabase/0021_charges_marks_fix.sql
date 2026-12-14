-- Batch 1 of the review: per-session charges could never be written, and marks were unbounded.

-- charges.session_id pointed at sessions(id) while attendance writes attendance_sessions ids
alter table charges add column if not exists attendance_session_id uuid references attendance_sessions(id) on delete set null;
create unique index if not exists charges_attendance_session_uniq
  on charges (enrolment_id, attendance_session_id) where attendance_session_id is not null;

create or replace function run_session_charges(p_school_id uuid, p_from date, p_to date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_made integer := 0;
  r record;
begin
  if not can_finance(p_school_id) then
    raise exception 'not allowed';
  end if;

  for r in
    select ses.id as session_id, ses.class_id, ar.student_id
    from attendance_sessions ses
    join attendance_records ar on ar.session_id = ses.id
    where ses.school_id = p_school_id
      and ses.session_date between p_from and p_to
      and ar.status in ('present','late')
  loop
    insert into charges (school_id, enrolment_id, kind, amount, attendance_session_id, note)
    select p_school_id, e.id, 'lesson', e.price, r.session_id, 'حصة'
    from enrolments e
    where e.student_id = r.student_id
      and e.school_id = p_school_id
      and e.active
      and e.price > 0
      and e.payment_plan = 'per_session'
      and e.group_id = r.class_id
    on conflict do nothing;

    if found then
      v_made := v_made + 1;
    end if;
  end loop;

  return v_made;
end;
$$;

-- a mark can never be above the exam's maximum, and never below zero
create or replace function exam_marks_check_score()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max numeric;
begin
  select max_score into v_max from exams where id = new.exam_id;
  if v_max is null then
    raise exception 'exam not found';
  end if;
  if new.score < 0 then
    raise exception 'الدرجة مش ممكن تكون أقل من صفر';
  end if;
  if new.score > v_max then
    raise exception 'الدرجة أكبر من درجة الامتحان (%)', v_max;
  end if;
  return new;
end;
$$;

drop trigger if exists exam_marks_check_score_trg on exam_marks;
create trigger exam_marks_check_score_trg before insert or update on exam_marks
  for each row execute function exam_marks_check_score();

-- clearing a mark is legitimate: delete rather than store a null score
create or replace function clear_exam_mark(p_exam_id uuid, p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from exams where id = p_exam_id and can_attend(school_id)) then
    raise exception 'not allowed';
  end if;
  delete from exam_marks where exam_id = p_exam_id and student_id = p_student_id;
end;
$$;

grant execute on function clear_exam_mark(uuid, uuid) to authenticated;
