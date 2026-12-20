import { searchConsoleQuerySchema, searchConsoleResponseSchema } from '@/lib/search-console/schema';
import { defineOperation } from '@/openapi/operation';
import {
  apiErrorSchema,
  badRequestResponse,
  jsonResponse,
  unauthorizedResponse,
} from '@/openapi/schemas';

function searchConsoleError(status: number, code: string, description: string) {
  return {
    description,
    content: {
      'application/json': {
        schema: apiErrorSchema,
        example: { error: { message: description, code, status } },
      },
    },
  };
}

const getSearchConsoleQueryOperation = defineOperation({
  method: 'get',
  path: '/api/integrations/google-search-console/query',
  audience: 'internal',
  auth: 'bearer',
  operation: {
    operationId: 'getGoogleSearchConsoleQuery',
    summary: 'Get Google Search Console data for a website',
    description:
      'Reads clicks, impressions, CTR and position from Google Search Console for the website domain, grouped by one dimension. Self-hosted, using the service account in GOOGLE_SEARCH_CONSOLE_CREDENTIALS.',
    tags: ['Websites'],
    requestParams: {
      query: searchConsoleQuerySchema,
    },
    responses: {
      '200': jsonResponse(searchConsoleResponseSchema, 'Search Console rows.'),
      '400': badRequestResponse,
      '401': unauthorizedResponse,
      '403': searchConsoleError(
        403,
        'no_access',
        'No Search Console property for this website is shared with the service account.',
      ),
      '429': searchConsoleError(429, 'rate_limited', 'Google Search Console rate limit reached.'),
      '501': searchConsoleError(
        501,
        'not_configured',
        'Google Search Console is not configured on this server.',
      ),
      '502': searchConsoleError(502, 'google_error', 'Google Search Console request failed.'),
    },
  },
});

export const operations = [getSearchConsoleQueryOperation] as const;
