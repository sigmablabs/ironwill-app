-- Per-workout log links. Every session gets a random key (256 bits, hex). The coach hands the lifter a
-- link carrying it; the public `log` function lets whoever holds the key read and log that one
-- session, and nothing else, until it is finished (plus a grace period for feedback).
alter table public.sessions
  add column log_key text not null
  default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
create unique index sessions_log_key on public.sessions (log_key);

-- The key is fixed for the session's life: nobody rotates it by writing the row.
create or replace function public.sessions_sync() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.doc->>'id' is distinct from new.id then raise exception 'doc.id must match id'; end if;
  new.date := (new.doc->>'date')::date;
  new.title := new.doc->>'title';
  new.status := new.doc->>'status';
  new.test := coalesce((new.doc->>'test')::boolean, false);
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then raise exception 'user_id is fixed'; end if;
    new.log_key := old.log_key;
    new.version := old.version + 1;
  else
    new.version := 1;
  end if;
  new.updated_at := now();
  return new;
end $$;
