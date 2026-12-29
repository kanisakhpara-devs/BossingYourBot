// Asks everyone who uses BossingYourBot which city they live in, once, for the pins on BossBotix's outreach map
// (bossbotix.org/outreach).
const KEY = 'bossingyourbot.city';

/** 0.3.0 and older stored 'download page' here without asking, so only 'sent' counts as an answer. */
export const shouldAskCity = (store: Pick<Storage, 'getItem'>) => store.getItem(KEY) !== 'sent';

export const cityAnswered = (store: Pick<Storage, 'setItem'>) => store.setItem(KEY, 'sent');

export async function sendCity(city: string): Promise<void> {
  const res = await fetch('https://bossbotix.org/api/city', {
    method: 'POST',
    body: JSON.stringify({ city, from: 'app' }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}
