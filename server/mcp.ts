/* The Iron Will MCP server, run as a Supabase Edge Function (built by scripts/build-mcp.mjs into
   supabase/functions/mcp/). Every request carries a signed-in user's OAuth token; `supabase` below
   queries as that user, so row-level security keeps each person to their own program and sessions.
   Any Claude that connects (Claude Code, the Claude apps, the log page's `mcp` capability) gets the
   same tools and the same coaching rules. */
import { pipeline } from '@supabase/middleware';
import { withOAuthProtectedResource, withSupabase } from '@supabase/server';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { EXINFO, LIB, MUSCLES } from '../src/data/exercises';
import { GROUPS } from '../src/data/muscles';
import type { Session } from '../src/log/model';
import { buildSession, checkCoachEdit, checkPageEdit, reportText, SET_SPEC, type Draft } from '../src/log/plan';
import { APP_TEMPLATE, APP_TOOLS, APP_VERSION, COACH_PROMPT, GUIDE, INSTRUCTIONS } from './coaching';
import SHELL from './app-shell.html';
import WIDGET from '../dist-widget/widget.html';

type Db = ReturnType<typeof dbOf>;
const dbOf = (supabase: any) => supabase as { from(t: string): any };

const byId = new Map(LIB.map(e => [e.id, e]));
const lib = { exercise: (id: string) => byId.get(id), muscles: (id: string) => MUSCLES.get(id) };
const label = (id: string) => {
  const m = MUSCLES.get(id);
  return m ? [...m.p.map(g => GROUPS[g].label), ...m.s.map(g => GROUPS[g].label.toLowerCase())].join(', ') : '';
};

const text = (t: string, structured?: Record<string, unknown>) => ({
  content: [{ type: 'text' as const, text: t }],
  ...(structured ? { structuredContent: structured } : {}),
});
const fail = (e: unknown) => ({ content: [{ type: 'text' as const, text: String((e as Error)?.message ?? e) }], isError: true });
const tool = <A,>(fn: (a: A) => Promise<ReturnType<typeof text>>) => async (a: A) => { try { return await fn(a); } catch (e) { return fail(e); } };
const must = <T,>({ data, error }: { data: T; error: { message: string } | null }) => { if (error) throw new Error(error.message); return data; };

interface Row { id: string; doc: Session; version: number }
const OPEN = ['planned', 'active'];

async function openSession(db: Db): Promise<Row | null> {
  return must(await db.from('sessions').select('id, doc, version').in('status', OPEN).maybeSingle());
}
async function sessionById(db: Db, id: string): Promise<Row> {
  const r = must(await db.from('sessions').select('id, doc, version').eq('id', id).maybeSingle()) as Row | null;
  if (!r) throw new Error(`No session "${id}"`);
  return r;
}
/** Write a whole session if nobody changed it since `version` was read. */
async function save(db: Db, id: string, version: number, doc: Session): Promise<number> {
  const r = must(await db.from('sessions').update({ doc }).eq('id', id).eq('version', version).select('version').maybeSingle()) as { version: number } | null;
  if (!r) throw new Error(`Session "${id}" changed since version ${version} (or doesn't exist): read it again and reapply the change`);
  return r.version;
}

/** One line on the lifter's Iron Will app, for the coach to act on: install, update, or where it is. */
async function appLine(db: Db): Promise<string> {
  const p = must(await db.from('profiles').select('app_url, app_version').maybeSingle()) as { app_url: string | null; app_version: string | null } | null;
  if (!p?.app_url) return '';
  if (p.app_version !== APP_VERSION) return `\nPinned Iron Will app (Claude): ${p.app_url} (version ${p.app_version ?? 'unknown'}; ${APP_VERSION} is out). If you can publish artifacts, update it: get_app, publish to that url, register_app.`;
  return `\nPinned Iron Will app (Claude): ${p.app_url}.`;
}

/* The in-chat UI (MCP Apps, shown by ChatGPT and Claude): the Iron Will app as one HTML document,
   served as a ui:// resource. Tools that show it point at it in _meta; the UI then calls the Iron Will
   tools through the host as the signed-in lifter. */
const UI_URI = `ui://iron-will/app-${__WIDGET_HASH__}.html`;
const UI_MIME = 'text/html;profile=mcp-app';
const uiMeta = (invoking: string, invoked: string) => ({
  ui: { resourceUri: UI_URI }, 'ui/resourceUri': UI_URI,
  'openai/outputTemplate': UI_URI, 'openai/toolInvocation/invoking': invoking, 'openai/toolInvocation/invoked': invoked,
  'openai/widgetAccessible': true,
});

function server(supabase: unknown) {
  const db = dbOf(supabase);
  const s = new McpServer({ name: 'iron-will', version: '0.1.0' }, { instructions: INSTRUCTIONS });
  const ro = { readOnlyHint: true, openWorldHint: false };

  s.registerPrompt('coach', { description: 'Start a coaching conversation: load the program and recent sessions, then greet with what matters.' },
    async () => ({ messages: [{ role: 'user', content: { type: 'text', text: COACH_PROMPT } }] }));

  s.registerResource('Iron Will app', UI_URI, {
    mimeType: UI_MIME, description: 'The Iron Will app (Today, History, Summary) shown inside the conversation.',
  }, async () => ({ contents: [{ uri: UI_URI, mimeType: UI_MIME, text: WIDGET, _meta: {
    ui: { csp: { resourceDomains: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'] }, prefersBorder: true },
    'openai/widgetDescription': 'The lifter\'s Iron Will app: today\'s workout to log set by set, their history and weekly summary.',
    'openai/widgetPrefersBorder': true,
    'openai/widgetCSP': { connect_domains: [], resource_domains: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'] },
  } }] }));

  s.registerTool('show_workout', {
    description: 'Show the Iron Will app in this conversation, open on Today: the planned workout, logged set by set by the lifter (sets save to their account as they tick them). Use it when they start training or ask for their workout. Hosts without in-chat apps get a text summary instead.',
    annotations: ro, _meta: uiMeta('Opening your workout…', 'Workout ready'),
  }, tool(async () => {
    const r = await openSession(db);
    return text(r ? `${reportText([r.doc])}\n\nShown in the Iron Will app above (Today tab). The lifter logs there; don't repeat the plan unless asked.` : 'Nothing planned yet: plan_session first. The Iron Will app above shows an empty Today tab.', { view: 'today' });
  }));

  s.registerTool('show_progress', {
    description: 'Show the Iron Will app in this conversation, open on Summary (last 7 days: sets per muscle on a body heat map, e1RM per lift, the program) or History (every finished workout). Use it with your review, or when they ask how they\'re doing.',
    inputSchema: z.object({ view: z.enum(['summary', 'history']).default('summary') }), annotations: ro, _meta: uiMeta('Opening your progress…', 'Progress ready'),
  }, tool(async ({ view }: { view: 'summary' | 'history' }) =>
    text(`Shown in the Iron Will app above (${view === 'summary' ? 'Summary' : 'History'} tab). Use list_sessions for the numbers you discuss.`, { view })));

  s.registerTool('get_coaching_guide', {
    description: 'How to coach with Iron Will: your role, the log page link, planning and progression rules, reviews and style. Call it once at the start of a conversation unless the Iron Will instructions are already in your context.',
    annotations: ro,
  }, tool(async () => text(GUIDE)));

  s.registerTool('get_app', {
    description: 'Install or update the lifter\'s Iron Will app: their own artifact in Claude (Today, History, Summary) that logs through their Iron Will connector. Returns the steps, the few-line page, and what to publish. Needs a Claude client that can publish artifacts (Claude Code or the Claude desktop app).',
    annotations: ro,
  }, tool(async () => {
    const files = { 'app.js': { artifact: APP_TEMPLATE, path: 'app.js' }, 'app.css': { artifact: APP_TEMPLATE, path: 'app.css' } };
    const capabilities = { mcp: { servers: [{ server: 'Iron Will', tools: APP_TOOLS }] } };
    return text(`Iron Will app, version ${APP_VERSION}.

To install (or update) it in the lifter's account:
1. Write this page to a local file named iron-will.html, exactly:
${SHELL}
2. Publish it as an artifact:
   - files: ${JSON.stringify(files)} (copied server side from the public Iron Will template, ${APP_TEMPLATE}; don't retype them). If that copy is refused, read each file from the template instead (the Artifact tool's read action with url ${APP_TEMPLATE} and path app.js, then app.css; they save locally) and publish those saved files under the same names.
   - capabilities: ${JSON.stringify(capabilities)}. The app calls the connector by its display name, so it must be named exactly "Iron Will" on claude.ai (Settings → Connectors); if theirs has another name, ask them to rename or re-add it first.
   - title "Iron Will", icon "dumbbell", description "Today's workout from my coach, my history and weekly summary."
   - Updating: publish to their existing Iron Will app's url instead (find it among their artifacts, titled "Iron Will"), with the same files and capabilities.
3. Call register_app with the published url and version "${APP_VERSION}".
4. Tell them: open the link, allow Iron Will when Claude asks, and pin it in the Claude sidebar; at the gym, open it from Claude on their phone. Workouts you plan appear on its Today tab.

If you can't publish artifacts here, say the app is installed once from Claude Code or the Claude desktop app; after that it works from any Claude, phone included.`, { version: APP_VERSION, template: APP_TEMPLATE, shell: SHELL, files, capabilities, title: 'Iron Will' });
  }));

  s.registerTool('register_app', {
    description: 'Record the lifter\'s Iron Will app after you installed or updated it with get_app: its artifact url and the version you installed. Every later conversation then knows where it is.',
    inputSchema: z.object({ url: z.string().regex(/^https:\/\/claude\.ai\/(code\/)?artifact\/[A-Za-z0-9-]+$/, 'the app artifact\'s claude.ai link'), version: z.string() }),
  }, tool(async ({ url, version }: { url: string; version: string }) => {
    must(await db.from('profiles').upsert({ app_url: url, app_version: version }, { onConflict: 'user_id' }).select('user_id'));
    return text(`Recorded: ${url} (version ${version}). Give the lifter the link and tell them to pin it.`);
  }));

  s.registerTool('get_program', { description: 'The lifter\'s training program (Markdown). Empty if none yet. Read get_coaching_guide first if you haven\'t seen the Iron Will instructions.', annotations: ro },
    tool(async () => {
      const r = must(await db.from('programs').select('text, updated_at').maybeSingle()) as { text: string; updated_at: string } | null;
      const app = await appLine(db);
      return text(`${r ? `${r.text}\n\n(updated ${r.updated_at})` : 'No program yet. Ask about goals, days per week and equipment, then propose one.'}${app}`, r ?? {});
    }));

  s.registerTool('set_program', {
    description: 'Replace the training program (Markdown: days, exercises with sets × rep ranges, progression rules, unit). Only after the lifter agreed to the change.',
    inputSchema: z.object({ text: z.string().min(20).max(20000) }),
  }, tool(async ({ text: t }: { text: string }) => {
    must(await db.from('programs').upsert({ text: t }, { onConflict: 'user_id' }).select('user_id'));
    return text('Program saved.');
  }));

  s.registerTool('find_exercises', {
    description: 'Search the exercise library (about 1,100). Every word must match the id, name or equipment. Returns ids to use in plan_session, with body part, equipment and muscles.',
    inputSchema: z.object({ query: z.string().min(1) }), annotations: ro,
  }, tool(async ({ query }: { query: string }) => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = LIB.filter(e => words.every(w => `${e.id} ${e.name} ${e.equip}`.toLowerCase().includes(w)));
    const lines = hits.slice(0, 30).map(e => `${e.id} · ${e.name} · ${e.part} · ${e.equip} · ${label(e.id)}`);
    return text(`${lines.join('\n')}\n${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length > 30 ? ' (first 30 shown; narrow the words)' : ''}`);
  }));

  s.registerTool('exercise_guide', {
    description: 'How to perform an exercise: steps, cues, common mistakes and breathing, by library id.',
    inputSchema: z.object({ id: z.string() }), annotations: ro,
  }, tool(async ({ id }: { id: string }) => {
    const e = byId.get(id), g = EXINFO.get(id);
    if (!e) throw new Error(`Unknown exercise id "${id}"`);
    if (!g) return text(`${e.name}: no written guide in the library. Muscles: ${label(id)}`);
    const list = (h: string, xs: string[]) => (xs.length ? `\n${h}:\n${xs.map(x => `- ${x}`).join('\n')}` : '');
    return text(`${e.name} (${e.equip}). Muscles: ${label(id)}${list('Steps', g.steps)}${list('Cues', g.cues)}${list('Mistakes', g.mistakes)}${g.breathing ? `\nBreathing: ${g.breathing}` : ''}\nSource: ${g.source}`);
  }));

  s.registerTool('plan_session', {
    _meta: uiMeta('Planning your workout…', 'Workout planned'),
    description: `Put a planned workout on the lifter's log page. Items list exercises by library id (find_exercises) with set specs: ${SET_SPEC}. Optional per item: note (one cue), last (last time's sets, e.g. "80×8, 80×8, 80×7"), rest (seconds). An older unstarted plan is marked skipped; fails if a workout is in progress.`,
    inputSchema: z.object({
      id: z.string().describe('"<date>-<slug>", e.g. "2026-11-28-legs"'), title: z.string(), date: z.string().describe('YYYY-MM-DD'),
      unit: z.enum(['kg', 'lb']).optional(), rest: z.number().int().min(15).max(900).optional(), note: z.string().optional(),
      items: z.array(z.object({
        ex: z.string(), name: z.string().optional(), sets: z.array(z.string()).min(1),
        note: z.string().optional(), last: z.string().optional(), rest: z.number().int().optional(), bw: z.boolean().optional(),
      })).min(1),
    }),
  }, tool(async (draft: Draft) => {
    const doc = buildSession(draft, lib);
    const open = await openSession(db);
    if (open?.doc.status === 'active') throw new Error(`"${open.doc.title}" (${open.id}) is in progress: finish it on the page, or edit it, before planning another`);
    if (open && open.id !== doc.id) await save(db, open.id, open.version, { ...open.doc, status: 'skipped', updatedAt: Date.now(), by: 'coach' });
    if (open?.id === doc.id) await save(db, open.id, open.version, doc);
    else must(await db.from('sessions').insert({ id: doc.id, doc }).select('id'));
    const sets = doc.items.reduce((a, i) => a + i.sets.length, 0);
    return text(`Planned: ${doc.title}, ${doc.date}, ${doc.items.length} exercises, ${sets} sets.${open && open.id !== doc.id ? ` (Older plan "${open.doc.title}" marked skipped.)` : ''}\nIt's on the Today tab of the Iron Will app (shown above where this chat supports in-chat apps).${await appLine(db)}`, { id: doc.id, view: 'today' });
  }));

  s.registerTool('get_session', {
    description: 'One session as stored, with its version (needed to edit it). Without an id: the one on the log page now (planned or in progress), if any.',
    inputSchema: z.object({ id: z.string().optional() }), annotations: ro,
  }, tool(async ({ id }: { id?: string }) => {
    const r = id ? await sessionById(db, id) : await openSession(db);
    if (!r) return text('Nothing on the log page.', { session: null });
    return text(`${reportText([r.doc])}\n\nversion ${r.version}\n${JSON.stringify(r.doc)}`, { session: r.doc, version: r.version });
  }));

  s.registerTool('list_sessions', {
    description: 'Recent sessions, newest first, as a compact report of every set against the plan, with e1RM per lift, remarks and feedback. Test sessions are left out unless asked.',
    inputSchema: z.object({ limit: z.number().int().min(1).max(60).default(10), include_tests: z.boolean().default(false), since: z.string().optional().describe('YYYY-MM-DD') }),
    annotations: ro,
  }, tool(async ({ limit, include_tests, since }: { limit: number; include_tests: boolean; since?: string }) => {
    let q = db.from('sessions').select('doc').order('date', { ascending: false }).limit(limit);
    if (!include_tests) q = q.eq('test', false);
    if (since) q = q.gte('date', since);
    const rows = must(await q) as { doc: Session }[];
    return text(rows.length ? reportText(rows.map(r => r.doc).reverse()) : 'No sessions yet.', { sessions: rows.map(r => r.doc) });
  }));

  s.registerTool('edit_session', {
    description: 'Change a session (swap/add/drop an exercise or set, change targets, mark skipped or test). Send the whole session from get_session with your change and its version. Every set already logged must be kept as it is.',
    inputSchema: z.object({ id: z.string(), version: z.number().int(), session: z.record(z.string(), z.unknown()) }),
  }, tool(async ({ id, version, session }: { id: string; version: number; session: Record<string, unknown> }) => {
    const before = await sessionById(db, id);
    const after = { ...(session as unknown as Session), updatedAt: Date.now(), by: 'coach' as const };
    checkCoachEdit(before.doc, after);
    const v = await save(db, id, version, after);
    return text(`Saved (version ${v}). If it's on their phone, tell them to pull down on the log page to refresh.`, { version: v });
  }));

  s.registerTool('log_session', {
    description: 'For the old artifact log page only: save sets, notes and status as the lifter logs. Never call it yourself.',
    inputSchema: z.object({ id: z.string(), version: z.number().int(), session: z.record(z.string(), z.unknown()) }),
  }, tool(async ({ id, version, session }: { id: string; version: number; session: Record<string, unknown> }) => {
    const before = await sessionById(db, id);
    const after = { ...(session as unknown as Session), by: 'page' as const };
    checkPageEdit(before.doc, after);
    const v = await save(db, id, version, after);
    return text(`Saved (version ${v}).`, { version: v });
  }));

  return s;
}

Deno.serve(pipeline([withOAuthProtectedResource(), withSupabase({ auth: 'user' })], async (req, ctx) => {
  const handler = createMcpHandler(() => server(ctx.supabase), { onerror: e => console.error('MCP request failed', e) });
  return handler.fetch(req);
}));
