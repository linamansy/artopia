-- Artopia upgrade (December 2026): bookings wait for owner review, and one booking can cover a group.
-- Run this ONCE in the Supabase SQL editor, AFTER supabase.sql, and BEFORE deploying the matching website code.
-- It is safe to run again.

-- 1. Group bookings: number of people per booking (1 to 6). Amounts scale with the group.
alter table public.christmas_bookings add column if not exists participants integer not null default 1;
alter table public.christmas_bookings drop constraint if exists christmas_bookings_participants_check;
alter table public.christmas_bookings add constraint christmas_bookings_participants_check check (participants between 1 and 6);
alter table public.christmas_bookings drop constraint if exists christmas_bookings_total_amount_check;
alter table public.christmas_bookings drop constraint if exists christmas_bookings_deposit_amount_check;
alter table public.christmas_bookings drop constraint if exists christmas_bookings_balance_amount_check;
alter table public.christmas_bookings add constraint christmas_bookings_total_amount_check check (total_amount = 680 * participants);
alter table public.christmas_bookings add constraint christmas_bookings_deposit_amount_check check (deposit_amount = 340 * participants);
alter table public.christmas_bookings add constraint christmas_bookings_balance_amount_check check (balance_amount = 340 * participants);

-- 2. Review step: new bookings start as 'pending' and still hold their seats; the owner confirms or cancels.
alter table public.christmas_bookings drop constraint if exists christmas_bookings_booking_status_check;
alter table public.christmas_bookings drop constraint if exists christmas_bookings_payment_status_check;
alter table public.christmas_bookings add constraint christmas_bookings_booking_status_check check (booking_status in ('pending','confirmed','cancelled'));
alter table public.christmas_bookings add constraint christmas_bookings_payment_status_check check (payment_status in ('pending','confirmed','cancelled'));
alter table public.christmas_bookings alter column booking_status set default 'pending';
alter table public.christmas_bookings alter column payment_status set default 'pending';
alter table public.christmas_bookings alter column payment_confirmed_at drop not null;
alter table public.christmas_bookings alter column payment_confirmed_at drop default;

drop policy if exists "Customers submit confirmed Christmas bookings" on public.christmas_bookings;
drop policy if exists "Customers submit Christmas bookings for review" on public.christmas_bookings;
create policy "Customers submit Christmas bookings for review" on public.christmas_bookings for insert to anon, authenticated
  with check (booking_status = 'pending' and payment_status = 'pending');

-- Seats taken = people in pending + confirmed bookings.
create or replace function public.christmas_seats_taken(p_slot text, p_exclude uuid default null)
returns integer language sql stable security definer set search_path = public
as $$
  select coalesce(sum(participants),0)::integer from public.christmas_bookings
  where slot_id = p_slot and booking_status in ('pending','confirmed') and (p_exclude is null or id <> p_exclude)
$$;

create or replace function public.confirm_christmas_booking()
returns trigger language plpgsql security definer set search_path = public
as $$
declare slot_capacity integer; slot_active boolean; day_active boolean;
begin
  select s.capacity,s.active,d.active into slot_capacity,slot_active,day_active
    from public.christmas_slots s join public.christmas_event_days d on d.day_code=s.day_code
    where s.id=new.slot_id for update of s;
  if slot_capacity is null or not slot_active or not day_active then raise exception 'This time slot is unavailable'; end if;
  if not exists(select 1 from storage.objects where bucket_id='artopia-payment-screenshots' and name=new.screenshot_path) then raise exception 'Upload your InstaPay screenshot first'; end if;
  if new.participants is null or new.participants < 1 then new.participants := 1; end if;
  if public.christmas_seats_taken(new.slot_id) + new.participants > slot_capacity then raise exception 'No spots remain in this time slot'; end if;
  new.total_amount := 680 * new.participants; new.deposit_amount := 340 * new.participants; new.balance_amount := 340 * new.participants;
  new.booking_status := 'pending'; new.payment_status := 'pending'; new.payment_confirmed_at := null;
  return new;
end $$;

-- Reopening a cancelled booking must not overbook the slot.
create or replace function public.guard_christmas_booking_update()
returns trigger language plpgsql security definer set search_path = public
as $$ declare slot_capacity integer;
begin
  if new.booking_status in ('pending','confirmed') and (old.booking_status = 'cancelled' or new.slot_id <> old.slot_id or new.participants <> old.participants) then
    select capacity into slot_capacity from public.christmas_slots where id = new.slot_id for update;
    if public.christmas_seats_taken(new.slot_id, new.id) + new.participants > slot_capacity then raise exception 'No spots remain in this time slot'; end if;
  end if;
  if new.booking_status = 'confirmed' and new.payment_confirmed_at is null then new.payment_confirmed_at := now(); end if;
  return new;
end $$;
drop trigger if exists christmas_booking_update_guard on public.christmas_bookings;
create trigger christmas_booking_update_guard before update on public.christmas_bookings for each row execute function public.guard_christmas_booking_update();

create or replace function public.guard_christmas_slot_capacity()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.capacity < public.christmas_seats_taken(new.id) then raise exception 'Capacity cannot be lower than the number of booked customers'; end if;
  return new;
end $$;

create or replace function public.public_workshop_slot_availability()
returns table(slot_id text,day_code text,day_name text,event_date date,start_time text,end_time text,capacity integer,booked_count bigint,seats_remaining integer,active boolean)
language sql stable security definer set search_path = public
as $$
  select s.id,d.day_code,d.day_name,d.event_date,to_char(s.start_time,'HH24:MI'),to_char(s.end_time,'HH24:MI'),s.capacity,
    coalesce(sum(b.participants) filter (where b.booking_status in ('pending','confirmed')),0)::bigint,
    greatest(0,s.capacity-coalesce(sum(b.participants) filter (where b.booking_status in ('pending','confirmed')),0)::integer),s.active and d.active
  from public.christmas_slots s join public.christmas_event_days d on d.day_code=s.day_code
  left join public.christmas_bookings b on b.slot_id=s.id
  where s.active and d.active
  group by s.id,d.day_code,d.day_name,d.event_date,s.start_time,s.end_time,s.capacity,s.active,d.active
  order by case d.day_code when 'thu' then 1 when 'fri' then 2 else 3 end,s.start_time
$$;
grant execute on function public.public_workshop_slot_availability() to anon, authenticated;
