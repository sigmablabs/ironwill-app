/// <reference types="vite/client" />

/** RepDB free-tier library (scripts/import-repdb.mjs); empty until the import has run. */
declare module 'virtual:repdb' {
  const data: { source: string; homepage: string; items: { id: string; n?: string; p?: string; e?: string; t: string; s2: string[]; d: string; st: string[]; fc: string[]; i: number }[] };
  export default data;
}

/** The Claude artifact runtime. Absent when the page runs outside an artifact viewer. */
interface ClaudeRuntime {
  use(name: string): Promise<unknown>;
}

interface Window {
  claude?: ClaudeRuntime;
  webkitAudioContext?: typeof AudioContext;
}
