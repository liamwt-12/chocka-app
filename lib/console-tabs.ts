/**
 * How the Tarkett console loads its figures and changes tab, kept apart from
 * the page (app/console/console-client.tsx) so that every rule can be tested:
 *
 *   - changing tab uses the figures already here, unless they are over five minutes old
 *   - every tab opened is logged and access checked, whether or not figures are loaded
 *   - somebody whose access has ended goes to sign-in, and the figures go at once
 *   - figures that could not be refreshed are never left on screen: a message takes their place
 *   - back and forward change tab; opening a tab in a new window still works as a link
 */
export type View = 'console' | 'league' | 'summary';
export const PATHS: Record<View, string> = { console: '/console', summary: '/console/summary', league: '/console/league' };
const TITLES: Record<View, string> = { console: 'Stellar Local console', summary: 'Stellar Local: this month across the network', league: 'Stellar Local league' };
const viewAt = (path: string): View => (Object.keys(PATHS) as View[]).find((v) => PATHS[v] === path.replace(/\/$/, '')) ?? 'console';

/** Moving between tabs uses the figures already here, unless they are older than this. */
export const FRESH_MS = 5 * 60_000;
export const LOAD_PROBLEM = 'We could not load the latest figures. Please try again in a moment.';

export interface ConsolePage {
  view(v: View): void;
  data(d: any): void;
  /** A message to show in place of the figures; '' when a new try starts. */
  problem(message: string): void;
  signedOut(): void;
}
interface Click { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; preventDefault(): void }

export function consoleTabs(first: View, page: ConsolePage) {
  let current = first;
  let loadedAt = 0;
  let latest = 0;

  const load = async (v: View = current) => {
    const mine = ++latest;
    page.problem('');
    const res = await fetch(`/api/console/data?view=${v}`).catch(() => null);
    if (res?.status === 401) { page.signedOut(); return; }
    const d = res?.ok ? await res.json().catch(() => null) : null;
    if (mine !== latest) return; // a later load decides what is shown
    if (!d) { loadedAt = 0; page.problem(LOAD_PROBLEM); return; }
    loadedAt = Date.now(); page.data(d);
  };

  const show = async (v: View) => {
    current = v; page.view(v); document.title = TITLES[v]; window.scrollTo(0, 0);
    if (Date.now() - loadedAt > FRESH_MS) { await load(v); return; }
    const res = await fetch('/api/console/view', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ view: v }) }).catch(() => null);
    if (res?.status === 401) { page.signedOut(); return; }
    // Not recorded, or the console has been switched off: load again, which logs the view and checks access itself.
    if (!res?.ok) await load(v);
  };

  const goTo = async (v: View) => {
    if (v === current) { window.scrollTo(0, 0); return; }
    window.history.pushState(null, '', PATHS[v]);
    await show(v);
  };

  return {
    load,
    /** A plain click changes tab here. Opening in a new tab or window still works as a link. */
    click(v: View, e: Click) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      return goTo(v);
    },
    /** First load, and the back and forward buttons. Returns how to stop. */
    start() {
      load(first);
      const back = () => show(viewAt(window.location.pathname));
      window.addEventListener('popstate', back);
      return () => window.removeEventListener('popstate', back);
    },
  };
}
