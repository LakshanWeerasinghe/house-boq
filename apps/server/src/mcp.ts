import { Hono } from 'hono';

/*
 * A minimal MCP server over Streamable HTTP (JSON responses, no server-sent stream), enough for Claude Code's
 * HTTP client: initialize, tools/list, tools/call and ping. Each chat run registers a session under a random
 * token; the agent is given the URL with that token, so a run can only reach its own working copy.
 */

export type McpTool = { name: string; description: string; inputSchema: Record<string, unknown> };
export type McpSession = {
  name: string;
  tools: () => McpTool[];
  call: (name: string, args: Record<string, unknown>) => Promise<{ text: string; isError?: boolean }> | { text: string; isError?: boolean };
};

const sessions = new Map<string, McpSession>();
export function openMcpSession(token: string, s: McpSession) { sessions.set(token, s); }
export function closeMcpSession(token: string) { sessions.delete(token); }

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const ok = (id: Rpc['id'], result: unknown) => ({ jsonrpc: '2.0', id, result });
const fail = (id: Rpc['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handle(s: McpSession, m: Rpc) {
  switch (m.method) {
    case 'initialize': {
      const v = typeof m.params?.protocolVersion === 'string' ? m.params.protocolVersion : '2025-06-18';
      return ok(m.id, { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: { name: s.name, version: '1.0.0' } });
    }
    case 'ping': return ok(m.id, {});
    case 'tools/list': return ok(m.id, { tools: s.tools() });
    case 'tools/call': {
      const name = String(m.params?.name || ''), args = (m.params?.arguments || {}) as Record<string, unknown>;
      try {
        const r = await s.call(name, args);
        return ok(m.id, { content: [{ type: 'text', text: r.text }], isError: !!r.isError });
      } catch (e) {
        console.error(`MCP tool ${name} failed:`, e);
        return ok(m.id, { content: [{ type: 'text', text: `The tool failed: ${(e as Error).message}` }], isError: true });
      }
    }
    default: return fail(m.id, -32601, `Method not found: ${m.method}`);
  }
}

export const mcp = new Hono();
mcp.post('/:token', async c => {
  const s = sessions.get(c.req.param('token'));
  if (!s) return c.json(fail(null, -32001, 'Unknown or finished session.'), 404);
  const body = await c.req.json().catch(() => null) as Rpc | Rpc[] | null;
  if (!body) return c.json(fail(null, -32700, 'Parse error'), 400);
  const msgs = Array.isArray(body) ? body : [body];
  const replies = [];
  for (const m of msgs) if (m.id !== undefined && m.id !== null) replies.push(await handle(s, m));  // notifications get no reply
  if (!replies.length) return c.body(null, 202);
  return c.json(Array.isArray(body) ? replies : replies[0]);
});
/* no server-initiated stream and no session teardown to do */
mcp.get('/:token', c => c.body(null, 405, { Allow: 'POST' }));
mcp.delete('/:token', c => c.body(null, 200));
