import { useSyncExternalStore } from 'react';

const PAGES = '#/robots';

/** '#/robots' lists the concept bots and '#/robots/<id>' is one of them; anything else is the simulator. */
export function parseRoute(hash: string): { page: 'sim' } | { page: 'robots'; id?: string } {
  if (hash !== PAGES && !hash.startsWith(`${PAGES}/`)) return { page: 'sim' };
  return { page: 'robots', id: hash.slice(PAGES.length + 1) || undefined };
}

export const robotLink = (id: string) => `${PAGES}/${id}`;
export const ROBOTS_LINK = PAGES;

const subscribe = (changed: () => void) => {
  addEventListener('hashchange', changed);
  return () => removeEventListener('hashchange', changed);
};

export const useRoute = () => parseRoute(useSyncExternalStore(subscribe, () => location.hash));
