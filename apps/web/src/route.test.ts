import { expect, test } from 'vitest';
import { parseRoute, robotLink, ROBOTS_LINK } from './route';

test('addresses open the right page', () => {
  expect(parseRoute('')).toEqual({ page: 'sim' });
  expect(parseRoute('#/robotsaurus')).toEqual({ page: 'sim' });
  expect(parseRoute(ROBOTS_LINK)).toEqual({ page: 'robots', id: undefined });
  expect(parseRoute(`${ROBOTS_LINK}/`)).toEqual({ page: 'robots', id: undefined });
  expect(parseRoute(robotLink('concept-bot-2'))).toEqual({ page: 'robots', id: 'concept-bot-2' });
});
