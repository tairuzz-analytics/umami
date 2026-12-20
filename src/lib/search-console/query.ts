import { TtlCache } from './cache';
import { getCredentialsEnv, parseCredentials } from './credentials';
import {
  errors,
  getAccessToken,
  querySearchAnalytics,
  type SearchAnalyticsRow,
  SearchConsoleApiError,
} from './google';
import type { SearchConsoleDimension, SearchConsoleResponse } from './schema';

const CACHE_TTL_MS = 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 1000;

// Answers per (website, property, dates, dimension, limit), and the property each domain resolved
// to. Only successful answers are kept: a fixed share or a lifted rate limit shows on the next try.
const answers = new TtlCache<SearchConsoleResponse>(CACHE_TTL_MS, CACHE_MAX_ENTRIES);
const properties = new TtlCache<string>(CACHE_TTL_MS, CACHE_MAX_ENTRIES);

export function clearSearchConsoleCache() {
  answers.clear();
  properties.clear();
}

const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Reduces a website's domain as stored in Umami ("https://Example.com/path") to a hostname. */
export function normalizeDomain(domain?: string | null) {
  const host = (domain ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/\.$/, '');

  return HOSTNAME.test(host) ? host : null;
}

/** The URL-prefix property first, then the domain property. */
export function getPropertyCandidates(domain?: string | null) {
  const host = normalizeDomain(domain);

  return host ? [`https://${host}/`, `sc-domain:${host}`] : [];
}

function toRow(row: SearchAnalyticsRow) {
  return {
    key: String(row.keys?.[0] ?? ''),
    clicks: Number(row.clicks) || 0,
    impressions: Number(row.impressions) || 0,
    ctr: Number(row.ctr) || 0,
    position: Number(row.position) || 0,
  };
}

export interface SearchConsoleDataParams {
  websiteId: string;
  domain?: string | null;
  startDate: string;
  endDate: string;
  dimension: SearchConsoleDimension;
  limit: number;
}

function getAnswerKey(property: string, params: SearchConsoleDataParams) {
  const { websiteId, startDate, endDate, dimension, limit } = params;

  return JSON.stringify([websiteId, property, startDate, endDate, dimension, limit]);
}

/**
 * Reads Search Console for a website the caller has already been allowed to view.
 * Throws SearchConsoleApiError for every failure the page can show.
 */
export async function getSearchConsoleData(
  params: SearchConsoleDataParams,
): Promise<SearchConsoleResponse> {
  const credentials = parseCredentials(getCredentialsEnv());

  if (!credentials) {
    throw errors.notConfigured();
  }

  const candidates = getPropertyCandidates(params.domain);

  if (!candidates.length) {
    throw errors.noAccess();
  }

  const host = normalizeDomain(params.domain);
  const known = properties.get(host);

  if (known) {
    const cached = answers.get(getAnswerKey(known, params));

    if (cached) {
      return cached;
    }
  }

  const token = await getAccessToken(credentials);
  const request = {
    startDate: params.startDate,
    endDate: params.endDate,
    dimensions: [params.dimension],
    rowLimit: params.limit,
  };

  // Try the property that worked last time first, then the rest in order.
  const ordered = known ? [known, ...candidates.filter(c => c !== known)] : candidates;
  let lastError: SearchConsoleApiError = errors.noAccess();

  for (const property of ordered) {
    try {
      const rows = (await querySearchAnalytics(property, request, token)).map(toRow);

      if (params.dimension === 'date') {
        rows.sort((a, b) => a.key.localeCompare(b.key));
      }

      const answer = { dimension: params.dimension, rows };

      properties.set(host, property);
      answers.set(getAnswerKey(property, params), answer);

      return answer;
    } catch (error) {
      if (!(error instanceof SearchConsoleApiError) || error.code !== 'no_access') {
        throw error;
      }

      lastError = error;
    }
  }

  throw lastError;
}
