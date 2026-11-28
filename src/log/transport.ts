/* How the page reaches the lifter's workout. Two ways in, same rules (the server checks every save):
   - `mcp`: inside Claude, as the lifter's own Iron Will artifact, through their Iron Will connector
     (the page's `mcp` capability). Full access to their account: today, history, program.
   - `link`: a plain web page opened from a workout link (#k=<key>); the key opens that one session
     through the public `log` endpoint (server/log.ts). No sign-in. */
import type { Session } from './model';

/** The connector's display name on claude.ai, as declared in the app's `mcp` capability. */
export const SERVER = 'Iron Will';
/** The per-workout log endpoint. */
const LOG_API = 'https://ymcjbafrzqoxuwdpalgt.supabase.co/functions/v1/log';

/** What went wrong, for the page to act on. Problems the lifter must fix carry a `Problem`. */
export type Problem = 'no-key' | 'not-found' | 'closed' | 'no-claude' | 'no-connector' | 'reauth' | 'approve' | 'denied' | 'unreachable';
export class TransportError extends Error {
  constructor(public code: 'conflict' | 'refused' | 'retry' | 'problem', message: string = code, public problem?: Problem) { super(message); }
}

export interface Remote { session: Session | null; version: number | null }
export interface Transport {
  kind: 'mcp' | 'link';
  get(): Promise<Remote>;
  /** Returns the new version. Rejects `conflict` when the session changed since `version`. */
  save(s: Session, version: number): Promise<number>;
  /** Account reads for the History and Summary tabs (mcp only). */
  sessions?(): Promise<Session[]>;
  program?(): Promise<string | null>;
}

interface McpError { code: string; message: string }
interface Mcp { callTool(server: string, tool: string, input?: unknown, options?: { cache?: false }): Promise<{ payload?: unknown }> }

const MCP_PROBLEM: Record<string, Problem> = {
  server_not_connected: 'no-connector', selection_required: 'no-connector', server_not_found: 'no-connector',
  needs_reauth: 'reauth', approval_required: 'approve', consent_required: 'approve',
  not_in_manifest: 'denied', blocked_by_policy: 'denied',
  not_granted: 'no-claude', capability_disabled: 'no-claude', capability_removed: 'no-claude',
};

export function mcpTransport(mcp: Mcp): Transport {
  const call = async <T,>(tool: string, input: unknown): Promise<T> => {
    try { return (await mcp.callTool(SERVER, tool, input, { cache: false })).payload as T; } catch (err) {
      const e = err as McpError;
      if (e?.code === 'tool_error') {
        if (/changed since version/.test(e.message)) throw new TransportError('conflict');
        throw new TransportError('refused', e.message || 'The backend refused this change.');
      }
      const p = MCP_PROBLEM[e?.code];
      throw p ? new TransportError('problem', e?.message, p) : new TransportError('retry', e?.message);
    }
  };
  return {
    kind: 'mcp',
    async get() { const r = await call<Remote>('get_session', {}); return { session: r?.session ?? null, version: r?.version ?? null }; },
    async save(s, version) { return (await call<{ version: number }>('log_session', { id: s.id, version, session: s })).version; },
    async sessions() { return (await call<{ sessions?: Session[] }>('list_sessions', { limit: 60 }))?.sessions ?? []; },
    async program() { return (await call<{ text?: string }>('get_program', {}))?.text ?? null; },
  };
}

export function linkTransport(key: string): Transport {
  const req = async <T,>(init?: RequestInit): Promise<T> => {
    let res: Response;
    try { res = await fetch(init ? LOG_API : `${LOG_API}?k=${key}`, { cache: 'no-store', ...init }); } catch { throw new TransportError('retry', 'network'); }
    const body = await res.json().catch(() => ({})) as T & { error?: string; message?: string };
    if (res.ok) return body;
    if (body.error === 'conflict') throw new TransportError('conflict');
    if (body.error === 'not_found') throw new TransportError('problem', 'This workout no longer exists.', 'not-found');
    if (body.error === 'closed') throw new TransportError('problem', 'This workout is closed.', 'closed');
    if (body.error === 'not_allowed' || body.error === 'bad_request') throw new TransportError('refused', body.message ?? body.error);
    throw new TransportError('retry', body.error ?? `http_${res.status}`);
  };
  return {
    kind: 'link',
    get: () => req<Remote>(),
    async save(s, version) {
      return (await req<{ version: number }>({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ k: key, version, session: s }) })).version;
    },
  };
}

/** The chat host's bridge (MCP Apps, in ChatGPT and Claude): the app runs inside the conversation
    and calls the Iron Will tools through the host, as the signed-in lifter. Same tools and rules as
    `mcp`. */
interface HostApp {
  callServerTool(params: { name: string; arguments?: Record<string, unknown> }): Promise<{ isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] }>;
}
export function hostTransport(app: HostApp): Transport {
  return mcpTransport({
    async callTool(_server, tool, input) {
      let r;
      try { r = await app.callServerTool({ name: tool, arguments: (input ?? {}) as Record<string, unknown> }); } catch (e) {
        throw { code: 'upstream_error', message: (e as Error)?.message ?? String(e) };
      }
      const text = r.content?.find(c => c.type === 'text')?.text ?? '';
      if (r.isError) throw { code: 'tool_error', message: text };
      let payload = r.structuredContent;
      if (payload === undefined) { try { payload = JSON.parse(text); } catch { payload = text; } }
      return { payload };
    },
  });
}
