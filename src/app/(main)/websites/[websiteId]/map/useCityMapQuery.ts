import { keepPreviousData } from '@tanstack/react-query';
import { useApi, useFilterParameters } from '@/components/hooks';
import { useAnalyticsQuery } from '@/components/hooks/queries/useAnalyticsQuery';
import { serializeAnalyticsQuery } from '@/lib/analytics-query';
import type { MapData } from '@/lib/city-map/dots';
import { REALTIME_RANGE } from '@/lib/constants';

export const LIVE_REFRESH_MS = 30_000;
const LIVE_RANGE_MS = REALTIME_RANGE * 60_000;

/** Map dots for the page's date range, or for the last 30 minutes, refreshed, when live. */
export function useCityMapQuery(websiteId: string, live: boolean) {
  const { get, useQuery } = useApi();
  const filters = useFilterParameters({ includePagination: false });

  const rangeQuery = useAnalyticsQuery<MapData>(
    'map',
    { websiteId },
    { enabled: !!websiteId && !live, placeholderData: keepPreviousData },
  );

  const liveQuery = useQuery<MapData>({
    queryKey: ['websites:map', { websiteId, live: true, ...filters }],
    queryFn: () => {
      const endAt = Date.now();

      return get(
        `/websites/${websiteId}/map`,
        serializeAnalyticsQuery({ ...filters, startAt: endAt - LIVE_RANGE_MS, endAt }),
      );
    },
    enabled: !!websiteId && live,
    refetchInterval: live ? LIVE_REFRESH_MS : false,
    placeholderData: keepPreviousData,
  });

  return live ? liveQuery : rangeQuery;
}
