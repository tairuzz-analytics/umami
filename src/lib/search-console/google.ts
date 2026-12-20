import { JWT } from 'google-auth-library';
import type { SearchConsoleCredentials } from './credentials';

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const API_URL = 'https://searchconsole.googleapis.com/webmasters/v3/sites';
const REQUEST_TIMEOUT_MS = 20_000;

// Google reports quota problems as 403 on some paths; these reasons mean "slow down", not "no access".
const RATE_LIMIT_REASONS = new Set([
  'rateLimitExceeded',
  'userRateLimitExceeded',
  'quotaExceeded',
  'dailyLimitExceeded',
]);

export type SearchConsoleErrorCode =
  | 'not_configured'
  | 'no_access'
  | 'rate_limited'
  | 'authentication'
  | 'google_error';

/**
 * An error safe to return to the browser: a fixed message, never text from Google or the auth
 * library, which can echo request details.
 */
export class SearchConsoleApiError extends Error {
  readonly status: number;
  readonly code: SearchConsoleErrorCode;

  constructor(status: number, code: SearchConsoleErrorCode, message: string) {
    super(message);
    this.name = 'SearchConsoleApiError';
    this.status = status;
    this.code = code;
  }
}

export const errors = {
  notConfigured: () =>
    new SearchConsoleApiError(
      501,
      'not_configured',
      'Google Search Console is not configured on this server.',
    ),
  noAccess: () =>
    new SearchConsoleApiError(
      403,
      'no_access',
      'No Search Console property for this website is shared with the service account.',
    ),
  notAllowed: () =>
    new SearchConsoleApiError(403, 'no_access', 'Search Console is not enabled for this website.'),
  rateLimited: () =>
    new SearchConsoleApiError(429, 'rate_limited', 'Google Search Console rate limit reached.'),
  authentication: () =>
    new SearchConsoleApiError(
      502,
      'authentication',
      'Google rejected the Search Console service account.',
    ),
  google: () =>
    new SearchConsoleApiError(502, 'google_error', 'Google Search Console request failed.'),
};

export interface SearchAnalyticsRequest {
  startDate: string;
  endDate: string;
  dimensions: string[];
  rowLimit: number;
}

export interface SearchAnalyticsRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

let client: { credentials: SearchConsoleCredentials; jwt: JWT } | null = null;

function getClient(credentials: SearchConsoleCredentials) {
  // A rotated key replaces the client, so its cached token is dropped with it.
  if (
    !client ||
    client.credentials.clientEmail !== credentials.clientEmail ||
    client.credentials.privateKey !== credentials.privateKey
  ) {
    client = {
      credentials,
      jwt: new JWT({
        email: credentials.clientEmail,
        key: credentials.privateKey,
        scopes: [SCOPE],
      }),
    };
  }

  return client.jwt;
}

export function resetClient() {
  client = null;
}

export async function getAccessToken(credentials: SearchConsoleCredentials) {
  let token: string | null | undefined;

  try {
    ({ token } = await getClient(credentials).getAccessToken());
  } catch {
    // The library's error can carry the signed assertion; drop it.
    throw errors.authentication();
  }

  if (!token) {
    throw errors.authentication();
  }

  return token;
}

async function readGoogleError(response: Response) {
  try {
    const body = await response.json();

    return {
      status: body?.error?.status as string | undefined,
      reasons: (body?.error?.errors ?? []).map((e: { reason?: string }) => e?.reason),
    };
  } catch {
    return { status: undefined, reasons: [] };
  }
}

/** Maps a failed Google response to an error the page understands. */
export async function toApiError(response: Response) {
  const { status, reasons } = await readGoogleError(response);

  if (
    response.status === 429 ||
    status === 'RESOURCE_EXHAUSTED' ||
    reasons.some((reason: string) => RATE_LIMIT_REASONS.has(reason))
  ) {
    return errors.rateLimited();
  }

  if (response.status === 401) {
    return errors.authentication();
  }

  if (response.status === 403 || response.status === 404) {
    return errors.noAccess();
  }

  return errors.google();
}

/** Calls searchanalytics.query for one property. */
export async function querySearchAnalytics(
  property: string,
  body: SearchAnalyticsRequest,
  token: string,
): Promise<SearchAnalyticsRow[]> {
  let response: Response;

  try {
    response = await fetch(`${API_URL}/${encodeURIComponent(property)}/searchAnalytics/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw errors.google();
  }

  if (!response.ok) {
    throw await toApiError(response);
  }

  try {
    const data = await response.json();

    return Array.isArray(data?.rows) ? data.rows : [];
  } catch {
    throw errors.google();
  }
}
