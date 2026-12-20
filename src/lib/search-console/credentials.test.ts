import { afterEach, describe, expect, test, vi } from 'vitest';
import { isSearchConsoleConfigured, parseCredentials } from './credentials';

const key = {
  type: 'service_account',
  client_email: 'reader@example-project.iam.gserviceaccount.com',
  private_key: '-----BEGIN PRIVATE KEY-----\nFAKE\n-----END PRIVATE KEY-----\n',
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isSearchConsoleConfigured', () => {
  test('is false when the variable is unset or blank', () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', undefined);
    expect(isSearchConsoleConfigured()).toBe(false);

    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', '   ');
    expect(isSearchConsoleConfigured()).toBe(false);
  });

  test('is true when the variable is set', () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', JSON.stringify(key));
    expect(isSearchConsoleConfigured()).toBe(true);
  });
});

describe('parseCredentials', () => {
  test('reads a raw JSON key file', () => {
    expect(parseCredentials(JSON.stringify(key))).toEqual({
      clientEmail: key.client_email,
      privateKey: key.private_key,
    });
  });

  test('reads a base64 key file', () => {
    expect(parseCredentials(Buffer.from(JSON.stringify(key)).toString('base64'))).toEqual({
      clientEmail: key.client_email,
      privateKey: key.private_key,
    });
  });

  test('restores escaped line breaks in the key', () => {
    const escaped = JSON.stringify({ ...key, private_key: key.private_key.replace(/\n/g, '\\n') });

    expect(parseCredentials(escaped)?.privateKey).toBe(key.private_key);
  });

  test.each([
    ['empty', ''],
    ['not JSON', '{not json'],
    ['not base64 JSON', 'bm90IGpzb24='],
    ['missing key', JSON.stringify({ client_email: key.client_email })],
    ['missing email', JSON.stringify({ private_key: key.private_key })],
    ['blank email', JSON.stringify({ ...key, client_email: ' ' })],
    ['wrong types', JSON.stringify({ client_email: 1, private_key: true })],
    ['an array', '[]'],
  ])('returns null for %s', (_name, value) => {
    expect(parseCredentials(value)).toBeNull();
  });
});
