-- Counter orders for walk-in guests, rung up by staff on the bar tablet.
-- Online (studio QR) and counter orders share one pricing function so discounts,
-- studio credit and queue numbers always work the same way.

alter table public.mbc_orders
  add column if not exists source text not null default 'online',
  add column if not exists payment_method text,
  add column if not exists cash_tendered int,
  add column if not exists created_by uuid references auth.users(id);

do $$ begin
  alter table public.mbc_orders add constraint mbc_orders_source_chk check (source in ('online','counter'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.mbc_orders add constraint mbc_orders_method_chk check (payment_method in ('qrph','cash','credit'));
exception when duplicate_object then null; end $$;

-- Earlier orders: online QR payments and credit-covered orders.
update public.mbc_orders set payment_method = 'qrph'   where payment_method is null and payment_status = 'paid';
update public.mbc_orders set payment_method = 'credit' where payment_method is null and payment_status = 'not_needed';

-- Shared order builder. Not callable from the outside (see revoke below).
create or replace function public.mbc_build_order(p jsonb, p_counter boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  s mbc_settings; it jsonb; mi mbc_menu_items; v_items jsonb := '[]'::jsonb;
  v_qty int; v_temp text; v_sweet text; v_sub int := 0; v_pct int := 0; v_label text;
  v_member uuid; v_booking mbc_bookings; v_has_booking boolean := false;
  v_disc int; v_after int; v_credit int := 0; v_total int; v_q int; v_id uuid;
  v_name text := trim(coalesce(p->>'name','')); v_mcode text := upper(trim(coalesce(p->>'member_code','')));
  v_bcode text := upper(trim(coalesce(p->>'booking_code',''))); r record;
begin
  select * into s from mbc_settings where id = 1;
  if not p_counter and not s.ordering_open then raise exception 'Ordering is paused right now. Please order at the bar.'; end if;
  if v_name = '' then
    if p_counter then v_name := 'Walk-in'; else raise exception 'Please enter your name.'; end if;
  end if;
  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'The order is empty.'; end if;
  if jsonb_array_length(p->'items') > 30 then raise exception 'Too many items in one order.'; end if;

  for it in select * from jsonb_array_elements(p->'items') loop
    select * into mi from mbc_menu_items where slug = it->>'slug' and active;
    if not found then raise exception 'One of the drinks is no longer available. Please refresh the menu.'; end if;
    v_qty := coalesce((it->>'qty')::int, 1);
    if v_qty < 1 or v_qty > 20 then raise exception 'Invalid quantity.'; end if;
    v_temp := coalesce(it->>'temp','iced');
    if v_temp not in ('hot','iced') then raise exception 'Invalid temperature.'; end if;
    if mi.iced_only and v_temp = 'hot' then raise exception '% is served iced only.', mi.name; end if;
    v_sweet := coalesce(nullif(it->>'sweetness',''), 'Regular');
    if v_sweet not in ('Regular','Less sweet','No sugar') then v_sweet := 'Regular'; end if;
    v_items := v_items || jsonb_build_object(
      'slug', mi.slug, 'name', mi.name, 'subtitle', mi.subtitle, 'price', mi.price, 'qty', v_qty,
      'temp', v_temp, 'sweetness', v_sweet, 'note', left(coalesce(it->>'note',''), 120),
      'line_total', mi.price * v_qty);
    v_sub := v_sub + mi.price * v_qty;
  end loop;

  if v_mcode <> '' then
    select m.id, t.discount_pct, t.name into r
      from mbc_members m join mbc_membership_tiers t on t.id = m.tier_id
     where m.code = v_mcode and m.status = 'active'
       and mbc_digits(m.mobile) = mbc_digits(p->>'mobile') and length(mbc_digits(p->>'mobile')) >= 10;
    if not found then raise exception 'Member code and mobile number don''t match an active membership.'; end if;
    v_member := r.id; v_pct := r.discount_pct; v_label := r.name || ' ' || r.discount_pct || '%';
  end if;

  if v_bcode <> '' then
    select * into v_booking from mbc_bookings
     where code = v_bcode and status = 'confirmed'
       and now() between start_at - interval '15 minutes' and end_at
     for update;
    if not found then raise exception 'That studio booking code isn''t active right now.'; end if;
    v_has_booking := true;
    if s.house_guest_pct > v_pct then v_pct := s.house_guest_pct; v_label := 'House Guest ' || s.house_guest_pct || '%'; end if;
  end if;

  v_disc  := round(v_sub * v_pct / 100.0);
  v_after := v_sub - v_disc;
  if v_has_booking then
    v_credit := least(greatest(v_booking.credit - v_booking.credit_used, 0), v_after);
    update mbc_bookings set credit_used = credit_used + v_credit where id = v_booking.id;
  end if;
  v_total := v_after - v_credit;

  perform pg_advisory_xact_lock(hashtext('mbc_queue'));
  select coalesce(max(queue_no), 0) + 1 into v_q from mbc_orders
   where (created_at at time zone 'Asia/Manila')::date = (now() at time zone 'Asia/Manila')::date;

  insert into mbc_orders (queue_no, customer_name, mobile, items, subtotal, discount_label, discount_pct,
    discount_amount, credit_applied, total, member_id, booking_id, payment_status, payment_method, status, notes, source)
  values (v_q, left(v_name, 60), nullif(trim(coalesce(p->>'mobile','')), ''), v_items, v_sub, v_label, v_pct,
    v_disc, v_credit, v_total, v_member, case when v_has_booking then v_booking.id end,
    case when v_total = 0 then 'not_needed' else 'unpaid' end,
    case when v_total = 0 then 'credit' end,
    case when v_total = 0 then 'making' else 'awaiting_payment' end,
    left(nullif(trim(coalesce(p->>'notes','')), ''), 200),
    case when p_counter then 'counter' else 'online' end)
  returning id into v_id;
  return v_id;
end $$;

-- Online orders from the studio QR (unchanged behaviour).
create or replace function public.mbc_place_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; o mbc_orders;
begin
  v_id := mbc_build_order(p, false);
  select * into o from mbc_orders where id = v_id;
  return jsonb_build_object('id', o.id, 'queue_no', o.queue_no, 'total', o.total);
end $$;

-- Walk-in order rung up at the counter: staff only, paid on the spot, goes straight to "To make".
-- p: same as mbc_place_order plus payment_method ('cash' | 'qrph') and cash_tendered (for cash).
create or replace function public.mbc_counter_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; o mbc_orders; v_method text := p->>'payment_method'; v_cash int;
begin
  if not mbc_is_staff() then raise exception 'Staff only.'; end if;
  if v_method not in ('cash','qrph') then raise exception 'Choose Cash or QR Ph.'; end if;
  v_id := mbc_build_order(p, true);
  select * into o from mbc_orders where id = v_id;

  if o.total = 0 then
    update mbc_orders set created_by = auth.uid() where id = v_id;   -- covered by studio credit
  else
    if v_method = 'cash' then
      v_cash := coalesce(nullif(p->>'cash_tendered','')::int, o.total);
      if v_cash < o.total then raise exception 'Cash received is less than the total.'; end if;
    end if;
    update mbc_orders
       set payment_status = 'paid', payment_method = v_method, cash_tendered = v_cash,
           paid_at = now(), status = 'making', created_by = auth.uid()
     where id = v_id;
  end if;

  select * into o from mbc_orders where id = v_id;
  return to_jsonb(o);
end $$;

revoke execute on function public.mbc_build_order(jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.mbc_counter_order(jsonb) from public, anon;
grant  execute on function public.mbc_counter_order(jsonb) to authenticated;
grant  execute on function public.mbc_place_order(jsonb) to anon, authenticated;
