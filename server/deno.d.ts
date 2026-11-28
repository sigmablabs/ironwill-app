// The one Deno API the server uses (Supabase Edge Functions run on Deno).
declare const Deno: { serve(handler: (req: Request) => Response | Promise<Response>): unknown };

/** Text imports (bundled by scripts/build-mcp.mjs). */
declare module '*.html' { const text: string; export default text; }

/** Content hash of the in-chat UI (set by scripts/build-mcp.mjs). */
declare const __WIDGET_HASH__: string;
