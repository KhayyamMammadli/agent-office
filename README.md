# Agent Office

Multi-project AI agent operations platform for Açar, Axtar.az, ASIMOS, AdYarat and media workflows.

## Planned workspaces

- Açar
- Axtar.az
- ASIMOS
- AdYarat
- YouTube production

## Current MVP

- Responsive operations dashboard
- Project-filtered agent office
- Task composer and approval modes
- Provider selection (automatic, OpenAI, Claude)
- Queue and live activity views
- Secure Supabase schema with RLS and indexed queue tables
- Render Blueprint

## Infrastructure

- Supabase organization: Agent Office
- Supabase project: agent-office
- Deployment target: Render

## Local run

```bash
npm start
```

Open http://localhost:3000. The UI currently runs with demo data; the next milestone connects authentication and live Supabase records.
