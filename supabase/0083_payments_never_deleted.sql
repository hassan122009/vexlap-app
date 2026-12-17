-- Money rows are never deleted. A payment is cancelled, and the row stays so
-- the ledger can show it struck through. This blocks the app from deleting one;
-- a server-side cleanup running as the database owner still can.

create or replace function public.payments_no_hard_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    raise exception 'الدفعة ما بتتمسحش. اعملها ملغية بسبب، والسطر يفضل في الكشف.'
      using errcode = 'check_violation';
  end if;
  return old;
end;
$$;

drop trigger if exists payments_never_deleted on public.payments;
create trigger payments_never_deleted
  before delete on public.payments
  for each row
  execute function public.payments_no_hard_delete();
