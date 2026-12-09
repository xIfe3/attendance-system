import { hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('verifies a password against its salted hash', () => {
    const stored = hashPassword('campus-demo-password');

    expect(stored).not.toContain('campus-demo-password');
    expect(verifyPassword('campus-demo-password', stored)).toBe(true);
    expect(verifyPassword('incorrect-password', stored)).toBe(false);
  });

  it('rejects hashes with an unsupported format', () => {
    expect(verifyPassword('password', 'plain:password')).toBe(false);
    expect(verifyPassword('password', 'scrypt:salt:')).toBe(false);
    expect(
      verifyPassword('password', `scrypt:${'a'.repeat(32)}:${'z'.repeat(128)}`),
    ).toBe(false);
  });
});
