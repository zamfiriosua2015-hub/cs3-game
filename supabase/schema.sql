-- Counter Strike 3 multiplayer - ruleaza acest SQL in Supabase: SQL Editor -> New query -> Run
create table if not exists public.cs3_state (
  id int primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
-- Fara politici publice: doar service_role key (serverul Vercel) poate citi/scrie.
alter table public.cs3_state enable row level security;
insert into public.cs3_state (id, data) values (1, '{"accounts":[],"sessions":[],"invites":[],"matches":[]}'::jsonb)
on conflict (id) do nothing;
