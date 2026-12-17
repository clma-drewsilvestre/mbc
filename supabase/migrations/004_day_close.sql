-- End-of-day close (Z-report).
-- The barista opens the day with a cash float, logs any cash taken out of or put into the
-- drawer, and at closing counts the drawer. The app compares the count with what should be
-- there and saves a snapshot report.
--
-- Each day's report covers everything since the previous close (or since midnight for the
-- first day), so orders taken before the day was opened are never left out.

create table if not exists public.mbc_shifts (
  id            uuid primary key default gen_random_uuid(),
  status        text not null default 'open' check (status in ('open','closed')),
  window_start  timestamptz not null,
  opened_at     timestamptz not null default now(),
  opened_by     uuid references auth.users(id),
  opening_float int  not null default 0 check (opening_float >= 0),
  closed_at     timestamptz,
  closed_by     uuid references auth.users(id),
  counted_cash  int,
  expected_cash int,
  over_short    int,
  close_note    text,
  report        jsonb
);
-- Only one open day at a time (one cash drawer).
create unique index if not exists mbc_shifts_one_open on public.mbc_shifts ((true)) where status = 'open';
create index if not exists mbc_shifts_closed_idx on public.mbc_shifts (closed_at desc);

-- Cash taken out of (negative) or put into (positive) the drawer during the day.
create table if not exists public.mbc_cash_moves (
  id         uuid primary key default gen_random_uuid(),
  shift_id   uuid not null references public.mbc_shifts(id) on delete cascade,
  amount     int  not null check (amount <> 0 and abs(amount) <= 100000),
  reason     text not null check (char_length(reason) between 1 and 120),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

-- Who cancelled an order, when and why.
alter table public.mbc_orders
  add column if not exists cancelled_at  timestamptz,
  add column if not exists cancelled_by  uuid references auth.users(id),
  add column if not exists cancel_reason text;

create or replace function public.mbc_order_cancel_stamp()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.cancelled_at := coalesce(new.cancelled_at, now());
    new.cancelled_by := coalesce(new.cancelled_by, auth.uid());
    new.cancel_reason := left(nullif(trim(coalesce(new.cancel_reason, '')), ''), 200);
  end if;
  return new;
end $$;
drop trigger if exists mbc_orders_cancel_stamp on public.mbc_orders;
create trigger mbc_orders_cancel_stamp before update of status on public.mbc_orders
  for each row execute function public.mbc_order_cancel_stamp();

alter table public.mbc_shifts     enable row level security;
alter table public.mbc_cash_moves enable row level security;
drop policy if exists mbc_shifts_staff_read on public.mbc_shifts;
drop policy if exists mbc_moves_staff_read  on public.mbc_cash_moves;
create policy mbc_shifts_staff_read on public.mbc_shifts     for select to authenticated using (public.mbc_is_staff());
create policy mbc_moves_staff_read  on public.mbc_cash_moves for select to authenticated using (public.mbc_is_staff());
-- All writes go through the functions below.

-- ---------------------------------------------------------------------------
create or replace function public.mbc_open_shift(p_float int)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_prev timestamptz;
begin
  if not mbc_is_staff() then raise exception 'Staff only.'; end if;
  if p_float is null or p_float < 0 then raise exception 'Enter the starting cash in the drawer.'; end if;
  if exists (select 1 from mbc_shifts where status = 'open') then raise exception 'The day is already open.'; end if;
  select max(closed_at) into v_prev from mbc_shifts where status = 'closed';
  insert into mbc_shifts (window_start, opened_by, opening_float)
  values (coalesce(v_prev, ((now() at time zone 'Asia/Manila')::date)::timestamp at time zone 'Asia/Manila'),
          auth.uid(), p_float)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.mbc_add_cash_move(p_amount int, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_shift uuid; v_id uuid;
begin
  if not mbc_is_staff() then raise exception 'Staff only.'; end if;
  select id into v_shift from mbc_shifts where status = 'open';
  if not found then raise exception 'Open the day first.'; end if;
  if coalesce(p_amount, 0) = 0 then raise exception 'Enter an amount.'; end if;
  if trim(coalesce(p_reason, '')) = '' then raise exception 'Say what the cash was for.'; end if;
  insert into mbc_cash_moves (shift_id, amount, reason, created_by)
  values (v_shift, p_amount, left(trim(p_reason), 120), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Live summary of a day (open or closed).
create or replace function public.mbc_shift_summary(p_shift uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare sh mbc_shifts; t_end timestamptz; v jsonb; v_moves int;
begin
  if not mbc_is_staff() then raise exception 'Staff only.'; end if;
  select * into sh from mbc_shifts where id = p_shift;
  if not found then raise exception 'Day not found.'; end if;
  t_end := coalesce(sh.closed_at, clock_timestamp());

  with o as (
    select * from mbc_orders where created_at >= sh.window_start and created_at < t_end
  ), ok as (select * from o where status <> 'cancelled'),
  paid as (select * from ok where payment_status = 'paid'),
  items as (select it from ok, jsonb_array_elements(ok.items) it)
  select jsonb_build_object(
    'orders',          (select count(*) from ok),
    'walkin_orders',   (select count(*) from ok where source = 'counter'),
    'online_orders',   (select count(*) from ok where source = 'online'),
    'cups',            coalesce((select sum((it->>'qty')::int) from items), 0),
    'gross',           coalesce((select sum(subtotal) from ok), 0),
    'discounts',       coalesce((select sum(discount_amount) from ok), 0),
    'credit_redeemed', coalesce((select sum(credit_applied) from ok), 0),
    'drinks_cash',     coalesce((select sum(total) from paid where payment_method = 'cash'), 0),
    'drinks_qr',       coalesce((select sum(total) from paid where coalesce(payment_method, 'qrph') = 'qrph'), 0),
    'unpaid_count',    (select count(*) from ok where payment_status in ('unpaid','claimed')),
    'unpaid_amount',   coalesce((select sum(total) from ok where payment_status in ('unpaid','claimed')), 0),
    'open_on_bar',     (select count(*) from ok where status in ('awaiting_payment','making','ready')),
    'by_drink', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.qty desc, x.name) from (
        select it->>'name' as name, sum((it->>'qty')::int)::int as qty,
               sum(case when it->>'temp' = 'hot' then (it->>'qty')::int else 0 end)::int as hot,
               sum((it->>'line_total')::int)::int as amount
          from items group by 1) x), '[]'::jsonb),
    'cancelled', coalesce((
      select jsonb_agg(jsonb_build_object('queue_no', c.queue_no, 'name', c.customer_name, 'total', c.total,
               'payment_status', c.payment_status, 'method', c.payment_method, 'reason', c.cancel_reason,
               'by', st.name, 'at', c.cancelled_at) order by c.queue_no)
        from o c left join mbc_staff st on st.user_id = c.cancelled_by
       where c.status = 'cancelled'), '[]'::jsonb)
  ) into v;

  select coalesce(sum(amount), 0) into v_moves from mbc_cash_moves where shift_id = sh.id;

  v := v || jsonb_build_object(
    'studio_qr', coalesce((select sum(amount) from mbc_bookings
                            where payment_status = 'paid' and confirmed_at >= sh.window_start and confirmed_at < t_end), 0),
    'membership_qr', coalesce((select sum(amount) from mbc_members
                            where payment_status = 'paid' and activated_at >= sh.window_start and activated_at < t_end), 0),
    'cash_moves', coalesce((
      select jsonb_agg(jsonb_build_object('amount', m.amount, 'reason', m.reason, 'at', m.created_at, 'by', st.name)
                       order by m.created_at)
        from mbc_cash_moves m left join mbc_staff st on st.user_id = m.created_by
       where m.shift_id = sh.id), '[]'::jsonb),
    'cash_moves_total', v_moves,
    'opening_float', sh.opening_float,
    'window_start', sh.window_start, 'opened_at', sh.opened_at, 'closed_at', sh.closed_at,
    'opened_by', (select name from mbc_staff where user_id = sh.opened_by),
    'closed_by', (select name from mbc_staff where user_id = sh.closed_by),
    'status', sh.status, 'shift_id', sh.id);

  v := v || jsonb_build_object(
    'expected_cash', sh.opening_float + (v->>'drinks_cash')::int + v_moves,
    'qr_total', (v->>'drinks_qr')::int + (v->>'studio_qr')::int + (v->>'membership_qr')::int);
  return v;
end $$;

-- Close the day: save the counted cash and a snapshot of the report.
create or replace function public.mbc_close_shift(p_counted int, p_note text default null, p_denoms jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare sh mbc_shifts; v jsonb; v_diff int;
begin
  if not mbc_is_staff() then raise exception 'Staff only.'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Enter the cash you counted in the drawer.'; end if;
  select * into sh from mbc_shifts where status = 'open' for update;
  if not found then raise exception 'The day isn''t open.'; end if;

  update mbc_shifts set closed_at = clock_timestamp(), closed_by = auth.uid() where id = sh.id;
  v := mbc_shift_summary(sh.id);
  v_diff := p_counted - (v->>'expected_cash')::int;
  v := v || jsonb_build_object('status', 'closed', 'counted_cash', p_counted, 'over_short', v_diff,
                               'note', nullif(trim(coalesce(p_note, '')), ''), 'denominations', p_denoms);
  update mbc_shifts
     set status = 'closed', counted_cash = p_counted, expected_cash = (v->>'expected_cash')::int,
         over_short = v_diff, close_note = v->>'note', report = v
   where id = sh.id;
  return v;
end $$;

revoke execute on function public.mbc_open_shift(int)                    from public, anon;
revoke execute on function public.mbc_add_cash_move(int, text)           from public, anon;
revoke execute on function public.mbc_shift_summary(uuid)                from public, anon;
revoke execute on function public.mbc_close_shift(int, text, jsonb)      from public, anon;
revoke execute on function public.mbc_order_cancel_stamp()               from public, anon, authenticated;
grant  execute on function public.mbc_open_shift(int)                    to authenticated;
grant  execute on function public.mbc_add_cash_move(int, text)           to authenticated;
grant  execute on function public.mbc_shift_summary(uuid)                to authenticated;
grant  execute on function public.mbc_close_shift(int, text, jsonb)      to authenticated;
