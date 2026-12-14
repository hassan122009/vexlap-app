-- Weekly slots drive session generation.
alter table group_slots add column if not exists room text;

create unique index if not exists sessions_from_slot_uniq
  on sessions (group_id, starts_at) where from_timetable;

create or replace function generate_sessions(p_group_id uuid, p_weeks integer default 4)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_weeks integer := greatest(1, least(coalesce(p_weeks, 4), 12));
  v_slot record;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_made integer := 0;
begin
  select school_id into v_school from classes where id = p_group_id;
  if v_school is null then
    raise exception 'group not found';
  end if;
  if not is_staff(v_school) then
    raise exception 'not allowed';
  end if;

  for v_slot in
    select weekday, starts_at, ends_at from group_slots where group_id = p_group_id
  loop
    for v_day in
      select d::date
      from generate_series(current_date, current_date + (v_weeks * 7 - 1), interval '1 day') d
      where extract(dow from d)::int = v_slot.weekday
    loop
      v_start := (v_day + v_slot.starts_at)::timestamptz;
      v_end := (v_day + coalesce(v_slot.ends_at, v_slot.starts_at))::timestamptz;
      if v_start < now() - interval '1 day' then
        continue;
      end if;
      insert into sessions (school_id, group_id, starts_at, ends_at, from_timetable)
      values (v_school, p_group_id, v_start, v_end, true)
      on conflict do nothing;
      if found then
        v_made := v_made + 1;
      end if;
    end loop;
  end loop;

  return v_made;
end;
$$;

revoke all on function generate_sessions(uuid, integer) from public;
grant execute on function generate_sessions(uuid, integer) to authenticated;
