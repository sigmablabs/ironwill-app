-- Per-lifter settings the coach needs across conversations: where their Iron Will app lives and which
-- version it runs, so any Claude can tell whether to install or update it.
create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  app_url text check (app_url ~ '^https://claude\.ai/(code/)?artifact/[A-Za-z0-9-]+$'),
  app_version text,
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before insert or update on public.profiles
  for each row execute function public.programs_touch();
alter table public.profiles enable row level security;
create policy "own profile" on public.profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy "own profile insert" on public.profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own profile update" on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.profiles from anon;
grant select, insert, update on public.profiles to authenticated;
