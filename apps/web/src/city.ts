// Asks people who installed BossingYourBot before the download page did which city they live in, once, for the pins on
// BossBotix's outreach map (bossbotix.org/outreach).
import { SETTINGS_KEY } from './settings';

const KEY = 'bossingyourbot.city';

/**
 * Only an older install has display settings but no answer. A new install has neither: that person was already asked on the
 * download page. Call it before the settings are first saved.
 */
export function shouldAskCity(store: Pick<Storage, 'getItem' | 'setItem'>): boolean {
  if (store.getItem(KEY)) return false;
  if (store.getItem(SETTINGS_KEY)) return true;
  store.setItem(KEY, 'download page');
  return false;
}

export const cityAnswered = (store: Pick<Storage, 'setItem'>) => store.setItem(KEY, 'sent');

export async function sendCity(city: string): Promise<void> {
  const res = await fetch('https://bossbotix.org/api/city', {
    method: 'POST',
    body: JSON.stringify({ city, from: 'app' }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}
