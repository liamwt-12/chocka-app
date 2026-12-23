/** Light or dark on the console. Light unless this person chose dark here before: the device's own setting is not followed. */
export type Colours = 'light' | 'dark';
type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };
const KEY = 'stellar-console-colours';

export function savedColours(store: () => Store): Colours {
  try { return store().getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}
/** With no storage the choice lasts until the page is closed. */
export function saveColours(store: () => Store, c: Colours): void {
  try { store().setItem(KEY, c); } catch { /* as above */ }
}
