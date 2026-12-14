-- One price for a whole class: push the class fee onto every active enrolment in it.
create or replace function apply_class_fee(p_class_id uuid, p_price numeric default null, p_plan text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_price numeric;
  v_plan text;
  v_count integer := 0;
begin
  select school_id, coalesce(p_price, price), coalesce(p_plan, payment_plan)
    into v_school, v_price, v_plan
    from classes where id = p_class_id;
  if v_school is null then
    raise exception 'class not found';
  end if;
  if not can_finance(v_school) then
    raise exception 'not allowed';
  end if;
  update classes set price = v_price, payment_plan = v_plan where id = p_class_id;
  update enrolments
     set price = v_price, payment_plan = v_plan
   where group_id = p_class_id and school_id = v_school and active;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
grant execute on function apply_class_fee(uuid, numeric, text) to authenticated;
