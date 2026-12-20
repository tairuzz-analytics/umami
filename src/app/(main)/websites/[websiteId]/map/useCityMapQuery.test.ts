import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useCityMapQuery } from './useCityMapQuery';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  liveQuery: vi.fn((options: any) => ({ kind: 'live', options })),
  rangeQuery: vi.fn((_type: string, _params: any, options: any) => ({ kind: 'range', options })),
}));

vi.mock('@/components/hooks', () => ({
  useApi: () => ({ get: mocks.get, useQuery: mocks.liveQuery }),
  useFilterParameters: () => ({ country: 'eq.GB' }),
}));

vi.mock('@/components/hooks/queries/useAnalyticsQuery', () => ({
  useAnalyticsQuery: mocks.rangeQuery,
}));

const now = new Date('2026-12-20T12:00:00Z').getTime();

beforeEach(() => {
  vi.useFakeTimers({ now });
  mocks.get.mockReset();
  mocks.liveQuery.mockClear();
  mocks.rangeQuery.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

test('live mode refreshes every 30 seconds over the last 30 minutes', async () => {
  const { result } = renderHook(() => useCityMapQuery('website-1', true));
  const options = mocks.liveQuery.mock.lastCall[0];

  expect(result.current).toMatchObject({ kind: 'live' });
  expect(options.enabled).toBe(true);
  expect(options.refetchInterval).toBe(30_000);
  expect(mocks.rangeQuery.mock.lastCall[2].enabled).toBe(false);

  await options.queryFn();

  expect(mocks.get).toHaveBeenCalledWith('/websites/website-1/map', {
    country: 'eq.GB',
    startAt: now - 30 * 60_000,
    endAt: now,
  });
});

test('date-range mode reads the page range and does not refresh', () => {
  const { result } = renderHook(() => useCityMapQuery('website-1', false));
  const [type, params, options] = mocks.rangeQuery.mock.lastCall;

  expect(result.current).toMatchObject({ kind: 'range' });
  expect([type, params]).toEqual(['map', { websiteId: 'website-1' }]);
  expect(options.enabled).toBe(true);
  expect(options.refetchInterval).toBeUndefined();
  expect(mocks.liveQuery.mock.lastCall[0].enabled).toBe(false);
  expect(mocks.liveQuery.mock.lastCall[0].refetchInterval).toBe(false);
});
