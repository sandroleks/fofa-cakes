-- Nothing in public is reachable until it is granted below.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated, service_role;

-- Who may use this Fofa. Filled in from the dashboard; the app can't see it.
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table private.members (
  email text primary key check (email = lower(email)),
  added_at timestamptz not null default now()
);

create function private.is_member() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join private.members m on m.email = lower(u.email)
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
  );
$$;
grant execute on function private.is_member() to authenticated;

create function public.is_member() returns boolean
language sql stable security invoker set search_path = ''
as $$ select private.is_member(); $$;
grant execute on function public.is_member() to authenticated;

create type public.unit as enum ('g', 'kg', 'ml', 'L', 'piece');
create type public.cake_type as enum ('cheesecake', 'cake', 'dessert');

-- numeric has no fixed scale on purpose: old recipes hold amounts such as
-- 149.38271604938272, and rounding them would change prices.
-- Every number must also be below Infinity. That refuses NaN too, because
-- Postgres sorts NaN above everything.
create table public.settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  hourly_rate numeric not null check (hourly_rate >= 0 and hourly_rate < 'Infinity'),
  box numeric not null check (box >= 0 and box < 'Infinity'),
  energy numeric not null check (energy >= 0 and energy < 'Infinity'),
  delivery numeric not null check (delivery >= 0 and delivery < 'Infinity'),
  markup numeric not null check (markup >= 0 and markup < 'Infinity'),
  menu_title text not null check (length(menu_title) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  legacy_id text,
  name text not null check (btrim(name) <> ''),
  price numeric not null check (price >= 0 and price < 'Infinity'),
  amount numeric check (amount > 0 and amount < 'Infinity'),
  unit public.unit not null,
  note text not null default '',
  checked_on date,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, legacy_id)
);

create table public.cakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  legacy_id text,
  name text not null check (btrim(name) <> ''),
  type public.cake_type not null,
  tin_cm numeric check (tin_cm > 0 and tin_cm < 'Infinity'),
  description text not null default '' check (length(description) <= 160),
  weight_label text not null default '' check (length(weight_label) <= 40),
  on_menu boolean not null default false,
  box numeric not null check (box >= 0 and box < 'Infinity'),
  energy numeric not null check (energy >= 0 and energy < 'Infinity'),
  delivery numeric not null check (delivery >= 0 and delivery < 'Infinity'),
  labour_hours numeric not null check (labour_hours >= 0 and labour_hours < 'Infinity'),
  markup numeric not null check (markup >= 0 and markup < 'Infinity'),
  my_price numeric check (my_price > 0 and my_price < 'Infinity'),
  position integer not null default 0,
  version integer not null default 1,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, legacy_id)
);

create table public.cake_ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cake_id uuid not null,
  ingredient_id uuid,
  amount numeric check (amount > 0 and amount < 'Infinity'),
  unit public.unit not null,
  position integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cake_id, position),
  -- Both keys include user_id, so a row can't point at someone else's data.
  foreign key (cake_id, user_id) references public.cakes (id, user_id) on delete cascade,
  foreign key (ingredient_id, user_id) references public.ingredients (id, user_id)
);
create index on public.cake_ingredients (user_id);
create index on public.cake_ingredients (ingredient_id);

create function private.touch() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function private.touch_cake() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger touch before update on public.settings for each row execute function private.touch();
create trigger touch before update on public.ingredients for each row execute function private.touch();
create trigger touch before update on public.cake_ingredients for each row execute function private.touch();
create trigger touch before update on public.cakes for each row execute function private.touch_cake();

-- Access. Rows are only ever hidden with deleted_at, so the app gets no delete
-- right except on recipe rows, which are replaced whenever a cake is saved.
revoke all on public.settings, public.ingredients, public.cakes, public.cake_ingredients
  from anon, authenticated, service_role;
grant select, insert, update on public.settings, public.ingredients, public.cakes to authenticated;
grant select, insert, delete on public.cake_ingredients to authenticated;

do $$
declare
  t text;
  mine constant text := '(select private.is_member()) and user_id = (select auth.uid())';
begin
  foreach t in array array['settings', 'ingredients', 'cakes', 'cake_ingredients'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "read own" on public.%I for select to authenticated using (%s)', t, mine);
    execute format('create policy "add own" on public.%I for insert to authenticated with check (%s)', t, mine);
  end loop;
  foreach t in array array['settings', 'ingredients', 'cakes'] loop
    execute format('create policy "change own" on public.%I for update to authenticated using (%s) with check (%s)', t, mine, mine);
  end loop;
end;
$$;
create policy "replace own" on public.cake_ingredients for delete to authenticated
  using ((select private.is_member()) and user_id = (select auth.uid()));
