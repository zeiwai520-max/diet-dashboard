# diet-dashboard

Personal dashboard for a daily protein target and a calorie budget, with a food
library whose stock changes as food is eaten. Runs on Cloudflare Workers + D1,
works on a phone (add it to the home screen), and exposes an MCP endpoint so
Claude, Codex or any MCP client can read and update the data.

## What it does

- **Day view**: protein vs. target, calories vs. the target for the day type
  (strength / cardio / rest, or maintenance), split into *eaten* and *planned*.
  Planned food counts toward the budget, so you can check a plan before eating.
- **Food library**: values per 100 g / 100 ml as eaten (cooked weight for cooked
  food), optional countable unit (盒, 个, 包), "verified" flag for label data.
- **Stock**: tracked foods are deducted when an entry is marked eaten and given
  back when it is un-eaten or deleted. Every change is logged (`stock_events`).
  Untracked staples just have an in stock / out of stock flag.
- **Protein gap suggestions**: a rule-based search over foods currently in stock
  that closes the remaining protein gap with the fewest calories. Vegetables and
  fruit are never suggested as protein sources. No AI needed.
- **MCP** (`/mcp`): `get_day`, `set_day_type`, `list_foods`, `log_food`,
  `update_entry`, `delete_entry`, `recommend_protein`, `adjust_stock`,
  `add_food`, `update_food`, `get_settings`.

Default targets come from `weight-loss-plan.md` v2.1 and can be changed in the
Settings tab.

## Layout

```
src/index.js    router: /mcp, /api/*, static assets
src/api.js      REST API for the web page
src/mcp.js      stateless MCP server (Streamable HTTP, JSON responses)
src/core.js     D1 queries and use cases shared by API and MCP
src/logic.js    pure nutrition math and the recommender (unit tested)
src/access.js   Cloudflare Access JWT check, MCP token check
public/         the web page (no build step)
migrations/     schema and the initial food library
```

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev            # http://127.0.0.1:8787
npm test
```

## Deploying

1. `npx wrangler login`
2. `npx wrangler d1 create diet-dashboard` and put the returned `database_id`
   into `wrangler.jsonc`.
3. `npm run db:migrate:remote`
4. `npx wrangler secret put MCP_TOKEN` (a long random string, e.g. `openssl rand -hex 32`).
5. `npm run deploy`
6. Protect the site with Cloudflare Access (email one-time PIN):
   - Workers & Pages → diet-dashboard → Settings → Domains & Routes →
     enable Cloudflare Access on the `workers.dev` route, allow only your email.
   - Copy the application's AUD tag and your team domain, then:
     ```bash
     npx wrangler secret put ACCESS_AUD
     npx wrangler secret put ACCESS_TEAM_DOMAIN   # e.g. yourteam.cloudflareaccess.com
     npx wrangler secret put ALLOWED_EMAIL
     ```
   The API refuses every request until `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN`
   are set (fails closed).
7. Deploy the MCP-only Worker. It shares the D1 database, serves nothing but
   `/mcp`, and is not behind Access (MCP clients cannot do the email login), so
   it relies on `MCP_TOKEN`:
   ```bash
   npx wrangler deploy -c wrangler.mcp.jsonc
   npx wrangler secret put MCP_TOKEN -c wrangler.mcp.jsonc
   ```

## Connecting an AI client over MCP

Claude Code:

```bash
claude mcp add --transport http diet-dashboard https://diet-dashboard-mcp.<subdomain>.workers.dev/mcp \
  --header "Authorization: Bearer $DIET_MCP_TOKEN"
```

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.diet-dashboard]
url = "https://diet-dashboard-mcp.<subdomain>.workers.dev/mcp"
bearer_token_env_var = "DIET_MCP_TOKEN"
```

To add a food found on the web, let the agent look it up (for example with the
ego lite browser) and call `add_food` with `source` set to where the numbers
came from. Only set `verified` for values read from a package label.
