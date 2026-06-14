-- Run this in Supabase SQL editor once before deploying the Worker.
-- Creates the `profiles` table the auth proxy reads/writes.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  username text unique,
  name text,
  phone text,
  avatar_url text,
  tier text default 'free' check (tier in ('free','premium','coaching')),
  locale text default 'en',
  exam_targets text[] default '{}',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Indexes
create index if not exists idx_profiles_username on public.profiles(username);
create index if not exists idx_profiles_email on public.profiles(email);

-- RLS: users can read/update their own row only
alter table public.profiles enable row level security;

drop policy if exists "profiles_read_own" on public.profiles;
create policy "profiles_read_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Service role bypasses RLS — the Worker uses service_role key,
-- so the upsert/update flows from /auth/signup and /auth/update work.
-- End users hitting Supabase directly with anon key can only read/update
-- their own row.

-- Trigger: keep updated_at fresh
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
