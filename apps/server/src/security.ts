import type { MiddlewareHandler } from 'hono';

/*
 * The server listens on 127.0.0.1 only, but any web page open in the same browser can still send it requests.
 * Two checks keep other sites out:
 *  - Host must be a loopback name. This defeats DNS rebinding, where an attacker's domain is made to resolve
 *    to 127.0.0.1 so its pages can read the API as if same-origin.
 *  - Origin, when the browser sends one, must be a loopback origin too. This stops cross-site form posts and
 *    "simple" fetches (text/plain bodies need no CORS preflight) from changing data or starting a paid agent run.
 * Requests without an Origin (curl, the launcher's health check) are allowed.
 */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function hostname(hostHeader: string) {
  // "[::1]:4870" → "[::1]", "127.0.0.1:4870" → "127.0.0.1"
  return hostHeader.startsWith('[') ? hostHeader.slice(0, hostHeader.indexOf(']') + 1) : hostHeader.split(':')[0];
}
const isLoopbackHost = (h: string | undefined) => !!h && LOOPBACK.has(hostname(h.toLowerCase()));
function isLoopbackOrigin(origin: string) {
  try { return LOOPBACK.has(new URL(origin).hostname.toLowerCase()); } catch { return false; }
}

export const localOnly = (): MiddlewareHandler => async (c, next) => {
  if (!isLoopbackHost(c.req.header('host'))) return c.json({ error: 'Forbidden host.' }, 403);
  const origin = c.req.header('origin');
  if (origin && origin !== 'null' && !isLoopbackOrigin(origin)) return c.json({ error: 'Forbidden origin.' }, 403);
  if (origin === 'null' && c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.json({ error: 'Forbidden origin.' }, 403);
  await next();
};
