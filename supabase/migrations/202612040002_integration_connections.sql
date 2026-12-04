create table if not exists public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('github','youtube')),
  project_key text not null,
  external_account_id text not null,
  external_account_name text not null,
  access_token_encrypted text not null,
  refresh_token_encrypted text,
  scopes text[] not null default '{}',
  expires_at timestamptz,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  unique (provider, project_key, external_account_id)
);

alter table public.integration_connections enable row level security;
revoke all on public.integration_connections from anon, authenticated;
