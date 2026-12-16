-- =====================================================================
-- MBC Café — remote ordering, studio booking, Gold membership
-- Every table is prefixed mbc_ so it can live beside other apps' tables.
-- Customers never touch tables directly: they call the mbc_* functions
-- below (prices and discounts are computed on the server).
-- Staff (rows in mbc_staff) read and update everything through RLS.
-- =====================================================================

-- ---------- staff ----------
create table if not exists public.mbc_staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null,
  role       text not null default 'barista' check (role in ('barista','admin')),
  created_at timestamptz not null default now()
);

create or replace function public.mbc_is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mbc_staff where user_id = auth.uid());
$$;

-- ---------- settings (single row) ----------
create table if not exists public.mbc_settings (
  id                 int primary key default 1 check (id = 1),
  ordering_open      boolean not null default true,
  studio_rate        int  not null default 1999,
  studio_min_hours   int  not null default 2,
  studio_max_hours   int  not null default 9,
  studio_credit      int  not null default 1000,
  studio_open_hour   int  not null default 9,
  studio_close_hour  int  not null default 18,
  studio_days        int[] not null default '{1,2,3,4,5,6}',  -- ISO: Mon=1 … Sun=7
  house_guest_pct    int  not null default 5,
  updated_at         timestamptz not null default now()
);
insert into public.mbc_settings (id) values (1) on conflict do nothing;

-- ---------- menu ----------
create table if not exists public.mbc_menu_items (
  id          serial primary key,
  slug        text unique not null,
  name        text not null,
  subtitle    text,
  tier        text not null check (tier in ('entry','core','signature','premium')),
  description text,
  price       int  not null check (price >= 0),
  iced_only   boolean not null default false,
  badge       text,
  sort        int  not null default 0,
  active      boolean not null default true,   -- false = sold out / hidden
  updated_at  timestamptz not null default now()
);

-- ---------- membership ----------
create table if not exists public.mbc_membership_tiers (
  id           serial primary key,
  slug         text unique not null,
  name         text not null,
  price        int  not null check (price >= 0),
  discount_pct int  not null check (discount_pct between 0 and 100),
  perks        text[] not null default '{}',
  active       boolean not null default true,
  sort         int not null default 0
);

create table if not exists public.mbc_members (
  id             uuid primary key default gen_random_uuid(),
  code           text unique not null,
  name           text not null check (char_length(name) between 1 and 80),
  mobile         text not null,
  email          text,
  tier_id        int  not null references public.mbc_membership_tiers(id),
  amount         int  not null,
  status         text not null default 'pending_payment'
                 check (status in ('pending_payment','active','cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','claimed','paid')),
  payment_ref    text,
  created_at     timestamptz not null default now(),
  activated_at   timestamptz
);

-- ---------- studio bookings ----------
create table if not exists public.mbc_bookings (
  id             uuid primary key default gen_random_uuid(),
  code           text unique not null,
  name           text not null check (char_length(name) between 1 and 80),
  mobile         text not null,
  email          text,
  guests         int,
  purpose        text,
  start_at       timestamptz not null,
  end_at         timestamptz not null,
  hours          int not null,
  rate           int not null,
  amount         int not null,
  credit         int not null,
  credit_used    int not null default 0,
  status         text not null default 'pending_payment'
                 check (status in ('pending_payment','confirmed','cancelled','completed')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','claimed','paid')),
  payment_ref    text,
  created_at     timestamptz not null default now(),
  confirmed_at   timestamptz,
  slot           tstzrange generated always as (tstzrange(start_at, end_at, '[)')) stored,
  constraint mbc_bookings_no_overlap exclude using gist (slot with &&)
    where (status in ('pending_payment','confirmed'))
);

-- ---------- orders ----------
create table if not exists public.mbc_orders (
  id              uuid primary key default gen_random_uuid(),
  queue_no        int  not null,
  customer_name   text not null check (char_length(customer_name) between 1 and 60),
  mobile          text,
  items           jsonb not null,
  subtotal        int not null,
  discount_label  text,
  discount_pct    int not null default 0,
  discount_amount int not null default 0,
  credit_applied  int not null default 0,
  total           int not null,
  member_id       uuid references public.mbc_members(id),
  booking_id      uuid references public.mbc_bookings(id),
  payment_status  text not null default 'unpaid'
                  check (payment_status in ('unpaid','claimed','paid','not_needed')),
  payment_ref     text,
  status          text not null default 'awaiting_payment'
                  check (status in ('awaiting_payment','making','ready','completed','cancelled')),
  notes           text,
  created_at      timestamptz not null default now(),
  paid_at         timestamptz,
  ready_at        timestamptz,
  completed_at    timestamptz
);
create index if not exists mbc_orders_created_idx on public.mbc_orders (created_at desc);
create index if not exists mbc_bookings_start_idx on public.mbc_bookings (start_at);

-- Cancelling an order gives its studio credit back to the booking.
create or replace function public.mbc_refund_credit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled'
     and old.credit_applied > 0 and old.booking_id is not null then
    update public.mbc_bookings
       set credit_used = greatest(0, credit_used - old.credit_applied)
     where id = old.booking_id;
  end if;
  return new;
end $$;
drop trigger if exists mbc_orders_refund_credit on public.mbc_orders;
create trigger mbc_orders_refund_credit after update of status on public.mbc_orders
  for each row execute function public.mbc_refund_credit();

-- =====================================================================
-- Row-level security: customers get nothing directly; staff get all.
-- =====================================================================
alter table public.mbc_staff            enable row level security;
alter table public.mbc_settings         enable row level security;
alter table public.mbc_menu_items       enable row level security;
alter table public.mbc_membership_tiers enable row level security;
alter table public.mbc_members          enable row level security;
alter table public.mbc_bookings         enable row level security;
alter table public.mbc_orders           enable row level security;

create policy mbc_staff_self   on public.mbc_staff for select to authenticated using (user_id = auth.uid() or public.mbc_is_staff());

create policy mbc_settings_read  on public.mbc_settings for select to anon, authenticated using (true);
create policy mbc_settings_write on public.mbc_settings for update to authenticated using (public.mbc_is_staff()) with check (public.mbc_is_staff());

create policy mbc_menu_read  on public.mbc_menu_items for select to anon, authenticated using (true);
create policy mbc_menu_write on public.mbc_menu_items for all to authenticated using (public.mbc_is_staff()) with check (public.mbc_is_staff());

create policy mbc_tiers_read  on public.mbc_membership_tiers for select to anon, authenticated using (true);
create policy mbc_tiers_write on public.mbc_membership_tiers for all to authenticated using (public.mbc_is_staff()) with check (public.mbc_is_staff());

create policy mbc_members_staff  on public.mbc_members  for all to authenticated using (public.mbc_is_staff()) with check (public.mbc_is_staff());
create policy mbc_bookings_staff on public.mbc_bookings for all to authenticated using (public.mbc_is_staff()) with check (public.mbc_is_staff());
create policy mbc_orders_staff   on public.mbc_orders   for all to authenticated using (public.mbc_is_staff()) with check (public.mbc_is_staff());

-- =====================================================================
-- Helpers
-- =====================================================================
create or replace function public.mbc_digits(p text)
returns text language sql immutable as $$
  select right(regexp_replace(coalesce(p,''), '\D', '', 'g'), 10);
$$;

create or replace function public.mbc_new_code(p_prefix text, p_len int)
returns text language plpgsql volatile as $$
declare chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text := p_prefix; i int;
begin
  for i in 1..p_len loop
    s := s || substr(chars, 1 + floor(random() * length(chars))::int, 1);
  end loop;
  return s;
end $$;

-- Pending (unpaid, unclaimed) bookings release their slot after 30 minutes.
create or replace function public.mbc_expire_pending()
returns void language sql security definer set search_path = public as $$
  update public.mbc_bookings set status = 'cancelled'
   where status = 'pending_payment' and payment_status = 'unpaid'
     and created_at < now() - interval '30 minutes';
$$;

-- =====================================================================
-- Customer functions (callable with the public anon key)
-- =====================================================================

-- Check a member code + mobile before checkout (shows the discount).
create or replace function public.mbc_check_member(p_code text, p_mobile text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  select m.name, t.name as tier, t.discount_pct into r
    from mbc_members m join mbc_membership_tiers t on t.id = m.tier_id
   where m.code = upper(trim(p_code)) and m.status = 'active'
     and mbc_digits(m.mobile) = mbc_digits(p_mobile) and length(mbc_digits(p_mobile)) >= 10;
  if not found then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'name', split_part(r.name,' ',1), 'tier', r.tier, 'discount_pct', r.discount_pct);
end $$;

-- Check a studio booking code (House Guest discount + drink credit).
create or replace function public.mbc_check_booking(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare b record; s record;
begin
  select * into s from mbc_settings where id = 1;
  select * into b from mbc_bookings
   where code = upper(trim(p_code)) and status = 'confirmed'
     and now() between start_at - interval '15 minutes' and end_at;
  if not found then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'name', split_part(b.name,' ',1),
    'discount_pct', s.house_guest_pct, 'credit_left', b.credit - b.credit_used, 'end_at', b.end_at);
end $$;

create or replace function public.mbc_place_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s mbc_settings; it jsonb; mi mbc_menu_items; v_items jsonb := '[]'::jsonb;
  v_qty int; v_temp text; v_sweet text; v_sub int := 0; v_pct int := 0; v_label text;
  v_member uuid; v_booking mbc_bookings; v_has_booking boolean := false;
  v_disc int; v_after int; v_credit int := 0; v_total int; v_q int; v_id uuid;
  v_name text := trim(coalesce(p->>'name','')); v_mcode text := upper(trim(coalesce(p->>'member_code','')));
  v_bcode text := upper(trim(coalesce(p->>'booking_code',''))); r record;
begin
  select * into s from mbc_settings where id = 1;
  if not s.ordering_open then raise exception 'Ordering is paused right now. Please order at the bar.'; end if;
  if v_name = '' then raise exception 'Please enter your name.'; end if;
  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Your cart is empty.'; end if;
  if jsonb_array_length(p->'items') > 30 then raise exception 'Too many items in one order.'; end if;

  for it in select * from jsonb_array_elements(p->'items') loop
    select * into mi from mbc_menu_items where slug = it->>'slug' and active;
    if not found then raise exception 'One of your drinks is no longer available. Please refresh the menu.'; end if;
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
    discount_amount, credit_applied, total, member_id, booking_id, payment_status, status, notes)
  values (v_q, left(v_name, 60), nullif(trim(coalesce(p->>'mobile','')), ''), v_items, v_sub, v_label, v_pct,
    v_disc, v_credit, v_total, v_member, case when v_has_booking then v_booking.id end,
    case when v_total = 0 then 'not_needed' else 'unpaid' end,
    case when v_total = 0 then 'making' else 'awaiting_payment' end,
    left(nullif(trim(coalesce(p->>'notes','')), ''), 200))
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'queue_no', v_q, 'total', v_total);
end $$;

create or replace function public.mbc_get_order(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'queue_no', queue_no, 'customer_name', customer_name, 'items', items,
    'subtotal', subtotal, 'discount_label', discount_label, 'discount_amount', discount_amount,
    'credit_applied', credit_applied, 'total', total, 'payment_status', payment_status,
    'status', status, 'created_at', created_at, 'ready_at', ready_at)
  from mbc_orders where id = p_id;
$$;

-- Busy studio hours between two dates (no personal details).
create or replace function public.mbc_busy_slots(p_from date, p_to date)
returns table (day date, start_hour int, end_hour int)
language plpgsql security definer set search_path = public as $$
begin
  perform mbc_expire_pending();
  return query
    select (b.start_at at time zone 'Asia/Manila')::date,
           extract(hour from b.start_at at time zone 'Asia/Manila')::int,
           extract(hour from b.end_at at time zone 'Asia/Manila')::int
      from mbc_bookings b
     where b.status in ('pending_payment','confirmed')
       and (b.start_at at time zone 'Asia/Manila')::date between p_from and p_to;
end $$;

create or replace function public.mbc_create_booking(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s mbc_settings; v_day date := (p->>'date')::date; v_start int := (p->>'start_hour')::int;
  v_hours int := (p->>'hours')::int; v_start_at timestamptz; v_code text; v_id uuid;
  v_name text := trim(coalesce(p->>'name','')); v_mobile text := trim(coalesce(p->>'mobile',''));
begin
  select * into s from mbc_settings where id = 1;
  if v_name = '' then raise exception 'Please enter your name.'; end if;
  if length(mbc_digits(v_mobile)) < 10 then raise exception 'Please enter a valid mobile number.'; end if;
  if v_hours < s.studio_min_hours then raise exception 'Minimum booking is % hours.', s.studio_min_hours; end if;
  if v_hours > s.studio_max_hours then raise exception 'Maximum booking is % hours.', s.studio_max_hours; end if;
  if not (extract(isodow from v_day)::int = any (s.studio_days)) then raise exception 'The studio is closed on that day.'; end if;
  if v_start < s.studio_open_hour or v_start + v_hours > s.studio_close_hour then
    raise exception 'Bookings must be between %:00 and %:00.', s.studio_open_hour, s.studio_close_hour; end if;
  v_start_at := (v_day + make_time(v_start, 0, 0)) at time zone 'Asia/Manila';
  if v_start_at < now() then raise exception 'That time has already passed.'; end if;
  if v_day > (now() at time zone 'Asia/Manila')::date + 90 then raise exception 'Bookings open up to 90 days ahead.'; end if;

  perform mbc_expire_pending();
  loop
    v_code := mbc_new_code('S', 5);
    exit when not exists (select 1 from mbc_bookings where code = v_code);
  end loop;

  begin
    insert into mbc_bookings (code, name, mobile, email, guests, purpose, start_at, end_at, hours, rate, amount, credit)
    values (v_code, left(v_name, 80), v_mobile, nullif(trim(coalesce(p->>'email','')), ''),
            nullif(p->>'guests','')::int, left(nullif(trim(coalesce(p->>'purpose','')), ''), 300),
            v_start_at, v_start_at + make_interval(hours => v_hours), v_hours,
            s.studio_rate, s.studio_rate * v_hours, s.studio_credit)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'Sorry, part of that time was just booked. Please pick another slot.';
  end;
  return jsonb_build_object('id', v_id, 'code', v_code, 'amount', s.studio_rate * v_hours);
end $$;

create or replace function public.mbc_get_booking(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'code', code, 'name', name, 'start_at', start_at, 'end_at', end_at,
    'hours', hours, 'rate', rate, 'amount', amount, 'credit', credit, 'credit_used', credit_used,
    'status', status, 'payment_status', payment_status, 'created_at', created_at)
  from mbc_bookings where id = p_id;
$$;

create or replace function public.mbc_join_membership(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t mbc_membership_tiers; v_code text; v_id uuid;
  v_name text := trim(coalesce(p->>'name','')); v_mobile text := trim(coalesce(p->>'mobile',''));
begin
  select * into t from mbc_membership_tiers where slug = p->>'tier' and active;
  if not found then raise exception 'That membership is not available.'; end if;
  if v_name = '' then raise exception 'Please enter your name.'; end if;
  if length(mbc_digits(v_mobile)) < 10 then raise exception 'Please enter a valid mobile number.'; end if;
  loop
    v_code := mbc_new_code('G', 5);
    exit when not exists (select 1 from mbc_members where code = v_code);
  end loop;
  insert into mbc_members (code, name, mobile, email, tier_id, amount)
  values (v_code, left(v_name, 80), v_mobile, nullif(trim(coalesce(p->>'email','')), ''), t.id, t.price)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'amount', t.price);
end $$;

-- The member code is only revealed once staff confirm payment.
create or replace function public.mbc_get_member(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', m.id, 'name', m.name, 'tier', t.name, 'discount_pct', t.discount_pct,
    'amount', m.amount, 'status', m.status, 'payment_status', m.payment_status,
    'code', case when m.status = 'active' then m.code end)
  from mbc_members m join mbc_membership_tiers t on t.id = m.tier_id where m.id = p_id;
$$;

-- Customer taps "I've paid": flags it for the barista to check against the soundbox.
create or replace function public.mbc_claim_payment(p_kind text, p_id uuid, p_ref text)
returns void language plpgsql security definer set search_path = public as $$
declare v_ref text := left(nullif(trim(coalesce(p_ref,'')), ''), 40);
begin
  if p_kind = 'order' then
    update mbc_orders set payment_status = 'claimed', payment_ref = coalesce(v_ref, payment_ref)
     where id = p_id and payment_status = 'unpaid';
  elsif p_kind = 'booking' then
    update mbc_bookings set payment_status = 'claimed', payment_ref = coalesce(v_ref, payment_ref)
     where id = p_id and payment_status = 'unpaid' and status = 'pending_payment';
  elsif p_kind = 'member' then
    update mbc_members set payment_status = 'claimed', payment_ref = coalesce(v_ref, payment_ref)
     where id = p_id and payment_status = 'unpaid';
  end if;
end $$;

-- ---------- function permissions ----------
do $$ declare f text; begin
  -- lock down only this app's functions (other apps may share this schema)
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'mbc\_%'
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
  foreach f in array array[
    'mbc_check_member(text,text)','mbc_check_booking(text)','mbc_place_order(jsonb)','mbc_get_order(uuid)',
    'mbc_busy_slots(date,date)','mbc_create_booking(jsonb)','mbc_get_booking(uuid)',
    'mbc_join_membership(jsonb)','mbc_get_member(uuid)','mbc_claim_payment(text,uuid,text)']
  loop execute format('grant execute on function public.%s to anon, authenticated', f); end loop;
end $$;
grant execute on function public.mbc_is_staff() to authenticated;
grant execute on function public.mbc_digits(text) to anon, authenticated;

-- ---------- realtime for the barista tablet ----------
do $$ begin
  begin alter publication supabase_realtime add table public.mbc_orders;   exception when others then null; end;
  begin alter publication supabase_realtime add table public.mbc_bookings; exception when others then null; end;
  begin alter publication supabase_realtime add table public.mbc_members;  exception when others then null; end;
end $$;

-- pin search_path on the two plain helpers
alter function public.mbc_digits(text) set search_path = public;
alter function public.mbc_new_code(text, int) set search_path = public;
