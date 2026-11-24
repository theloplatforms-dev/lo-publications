-- LO Publications: leads + automatic follow-up emails.
-- Everyone who uses the contact form, submits a manuscript or subscribes to the
-- newsletter lands here. A daily job (/api/cron/follow-ups) keeps emailing them
-- until an admin marks them as a client or they unsubscribe.
-- Paste into Supabase → SQL Editor → Run. Safe to run more than once.

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,                 -- always stored lowercase
  name text,
  source text not null default 'contact'
    check (source in ('contact', 'manuscript', 'newsletter')),
  interest text,                              -- e.g. message type or book title
  last_message text,
  status text not null default 'active'
    check (status in ('active', 'client', 'unsubscribed')),
  follow_up_step int not null default 0,      -- how many follow-ups have been sent
  next_follow_up_at timestamptz,              -- null = no more follow-ups scheduled
  last_contacted_at timestamptz,
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists leads_due_idx
  on public.leads (next_follow_up_at)
  where status = 'active';

-- Public visitors never read or write this table directly: the API routes use
-- the service-role key. Signed-in admins can view and manage leads.
alter table public.leads enable row level security;

drop policy if exists "Admins manage leads" on public.leads;
create policy "Admins manage leads" on public.leads
  for all to authenticated using (true) with check (true);
