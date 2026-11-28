-- Iron Will backend: one program and many sessions per user. Every row belongs to a Supabase Auth
-- user and row-level security keeps people apart; the MCP server queries as the signed-in user.

create table public.programs (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  text text not null,
  updated_at timestamptz not null default now()
);

-- A session is the same document the log page has always used (src/log/model.ts `Session`), kept
-- whole in `doc`. The other columns are copied from it by a trigger so they can be queried.
create table public.sessions (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (id ~ '^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$'),
  date date not null,
  title text not null,
  status text not null check (status in ('planned', 'active', 'done', 'skipped')),
  test boolean not null default false,
  doc jsonb not null,
  -- Bumped on every write. Writers send the version they read, so a stale device can't overwrite.
  version int not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- At most one session on a person's phone at a time.
create unique index sessions_one_open on public.sessions (user_id) where status in ('planned', 'active');
create index sessions_by_date on public.sessions (user_id, date desc);

create function public.sessions_sync() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.doc->>'id' is distinct from new.id then raise exception 'doc.id must match id'; end if;
  new.date := (new.doc->>'date')::date;
  new.title := new.doc->>'title';
  new.status := new.doc->>'status';
  new.test := coalesce((new.doc->>'test')::boolean, false);
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then raise exception 'user_id is fixed'; end if;
    new.version := old.version + 1;
  else
    new.version := 1;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger sessions_sync before insert or update on public.sessions
  for each row execute function public.sessions_sync();

create function public.programs_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger programs_touch before insert or update on public.programs
  for each row execute function public.programs_touch();

alter table public.programs enable row level security;
alter table public.sessions enable row level security;

-- Own rows only. No delete policies: training history is never deleted through the app.
create policy "own program" on public.programs for select to authenticated using ((select auth.uid()) = user_id);
create policy "own program insert" on public.programs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own program update" on public.programs for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own sessions" on public.sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy "own sessions insert" on public.sessions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own sessions update" on public.sessions for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.programs, public.sessions from anon;
grant select, insert, update on public.programs, public.sessions to authenticated;

-- One row per planned set of every finished, non-test session: the shape for analysis.
create view public.sets with (security_invoker = true) as
select s.user_id, s.id as session, s.date, s.title as workout,
       i.ord::int as item, i.it->>'ex' as ex, i.it->>'name' as exercise,
       x.ord::int as set_no, coalesce(nullif(x.st->>'t', ''), 'n') as type,
       coalesce((x.st->>'done')::boolean, false) as done,
       (x.st->>'w')::numeric as weight, (x.st->>'r')::int as reps,
       (x.st->>'tw')::numeric as target_weight, (x.st->>'tr')::int as target_reps,
       s.doc->>'unit' as unit
from public.sessions s
cross join lateral jsonb_array_elements(s.doc->'items') with ordinality as i(it, ord)
cross join lateral jsonb_array_elements(i.it->'sets') with ordinality as x(st, ord)
where s.status = 'done' and not s.test;
revoke all on public.sets from anon;
grant select on public.sets to authenticated;
