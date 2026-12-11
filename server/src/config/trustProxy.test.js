const { parseTrustProxy } = require('./trustProxy');

describe('TRUST_PROXY setting', () => {
  test('unset or blank trusts only this machine', () => {
    expect(parseTrustProxy(undefined)).toBe('loopback');
    expect(parseTrustProxy('  ')).toBe('loopback');
  });

  test('true, false and hop counts become real values', () => {
    expect(parseTrustProxy('true')).toBe(true);
    expect(parseTrustProxy('false')).toBe(false);
    expect(parseTrustProxy('2')).toBe(2);
  });

  test('names and address ranges pass through', () => {
    expect(parseTrustProxy('loopback, 10.0.0.0/8')).toBe('loopback, 10.0.0.0/8');
  });
});
