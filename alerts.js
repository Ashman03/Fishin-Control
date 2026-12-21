/**
 * alerts.js — "a day just became a go day" (GO_SCORE or more) detection, shared by the page and the
 * service worker.
 *
 * There is no server, so alerts rely on Periodic Background Sync: an
 * installed web app on Android Chrome may wake its service worker
 * periodically (the browser decides when; typically every several hours).
 * The worker re-runs the forecast with the user's limits and notifies for
 * any day that is newly a go day. The page does the same check on every open,
 * so nothing is missed on browsers without background sync.
 *
 * Shared state lives in Cache Storage (readable by both page and worker,
 * unlike localStorage), in a cache whose name never changes between versions.
 */
import { mainWindow } from './model.js';
import { hhmm, LINES } from './util.js';

export const GO_SCORE = LINES.ocean[0]; // alert on the same days the app calls Go (75 or more)
export const SYNC_TAG = 'fc-go-check';
export const SYNC_INTERVAL_MS = 6 * 36e5;
export const STATE_CACHE = 'fishin-state';

/**
 * Days scoring GO_SCORE or more, with what an alert needs to say about them.
 * The model never scores a day without a launch window that high; the window
 * check here makes sure an alert can never go out without times, or for a
 * window that has already closed.
 */
export function goDays(days, now = new Date()) {
  return days
    .filter(d => !d.past && d.overall >= GO_SCORE && d.zones[0].win.some(w => w.b > now))
    .map(d => {
      const z = d.zones[0];
      const w = mainWindow(z, now);
      return {
        ds: d.ds,
        score: d.overall,
        ramp: z.z.name,
        from: hhmm(w.a),
        to: hhmm(w.b),
        until: +w.b // the banner drops the day once its window closes
      };
    });
}

/**
 * Whether a forecast may raise a go-day alert: never from the phone's saved
 * copy, and never from one that came back with fields missing, where a
 * missing gust or storm figure reads as calm.
 */
export const canAlert = raw => !!raw && !raw.cached && !(raw.gaps && raw.gaps.length);

/** Go days in `now` that were not go days in `seen`. A first run (no history) alerts nothing. */
export function newlyGo(seen, now) {
  if (!Array.isArray(seen)) return [];
  const before = new Set(seen.map(x => x.ds));
  return now.filter(x => !before.has(x.ds));
}

export function alertText(d) {
  const when = new Date(d.ds + 'T12:00').toLocaleDateString('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'short'
  });
  return {
    title: 'Go for launch — ' + when,
    body: d.ramp + ' scores ' + d.score + (d.from ? ', window ' + d.from + '–' + d.to : '') + '. Tap to plan.'
  };
}

/* ── shared state in Cache Storage ──────────────────────────────────────── */

const keyUrl = key => new URL('./__fc/' + key, self.location.href).href;

export async function readShared(key) {
  try {
    const c = await caches.open(STATE_CACHE);
    const r = await c.match(keyUrl(key));
    return r ? await r.json() : null;
  } catch (e) {
    return null;
  }
}

export async function writeShared(key, value) {
  try {
    const c = await caches.open(STATE_CACHE);
    await c.put(
      keyUrl(key),
      new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })
    );
  } catch (e) {
    /* storage unavailable: alerts simply do not persist */
  }
}
