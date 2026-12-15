-- A guardian may read only their own child's marks, so the class average has to be
-- computed server-side: the aggregate comes back, individual marks never do.
create or replace function public.exam_average(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_group uuid;
  v_max numeric;
  v_avg numeric;
  v_n int;
  v_allowed boolean;
begin
  select group_id, max_score into v_group, v_max from exams where id = p_exam_id;
  if v_group is null then
    return jsonb_build_object('ok', false);
  end if;

  v_allowed := exists (select 1 from exams e where e.id = p_exam_id and can_attend(e.school_id))
    or exists (
      select 1 from enrolments en
      where en.group_id = v_group
        and en.student_id in (select my_student_ids())
    );
  if not v_allowed then
    return jsonb_build_object('ok', false);
  end if;

  select avg(score), count(*) into v_avg, v_n from exam_marks where exam_id = p_exam_id;
  return jsonb_build_object('ok', true, 'average', round(v_avg::numeric, 1), 'count', v_n, 'max_score', v_max);
end;
$function$;

grant execute on function public.exam_average(uuid) to authenticated;
