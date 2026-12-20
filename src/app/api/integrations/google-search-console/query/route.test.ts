import { inspect } from 'node:util';
import { JWT } from 'google-auth-library';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { checkAuth } from '@/lib/auth';
import { getEntity } from '@/lib/entity';
import { fetchWebsite, getBillingAccess, getWebsiteBillingScope } from '@/lib/load';
import { resetClient } from '@/lib/search-console/google';
import { clearSearchConsoleCache } from '@/lib/search-console/query';
import { GET } from './route';

const { getAccessTokenMock } = vi.hoisted(() => ({ getAccessTokenMock: vi.fn() }));

vi.mock('google-auth-library', () => ({
  JWT: vi.fn(function JWT() {
    return { getAccessToken: getAccessTokenMock };
  }),
}));

vi.mock('@/lib/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  checkAuth: vi.fn(),
}));

vi.mock('@/lib/entity', () => ({
  getEntity: vi.fn(),
}));

vi.mock('@/lib/load', () => ({
  fetchWebsite: vi.fn(),
  fetchAccount: vi.fn(),
  getBillingAccess: vi.fn(),
  getTeamBillingScope: vi.fn(),
  getWebsiteBillingScope: vi.fn(),
}));

vi.mock('@/queries/prisma', () => ({
  getTeamUser: vi.fn(),
  getWebsite: vi.fn(),
  getWebsiteSegment: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  default: { client: {} },
}));

const WEBSITE_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_WEBSITE_ID = '22222222-2222-4222-8222-222222222222';
const STRANGER_WEBSITE_ID = '33333333-3333-4333-8333-333333333333';
const owner = { id: 'user-1', username: 'owner', role: 'user', isAdmin: false };
const stranger = { id: 'user-2', username: 'stranger', role: 'user', isAdmin: false };

const PRIVATE_KEY =
  '-----BEGIN PRIVATE KEY-----\nTOPSECRETKEYMATERIAL0123456789\n-----END PRIVATE KEY-----\n';
const CLIENT_EMAIL = 'reader@example-project.iam.gserviceaccount.com';
const CREDENTIALS = JSON.stringify({
  type: 'service_account',
  client_email: CLIENT_EMAIL,
  private_key: PRIVATE_KEY,
  private_key_id: 'KEYID0123456789',
});
const ACCESS_TOKEN = 'ya29.ACCESS-TOKEN-VALUE';

const googleRows = {
  query: [
    { keys: ['umami analytics'], clicks: 12, impressions: 340, ctr: 0.035, position: 4.2 },
    { keys: ['self hosted analytics'], clicks: 3, impressions: 90, ctr: 0.033, position: 8.1 },
  ],
  page: [{ keys: ['https://example.com/'], clicks: 10, impressions: 200, ctr: 0.05, position: 3 }],
  country: [{ keys: ['gbr'], clicks: 7, impressions: 150, ctr: 0.0467, position: 5.5 }],
  device: [{ keys: ['MOBILE'], clicks: 9, impressions: 300, ctr: 0.03, position: 6 }],
  date: [
    { keys: ['2026-11-02'], clicks: 2, impressions: 40, ctr: 0.05, position: 7 },
    { keys: ['2026-11-01'], clicks: 1, impressions: 30, ctr: 0.0333, position: 9 },
  ],
};

const fetchMock = vi.fn();
let output: string[];

function request(params: Record<string, string | number> = {}) {
  const query = new URLSearchParams(
    Object.entries({
      websiteId: WEBSITE_ID,
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      dimension: 'query',
      limit: 10,
      ...params,
    }).map(([key, value]) => [key, String(value)]),
  );

  return GET(
    new Request(`http://localhost/api/integrations/google-search-console/query?${query}`, {
      headers: { authorization: 'Bearer session' },
    }),
  );
}

function googleResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function googleError(status: number, reason?: string, googleStatus?: string) {
  return googleResponse(status, {
    error: {
      code: status,
      message: `Google says no to ${CLIENT_EMAIL} with ${ACCESS_TOKEN}`,
      status: googleStatus,
      errors: reason ? [{ reason }] : [],
    },
  });
}

function calledProperties() {
  return fetchMock.mock.calls.map(([url]) =>
    decodeURIComponent(String(url).split('/sites/')[1].split('/searchAnalytics')[0]),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  clearSearchConsoleCache();
  resetClient();

  vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', CREDENTIALS);
  vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS', `${WEBSITE_ID}, ${OTHER_WEBSITE_ID},not-a-uuid`);
  vi.stubGlobal('fetch', fetchMock);

  output = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      output.push(args.map(arg => (typeof arg === 'string' ? arg : inspect(arg))).join(' '));
    });
  }
  vi.spyOn(process.stdout, 'write').mockImplementation(chunk => {
    output.push(String(chunk));
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation(chunk => {
    output.push(String(chunk));
    return true;
  });

  vi.mocked(checkAuth).mockResolvedValue({ user: owner } as any);
  vi.mocked(getEntity).mockImplementation(async (id: string) =>
    id === WEBSITE_ID
      ? ({ id, userId: owner.id, teamId: null } as any)
      : id === OTHER_WEBSITE_ID
        ? ({ id, userId: 'someone-else', teamId: null } as any)
        : id === STRANGER_WEBSITE_ID
          ? ({ id, userId: stranger.id, teamId: null } as any)
          : null,
  );
  vi.mocked(getBillingAccess).mockResolvedValue({ isPastDue: false, isOwner: false } as any);
  vi.mocked(getWebsiteBillingScope).mockResolvedValue({ accountId: owner.id } as any);
  vi.mocked(fetchWebsite).mockImplementation(async (id: string) =>
    id === WEBSITE_ID
      ? ({ id, domain: 'example.com' } as any)
      : ({ id, domain: 'other-site.com' } as any),
  );

  getAccessTokenMock.mockResolvedValue({ token: ACCESS_TOKEN });
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
    const { dimensions } = JSON.parse(String(init.body));

    return googleResponse(200, { rows: googleRows[dimensions[0]] });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('input validation', () => {
  test.each([
    ['a missing website id', { websiteId: '' }],
    ['a website id that is not a uuid', { websiteId: 'abc' }],
    ['an impossible date', { startDate: '2026-02-30' }],
    ['a date in another format', { endDate: '30/11/2026' }],
    ['a start after the end', { startDate: '2026-12-01', endDate: '2026-11-30' }],
    ['more than 16 months', { startDate: '2025-07-01', endDate: '2026-11-30' }],
    ['a limit of 0', { limit: 0 }],
    ['a limit over 1000', { limit: 1001 }],
    ['an unknown dimension', { dimension: 'searchAppearance' }],
  ])('rejects %s with 400 and never calls Google', async (_name, params) => {
    const response = await request(params);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toMatchObject({ code: 'bad-request', status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('passes the validated values to Google', async () => {
    await request({
      startDate: '2025-07-30',
      endDate: '2026-11-30',
      dimension: 'page',
      limit: 1000,
    });

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      startDate: '2025-07-30',
      endDate: '2026-11-30',
      dimensions: ['page'],
      rowLimit: 1000,
    });
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${ACCESS_TOKEN}`);
  });
});

describe('permissions', () => {
  test('refuses a signed-out request', async () => {
    vi.mocked(checkAuth).mockResolvedValue(null);

    const response = await request();

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("refuses another user's website and never calls Google", async () => {
    const response = await request({ websiteId: OTHER_WEBSITE_ID });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { message: 'Unauthorized', code: 'unauthorized', status: 401 },
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getAccessTokenMock).not.toHaveBeenCalled();
  });

  test('never serves a cached answer to a user who cannot view the website', async () => {
    expect((await request()).status).toBe(200);

    vi.mocked(checkAuth).mockResolvedValue({ user: stranger } as any);
    const response = await request();

    expect(response.status).toBe(401);
    expect(JSON.stringify(await response.json())).not.toContain('umami analytics');
  });

  test('refuses a share link, even one for this website', async () => {
    vi.mocked(checkAuth).mockResolvedValue({ shareToken: { websiteId: WEBSITE_ID } } as any);

    const response = await request();

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("refuses a stranger's own website that claims our domain, before Google", async () => {
    await request();
    fetchMock.mockClear();
    vi.mocked(checkAuth).mockResolvedValue({ user: stranger } as any);

    const response = await request({ websiteId: STRANGER_WEBSITE_ID });

    expect(response.status).toBe(403);
    expect((await response.json()).error).toMatchObject({ code: 'no_access', status: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fetchWebsite).not.toHaveBeenCalledWith(STRANGER_WEBSITE_ID);
  });

  test.each([
    ['unset', undefined],
    ['empty', ''],
    ['only junk', 'not-a-uuid, 123'],
  ])('serves no website when the allow-list is %s', async (_name, value) => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS', value);
    vi.mocked(checkAuth).mockResolvedValue({ user: { ...owner, isAdmin: true } } as any);

    const response = await request();

    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe('no_access');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('reads a listed website, whatever the case of the listed id', async () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS', WEBSITE_ID.toUpperCase());

    expect((await request()).status).toBe(200);
  });

  test('checks the allow-list before reporting a missing configuration', async () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', '');
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_WEBSITE_IDS', OTHER_WEBSITE_ID);

    expect((await request()).status).toBe(403);
  });

  test('checks permission before reporting a missing configuration', async () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', '');

    expect((await request({ websiteId: OTHER_WEBSITE_ID })).status).toBe(401);
  });
});

describe('response shape', () => {
  test.each([
    [
      'query',
      [
        { key: 'umami analytics', clicks: 12, impressions: 340, ctr: 0.035, position: 4.2 },
        { key: 'self hosted analytics', clicks: 3, impressions: 90, ctr: 0.033, position: 8.1 },
      ],
    ],
    [
      'page',
      [{ key: 'https://example.com/', clicks: 10, impressions: 200, ctr: 0.05, position: 3 }],
    ],
    ['country', [{ key: 'gbr', clicks: 7, impressions: 150, ctr: 0.0467, position: 5.5 }]],
    ['device', [{ key: 'MOBILE', clicks: 9, impressions: 300, ctr: 0.03, position: 6 }]],
    [
      'date',
      [
        { key: '2026-11-01', clicks: 1, impressions: 30, ctr: 0.0333, position: 9 },
        { key: '2026-11-02', clicks: 2, impressions: 40, ctr: 0.05, position: 7 },
      ],
    ],
  ])('returns { dimension, rows } for %s', async (dimension, rows) => {
    const response = await request({ dimension });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ dimension, rows });
  });

  test('returns empty rows when Google has no data', async () => {
    fetchMock.mockResolvedValue(googleResponse(200, { responseAggregationType: 'byProperty' }));

    expect(await (await request()).json()).toEqual({ dimension: 'query', rows: [] });
  });

  test('fills missing numbers with 0', async () => {
    fetchMock.mockResolvedValue(googleResponse(200, { rows: [{ keys: ['x'] }] }));

    expect((await (await request()).json()).rows).toEqual([
      { key: 'x', clicks: 0, impressions: 0, ctr: 0, position: 0 },
    ]);
  });
});

describe('property', () => {
  test('uses the URL-prefix property from the website domain first', async () => {
    await request();

    expect(calledProperties()).toEqual(['https://example.com/']);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://searchconsole.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fexample.com%2F/searchAnalytics/query',
    );
  });

  test('falls back to the domain property when the URL property is not found', async () => {
    fetchMock.mockResolvedValueOnce(googleError(403, 'forbidden'));

    const response = await request();

    expect(response.status).toBe(200);
    expect(calledProperties()).toEqual(['https://example.com/', 'sc-domain:example.com']);
  });

  test('remembers the property that worked', async () => {
    fetchMock.mockResolvedValueOnce(googleError(404));
    await request();
    fetchMock.mockClear();

    await request({ dimension: 'page' });

    expect(calledProperties()).toEqual(['sc-domain:example.com']);
  });
});

describe('cache', () => {
  test('answers the same request from memory for an hour', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-01T10:00:00Z'), toFake: ['Date'] });

    try {
      await request();
      await request();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      vi.setSystemTime(new Date('2026-12-01T10:59:59Z'));
      await request();
      expect(fetchMock).toHaveBeenCalledTimes(1);

      vi.setSystemTime(new Date('2026-12-01T11:00:01Z'));
      await request();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test.each([
    ['dates', { startDate: '2026-11-02' }],
    ['dimension', { dimension: 'page' }],
    ['limit', { limit: 11 }],
  ])('keys on the %s', async (_name, params) => {
    await request();
    await request(params);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('keys on the website, so two websites never share an answer', async () => {
    vi.mocked(getEntity).mockResolvedValue({ userId: owner.id, teamId: null } as any);
    vi.mocked(fetchWebsite).mockResolvedValue({ domain: 'example.com' } as any);

    await request();
    await request({ websiteId: OTHER_WEBSITE_ID });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('keys on the property, so a changed domain is read again', async () => {
    await request();
    vi.mocked(fetchWebsite).mockResolvedValue({ domain: 'renamed.com' } as any);

    await request();

    expect(calledProperties()).toEqual(['https://example.com/', 'https://renamed.com/']);
  });

  test('keeps the answer apart when a domain changes and changes back', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      googleResponse(200, { rows: [{ keys: [String(url).includes('renamed') ? 'b' : 'a'] }] }),
    );
    const keys = async () => (await (await request()).json()).rows.map(row => row.key);

    expect(await keys()).toEqual(['a']);
    vi.mocked(fetchWebsite).mockResolvedValue({ domain: 'renamed.com' } as any);
    expect(await keys()).toEqual(['b']);
    vi.mocked(fetchWebsite).mockResolvedValue({ domain: 'example.com' } as any);
    expect(await keys()).toEqual(['a']);
  });

  test('does not keep a rate limit', async () => {
    fetchMock.mockResolvedValueOnce(googleError(429, 'rateLimitExceeded'));
    expect((await request()).status).toBe(429);

    expect((await request()).status).toBe(200);
  });

  test('does not keep a missing share, so sharing the property shows at once', async () => {
    fetchMock.mockResolvedValueOnce(googleError(403)).mockResolvedValueOnce(googleError(403));
    expect((await request()).status).toBe(403);

    expect((await request()).status).toBe(200);
  });
});

describe('errors', () => {
  async function expectError(response: Response, status: number, code: string) {
    const body = await response.json();

    expect(response.status).toBe(status);
    expect(body).toEqual({ error: { message: expect.any(String), code, status } });
  }

  test('501 not_configured when no credentials are set', async () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', undefined);

    await expectError(await request(), 501, 'not_configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('501 not_configured when the credentials are not a usable key', async () => {
    vi.stubEnv('GOOGLE_SEARCH_CONSOLE_CREDENTIALS', '{"client_email":"x@y.z"}');

    await expectError(await request(), 501, 'not_configured');
    expect(JWT).not.toHaveBeenCalled();
  });

  test('403 no_access when neither property is shared with the service account', async () => {
    fetchMock.mockImplementation(async () => googleError(403, 'forbidden'));

    await expectError(await request(), 403, 'no_access');
    expect(calledProperties()).toEqual(['https://example.com/', 'sc-domain:example.com']);
  });

  test('403 no_access when the website has no usable domain', async () => {
    vi.mocked(fetchWebsite).mockResolvedValue({ domain: '' } as any);

    await expectError(await request(), 403, 'no_access');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test.each([
    ['a 429', googleError(429)],
    ['a 403 rateLimitExceeded', googleError(403, 'rateLimitExceeded')],
    ['a 403 quotaExceeded', googleError(403, 'quotaExceeded')],
    ['RESOURCE_EXHAUSTED', googleError(403, undefined, 'RESOURCE_EXHAUSTED')],
  ])('429 rate_limited for %s, without trying the next property', async (_name, response) => {
    fetchMock.mockResolvedValueOnce(response);

    await expectError(await request(), 429, 'rate_limited');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('502 authentication when Google refuses the service account', async () => {
    getAccessTokenMock.mockRejectedValue(new Error(`invalid_grant for ${PRIVATE_KEY}`));

    await expectError(await request(), 502, 'authentication');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('502 authentication when Google rejects the token', async () => {
    fetchMock.mockResolvedValueOnce(googleError(401));

    await expectError(await request(), 502, 'authentication');
  });

  test.each([
    ['a 500', () => googleError(500)],
    ['a 400', () => googleError(400)],
    ['a body that is not JSON', () => new Response('<html>', { status: 200 })],
  ])('502 google_error for %s', async (_name, response) => {
    fetchMock.mockResolvedValueOnce(response());

    await expectError(await request(), 502, 'google_error');
  });

  test('502 google_error when Google cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));

    await expectError(await request(), 502, 'google_error');
  });

  test('500 when something else fails', async () => {
    vi.mocked(fetchWebsite).mockRejectedValue(new Error('database down'));

    await expectError(await request(), 500, 'server-error');
  });
});

describe('the key stays on the server', () => {
  const secrets = [PRIVATE_KEY, 'TOPSECRETKEYMATERIAL', 'KEYID0123456789', ACCESS_TOKEN];

  test('builds the Google client from the key without exposing it', async () => {
    const response = await request();

    expect(JWT).toHaveBeenCalledWith({
      email: CLIENT_EMAIL,
      key: PRIVATE_KEY,
      scopes: ['https://www.googleapis.com/auth/webmasters.readonly'],
    });
    const text = await response.text();
    for (const secret of secrets) {
      expect(text).not.toContain(secret);
    }
  });

  test.each([
    ['success', () => {}],
    [
      'token failure that quotes the key',
      () => getAccessTokenMock.mockRejectedValue(new Error(`bad key ${PRIVATE_KEY}`)),
    ],
    ['no access', () => fetchMock.mockImplementation(async () => googleError(403))],
    ['rate limit', () => fetchMock.mockResolvedValueOnce(googleError(429))],
    ['Google error', () => fetchMock.mockResolvedValueOnce(googleError(500))],
    [
      'network error that quotes the key',
      () => fetchMock.mockRejectedValueOnce(new Error(`socket ${PRIVATE_KEY} ${ACCESS_TOKEN}`)),
    ],
    [
      'unexpected error that quotes the key',
      () => vi.mocked(fetchWebsite).mockRejectedValue(new Error(`boom ${PRIVATE_KEY}`)),
    ],
    [
      'unusable credentials',
      () =>
        vi.stubEnv(
          'GOOGLE_SEARCH_CONSOLE_CREDENTIALS',
          JSON.stringify({ private_key: PRIVATE_KEY, private_key_id: 'KEYID0123456789' }),
        ),
    ],
  ])('on %s, neither the response nor the log holds the key or token', async (_name, setup) => {
    setup();

    const response = await request();
    const text = await response.text();
    const logged = output.join('\n');

    for (const secret of secrets) {
      expect(text).not.toContain(secret);
      expect(logged).not.toContain(secret);
    }
    expect(text).not.toContain(CLIENT_EMAIL);
  });
});
