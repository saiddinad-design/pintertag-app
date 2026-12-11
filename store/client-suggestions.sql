-- Pintertag: client suggestions from a client link.
-- Paste this whole file once into Supabase → SQL Editor → Run. Safe to run again.
--
-- pt_links:   one row per open client link (a random secret that only the link carries).
-- pt_suggest: what a client proposes (new order, caption edits). The owner reads it in the app and accepts or rejects it.
-- A client never writes to the plan itself: the only door is pt_suggest_add, which checks the link secret.

create table if not exists public.pt_links (
  secret text primary key check (length(secret) between 20 and 64),
  owner uuid not null references auth.users(id) on delete cascade,
  acc text not null check (length(acc) <= 64),
  created_at timestamptz not null default now()
);
alter table public.pt_links enable row level security;
drop policy if exists "own links" on public.pt_links;
create policy "own links" on public.pt_links for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

create table if not exists public.pt_suggest (
  id bigserial primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  acc text not null,
  data jsonb not null,
  status text not null default 'new' check (status in ('new', 'done', 'rejected')),
  created_at timestamptz not null default now()
);
create index if not exists pt_suggest_owner_new on public.pt_suggest (owner) where status = 'new';
alter table public.pt_suggest enable row level security;
drop policy if exists "own suggestions read" on public.pt_suggest;
drop policy if exists "own suggestions update" on public.pt_suggest;
drop policy if exists "own suggestions delete" on public.pt_suggest;
create policy "own suggestions read" on public.pt_suggest for select to authenticated using (owner = auth.uid());
create policy "own suggestions update" on public.pt_suggest for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy "own suggestions delete" on public.pt_suggest for delete to authenticated using (owner = auth.uid());

-- the client's only way in: needs the link secret, small payload, at most 30 waiting suggestions per link
create or replace function public.pt_suggest_add(p_secret text, p_data jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare l public.pt_links;
begin
  select * into l from public.pt_links where secret = p_secret;
  if not found then return false; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 60000 then return false; end if;
  if (select count(*) from public.pt_suggest where owner = l.owner and acc = l.acc and status = 'new') >= 30 then return false; end if;
  insert into public.pt_suggest (owner, acc, data) values (l.owner, l.acc, p_data);
  return true;
end $$;
revoke all on function public.pt_suggest_add(text, jsonb) from public;
grant execute on function public.pt_suggest_add(text, jsonb) to anon, authenticated;

-- table rights for signed-in owners (this project does not grant them by default); clients get none
grant select, insert, update, delete on public.pt_links to authenticated;
grant select, update, delete on public.pt_suggest to authenticated;
revoke all on public.pt_links from anon;
revoke all on public.pt_suggest from anon;
