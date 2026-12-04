create extension if not exists pgcrypto;

create type public.project_status as enum ('active','paused','archived');
create type public.agent_status as enum ('active','waiting','paused','offline','error');
create type public.task_status as enum ('queued','running','approval','completed','failed','cancelled');
create type public.approval_mode as enum ('automatic','approval','draft');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  status public.project_status not null default 'active',
  monthly_budget_usd numeric(10,2) not null default 25 check (monthly_budget_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, slug)
);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  role text not null,
  provider text not null default 'auto' check (provider in ('auto','openai','anthropic')),
  model text,
  status public.agent_status not null default 'waiting',
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  prompt text not null,
  status public.task_status not null default 'queued',
  approval_mode public.approval_mode not null default 'approval',
  progress smallint not null default 0 check (progress between 0 and 100),
  priority smallint not null default 50 check (priority between 0 and 100),
  result jsonb,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.activity_logs (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  agent_id uuid references public.agents(id) on delete set null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index projects_owner_status_idx on public.projects(owner_id, status);
create index agents_project_status_idx on public.agents(project_id, status);
create index tasks_project_status_created_idx on public.tasks(project_id, status, created_at desc);
create index tasks_queue_idx on public.tasks(priority desc, created_at) where status = 'queued';
create index activity_project_created_idx on public.activity_logs(project_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.agents enable row level security;
alter table public.tasks enable row level security;
alter table public.activity_logs enable row level security;

create policy "profiles_own_all" on public.profiles for all to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "projects_own_all" on public.projects for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "agents_own_all" on public.agents for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "tasks_own_all" on public.tasks for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "activity_own_read" on public.activity_logs for select to authenticated using ((select auth.uid()) = owner_id);

revoke all on public.profiles, public.projects, public.agents, public.tasks, public.activity_logs from anon;
grant select, insert, update, delete on public.profiles, public.projects, public.agents, public.tasks to authenticated;
grant select on public.activity_logs to authenticated;

