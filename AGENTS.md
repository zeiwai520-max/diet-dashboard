# Notes for coding agents

Read this before changing anything. Setup and deploy commands are in README.md.

## What this is

Sarah's personal diet dashboard: daily protein target (100 g) and calorie budget
per training day type, a food library with stock that is deducted when food is
eaten, a rule-based "what else can I eat to reach my protein" recommender, and an
MCP endpoint so AI clients can read and update the data.

## Live deployment

- Dashboard: `https://diet-dashboard.zeiwai520.workers.dev`, behind Cloudflare
  Access (email one-time PIN, Sarah only). Config: `wrangler.jsonc`.
- MCP: `https://diet-dashboard-mcp.zeiwai520.workers.dev/mcp`, a second Worker
  (`wrangler.mcp.jsonc`, `MCP_ONLY=true`) that serves only `/mcp` and checks
  the `MCP_TOKEN` bearer token. It is deliberately not behind Access because MCP
  clients cannot complete the email login.
- Both Workers share the D1 database `diet-dashboard`. Deploying either one
  never touches the data; schema changes go through `migrations/` and
  `npm run db:migrate:remote`.
- After changing `src/`, redeploy both: `npm run deploy` and
  `npx wrangler deploy -c wrangler.mcp.jsonc`.

## Secrets (never commit, never print)

- Worker secrets: `MCP_TOKEN` (both Workers), `ACCESS_AUD`,
  `ACCESS_TEAM_DOMAIN`, `ALLOWED_EMAIL` (dashboard Worker).
- The MCP token lives only on Sarah's Mac in `~/.config/diet-dashboard/mcp_token`.
- `.dev.vars` is for local development only and is git-ignored.

## Rules

- Chat with Sarah in Chinese. Code, comments, docs and commit messages in
  English. The UI text and food data (names, notes) are Chinese on purpose.
- Nutrition targets and food values come from her plan file
  `~/ClaudeProjects/MEMORY/personal/weight-loss-plan.md`. Do not change targets
  or invent nutrition numbers; mark estimates as unverified.
- The API fails closed when Access is not configured. Keep it that way.
- Ask before deleting data, changing Cloudflare/Access settings, or pushing.
- Run `npm test` after touching `src/logic.js`.
