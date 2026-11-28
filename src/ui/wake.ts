/* Keeps the screen on during a workout where the browser allows it. */

let lock: WakeLockSentinel | null = null;
let want = false;

export async function wake(on: boolean) {
  want = on;
  try {
    if (on && !lock && navigator.wakeLock && !document.hidden) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    }
    if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}

document.addEventListener('visibilitychange', () => { if (!document.hidden && want) void wake(true); });
