// Verifies the Cloudflare Access JWT on API requests (defence in depth: Access
// already blocks unauthenticated visitors at the edge). Fails closed when Access
// is not configured, unless ALLOW_UNAUTHENTICATED=true (local development only).

const CERTS_TTL_MS = 60 * 60 * 1000;
let certsCache = { url: null, keys: null, fetchedAt: 0 };

const b64urlToBytes = (s) => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};
const decodeJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

async function signingKeys(teamDomain) {
  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  if (certsCache.url === url && Date.now() - certsCache.fetchedAt < CERTS_TTL_MS) return certsCache.keys;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`could not fetch Access certs: ${res.status}`);
  const { keys } = await res.json();
  certsCache = { url, keys, fetchedAt: Date.now() };
  return keys;
}

export async function checkAccess(request, env) {
  if (env.ALLOW_UNAUTHENTICATED === 'true') return { ok: true, email: 'local-dev' };
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    return { ok: false, status: 503, error: 'Cloudflare Access is not configured' };
  }
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) return { ok: false, status: 401, error: 'not signed in' };

  try {
    const [h, p, s] = token.split('.');
    const header = decodeJson(h);
    const payload = decodeJson(p);
    const jwk = (await signingKeys(env.ACCESS_TEAM_DOMAIN)).find((k) => k.kid === header.kid);
    if (!jwk || header.alg !== 'RS256') return { ok: false, status: 401, error: 'unknown signing key' };
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(s), new TextEncoder().encode(`${h}.${p}`));
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    const now = Date.now() / 1000;
    if (!valid || !audiences.includes(env.ACCESS_AUD) || payload.exp < now
      || payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) {
      return { ok: false, status: 401, error: 'invalid session' };
    }
    if (env.ALLOWED_EMAIL && payload.email?.toLowerCase() !== env.ALLOWED_EMAIL.toLowerCase()) {
      return { ok: false, status: 403, error: 'this account is not allowed' };
    }
    return { ok: true, email: payload.email };
  } catch (e) {
    console.error('access check failed', e);
    return { ok: false, status: 401, error: 'invalid session' };
  }
}

/** Constant-time comparison for the MCP bearer token. */
export function tokenMatches(given, expected) {
  if (!given || !expected) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
