import { handleApi, json } from './api.js';
import { handleMcp } from './mcp.js';
import { checkAccess } from './access.js';
import { HttpError } from './core.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/mcp') return handleMcp(request, env);
    if (env.MCP_ONLY === 'true') return new Response('not found', { status: 404 });

    if (url.pathname.startsWith('/api/')) {
      const auth = await checkAccess(request, env);
      if (!auth.ok) return json({ error: auth.error }, auth.status);
      try {
        return await handleApi(request, env, url);
      } catch (e) {
        if (e instanceof HttpError) return json({ error: e.message }, e.status);
        console.error('api error', e);
        return json({ error: 'internal error' }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
