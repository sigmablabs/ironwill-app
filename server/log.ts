/* The per-workout log endpoint, run as the Supabase Edge Function `log` (built by
   scripts/build-mcp.mjs into supabase/functions/log/). No sign-in: the workout link the coach hands
   out carries the session's random `log_key`, and that key alone opens that one session.

     GET  ?k=<key>                     → { session, version }
     POST { k, version, session }      → { version }   (409 conflict, 410 closed, 422 not allowed)

   It runs with the service key but every query is pinned to the key's row. A key stops working once
   the session is skipped, or a day after it was finished (time to add feedback). The page may only
   record what's planned (checkPageEdit); plan changes go through the coach. */
import { withSupabase } from '@supabase/server';
import type { Session } from '../src/log/model';
import { checkPageEdit } from '../src/log/plan';

const KEY = /^[0-9a-f]{64}$/;
const GRACE = 24 * 3600 * 1000;

interface Row { id: string; doc: Session; version: number; status: string }

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const closed = (r: Row) => r.status === 'skipped' || (r.status === 'done' && (r.doc.end ?? 0) + GRACE < Date.now());

Deno.serve(withSupabase({ auth: 'none' }, async (req, { supabaseAdmin }) => {
  const db = supabaseAdmin as unknown as { from(t: string): any };
  const load = async (k: string): Promise<Row | null> => {
    const { data, error } = await db.from('sessions').select('id, doc, version, status').eq('log_key', k).maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  };

  try {
    if (req.method === 'GET') {
      const k = new URL(req.url).searchParams.get('k') ?? '';
      if (!KEY.test(k)) return json({ error: 'not_found' }, 404);
      const r = await load(k);
      if (!r) return json({ error: 'not_found' }, 404);
      if (closed(r)) return json({ error: 'closed', status: r.status }, 410);
      return json({ session: r.doc, version: r.version });
    }
    if (req.method === 'POST') {
      const body = await req.json().catch(() => null) as { k?: string; version?: number; session?: Session } | null;
      if (!body || !KEY.test(body.k ?? '') || typeof body.version !== 'number' || !body.session) return json({ error: 'bad_request' }, 400);
      const r = await load(body.k!);
      if (!r) return json({ error: 'not_found' }, 404);
      if (closed(r)) return json({ error: 'closed', status: r.status }, 410);
      const after = { ...body.session, by: 'page' as const };
      try { checkPageEdit(r.doc, after); } catch (e) { return json({ error: 'not_allowed', message: (e as Error).message }, 422); }
      const { data, error } = await db.from('sessions').update({ doc: after }).eq('log_key', body.k).eq('version', body.version).select('version').maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return json({ error: 'conflict' }, 409);
      return json({ version: data.version });
    }
    return json({ error: 'method_not_allowed' }, 405);
  } catch (e) {
    console.error('log failed', e);
    return json({ error: 'server_error' }, 500);
  }
}));
