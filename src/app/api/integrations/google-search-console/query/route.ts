import { fetchWebsite } from '@/lib/load';
import { parseRequest } from '@/lib/request';
import { json, serverError, unauthorized } from '@/lib/response';
import { isSearchConsoleConfigured, isWebsiteAllowed } from '@/lib/search-console/credentials';
import { errors, SearchConsoleApiError } from '@/lib/search-console/google';
import { getSearchConsoleData } from '@/lib/search-console/query';
import { searchConsoleQuerySchema } from '@/lib/search-console/schema';
import { canViewAuthenticatedWebsite } from '@/permissions';

function errorResponse({ status, code, message }: SearchConsoleApiError) {
  return Response.json({ error: { message, code, status } }, { status });
}

export async function GET(request: Request) {
  const { auth, query, error } = await parseRequest(request, searchConsoleQuerySchema);

  if (error) {
    return error();
  }

  const { websiteId, startDate, endDate, dimension, limit } = query;

  // Signed-in access only: a share link never reaches Google with our service account.
  if (!(await canViewAuthenticatedWebsite(auth, websiteId))) {
    return unauthorized();
  }

  // Before the cache and Google: the service account reads any property shared with it, and a
  // user can create a website with any domain.
  if (!isWebsiteAllowed(websiteId)) {
    return errorResponse(errors.notAllowed());
  }

  if (!isSearchConsoleConfigured()) {
    return errorResponse(errors.notConfigured());
  }

  try {
    const website = await fetchWebsite(websiteId);

    const data = await getSearchConsoleData({
      websiteId,
      domain: website?.domain,
      startDate,
      endDate,
      dimension,
      limit,
    });

    return json(data);
  } catch (e) {
    // Code and status only: errors from Google or the auth library can echo request details.
    if (e instanceof SearchConsoleApiError) {
      // eslint-disable-next-line no-console
      console.warn('Search Console query failed', { code: e.code, status: e.status });

      return errorResponse(e);
    }

    // eslint-disable-next-line no-console
    console.error('Search Console query failed', { name: (e as Error)?.name });

    return serverError();
  }
}
