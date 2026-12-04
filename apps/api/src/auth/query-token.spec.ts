import { resolveAccessToken } from './query-token';

describe('resolveAccessToken', () => {
  it('uses a query token only when the endpoint explicitly allows it', () => {
    expect(resolveAccessToken(undefined, 'event-stream-token', true)).toBe(
      'event-stream-token',
    );
    expect(
      resolveAccessToken(undefined, 'event-stream-token', false),
    ).toBeNull();
  });

  it('prefers an authorization header when one is present', () => {
    expect(resolveAccessToken('Bearer header-token', 'query-token', true)).toBe(
      'header-token',
    );
  });

  it('rejects non-string query values', () => {
    expect(
      resolveAccessToken(undefined, ['token-one', 'token-two'], true),
    ).toBeNull();
  });
});
