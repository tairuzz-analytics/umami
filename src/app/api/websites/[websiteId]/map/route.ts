import { buildMapDots } from '@/lib/city-map/dots';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { json, unauthorized } from '@/lib/response';
import { canViewWebsiteSection } from '@/permissions';
import { getBreakdown } from '@/queries/sql/breakdown/getBreakdown';
import { mapQuerySchema } from './contract';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ websiteId: string }> },
) {
  const { auth, query, error } = await parseRequest(request, mapQuerySchema);
  if (error) return error();
  const { websiteId } = await params;
  // The map shows the same country and city rows as Breakdown, so shares follow its section.
  if (!(await canViewWebsiteSection(auth, websiteId, 'breakdown'))) return unauthorized();
  const filters = await getQueryFilters(query, websiteId);
  const { startDate, endDate } = filters;
  const [cities, countries] = await Promise.all([
    getBreakdown(websiteId, { startDate, endDate, fields: ['country', 'city'] }, filters),
    getBreakdown(websiteId, { startDate, endDate, fields: ['country'] }, filters),
  ]);
  return json(buildMapDots(cities as any[], countries as any[]));
}
