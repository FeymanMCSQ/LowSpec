# Community Playability Reports Setup (\$0 Free Tier)

LowSpec's `api/reports.mjs` endpoint (`web/community-reports.mjs`) powers ProtonDB-style player playability reports on every `/game/<appid>` page with zero npm dependencies.

## Option 1 (Fastest, 60 seconds, \$0): Upstash Redis on Vercel Marketplace
1. Open the LowSpec project in **Vercel Dashboard -> Storage -> Browse Marketplace -> Upstash Redis**.
2. Choose the **Free** plan (500,000 commands/month, \$0) and connect it to the LowSpec project.
3. Vercel automatically injects `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` + `KV_REST_API_TOKEN`).
4. Trigger a redeploy. Reports start saving persistently right away with zero SQL setup.

## Option 2 (\$0): Supabase Postgres Free Tier
1. Create a free Supabase project and run this SQL once in the SQL Editor:
   ```sql
   create table if not exists public.community_reports (
     id uuid primary key,
     appid integer not null,
     cpu text not null,
     gpu text not null,
     ram_gb integer not null,
     ram_channel text not null default 'unknown',
     outcome text not null check (outcome in ('playable', 'tweaks', 'unplayable')),
     resolution text not null default '720p',
     preset text not null default 'low',
     note text not null default '',
     created_at timestamptz not null default now()
   );
   create index if not exists community_reports_appid_created_idx
     on public.community_reports (appid, created_at desc);
   ```
2. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Vercel Environment Variables (Production) and redeploy.
