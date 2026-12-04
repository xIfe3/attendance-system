export function resolveAccessToken(
  authorization: string | undefined,
  queryToken: unknown,
  allowQueryToken: boolean,
): string | null {
  if (authorization?.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length);
  }
  return allowQueryToken && typeof queryToken === 'string' ? queryToken : null;
}
