-- The join date belongs to the student (that is what the form and the import
-- fill in), and the enrolment mirrors it so the late-join flag can read it.
alter table students add column if not exists joined_on date;

create or replace function public.students_sync_enrolment()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_plan text;
  v_price numeric;
  v_every integer;
begin
  if tg_op = 'UPDATE' and new.class_id is not distinct from old.class_id then
    if new.class_id is not null and new.joined_on is distinct from old.joined_on then
      update enrolments set joined_on = new.joined_on where student_id = new.id and group_id = new.class_id;
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    update enrolments set active = false where student_id = new.id and group_id = old.class_id;
  end if;
  select payment_plan, price, plan_every into v_plan, v_price, v_every from classes where id = new.class_id;
  insert into enrolments (school_id, student_id, group_id, payment_plan, plan_every, price, joined_on)
  values (new.school_id, new.id, new.class_id, coalesce(v_plan,'monthly'), coalesce(v_every,1), coalesce(v_price,0), new.joined_on)
  on conflict (student_id, group_id) do update set active = true, joined_on = excluded.joined_on;
  return new;
end;
$function$;
