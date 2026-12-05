import { describe, expect, it } from 'vitest';
import { parseClientMessage } from './index.js';

describe('parseClientMessage', () => {
  it('accepts a valid ping', () => {
    expect(parseClientMessage('{"type":"ping","t":12.5}')).toEqual({ type: 'ping', t: 12.5 });
  });
  it.each(['not json', '{"type":"ping"}', '{"type":"ping","t":"x"}', '{"type":"other","t":1}', 'null'])(
    'rejects %s',
    (raw) => {
      expect(parseClientMessage(raw)).toBeNull();
    },
  );
});
