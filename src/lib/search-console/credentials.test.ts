import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  getAllowedWebsiteIds,
  isSearchConsoleConfigured,
  isSearchConsoleEnabled,
  isWebsiteAllowed,
  parseCredentials,
} from './credentials';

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

describe('website allow-list', () => {
  const id = 'abcdef12-1111-4111-8111-1111111111ab';
  const other = '22222222-2222-4222-8222-222222222222';

  test('reads comma-separated UUIDs and ignores junk', () => {
    vi.stubEnv(
      'GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS',
      ` ${id.toUpperCase()} ,,${other},abc,${id}x,../${other}`,
    );

    expect([...getAllowedWebsiteIds()]).toEqual([id, other]);
    expect(isWebsiteAllowed(id)).toBe(true);
    expect(isWebsiteAllowed('33333333-3333-4333-8333-333333333333')).toBe(false);
  });

  test('allows nothing when unset', () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS', undefined);

    expect(getAllowedWebsiteIds().size).toBe(0);
    expect(isWebsiteAllowed(id)).toBe(false);
  });

  test('turns the page on only with credentials and a listed website', () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', JSON.stringify(key));
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS', 'junk');
    expect(isSearchConsoleEnabled()).toBe(false);

    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS', id);
    expect(isSearchConsoleEnabled()).toBe(true);

    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', '');
    expect(isSearchConsoleEnabled()).toBe(false);
  });
});
