import { beforeEach, expect, test, vi } from 'vitest';
import { ENTITY_TYPE } from '@/lib/constants';
import { getQueryFilters, parseRequest } from '@/lib/request';
import { canViewWebsite } from '@/permissions/website';
import { getBreakdown } from '@/queries/sql/breakdown/getBreakdown';
import { GET } from './route';

vi.mock('@/lib/request', () => ({
  parseRequest: vi.fn(),
  getQueryFilters: vi.fn(),
}));

// Use the real share permission logic, with the website check from src/permissions/website.ts.
vi.mock('@/permissions', async () => import('@/permissions/share'));

vi.mock('@/permissions/website', () => ({
  canViewWebsite: vi.fn(),
}));

vi.mock('@/queries/sql/breakdown/getBreakdown', () => ({
  getBreakdown: vi.fn(),
}));

const params = Promise.resolve({ websiteId: 'website-1' });
const startDate = new Date('2026-12-01T00:00:00Z');
const endDate = new Date('2026-12-02T00:00:00Z');
// The page's filters (here a browser) must reach both queries, not only the dates.
const filters = { startDate, endDate, browser: 'chrome' };

function mockAuth(auth: any) {
  vi.mocked(parseRequest).mockResolvedValue({ auth, query: {}, error: undefined } as any);
}

function getMap() {
  return GET(new Request('http://localhost/api/websites/website-1/map'), { params });
}

beforeEach(() => {
  vi.mocked(canViewWebsite).mockReset();
  vi.mocked(getBreakdown).mockReset();
  vi.mocked(getQueryFilters).mockResolvedValue(filters as any);
  vi.mocked(getBreakdown).mockImplementation(
    async (_id, { fields }) =>
      (fields.includes('city')
        ? [
            { country: 'GB', city: 'London', visitors: 3 },
            { country: 'GB', city: 'Nowhere Imaginary', visitors: 1 },
          ]
        : [{ country: 'GB', visitors: 4 }]) as any,
  );
});

test('a signed-in user without access to the website gets 401 and no data is read', async () => {
  vi.mocked(canViewWebsite).mockResolvedValue(false);
  mockAuth({ user: { id: 'user-2' } });

  const response = await getMap();

  expect(response.status).toBe(401);
  expect(canViewWebsite).toHaveBeenCalledWith({ user: { id: 'user-2' } }, 'website-1');
  expect(getBreakdown).not.toHaveBeenCalled();
});

test('a request with no sign-in gets 401', async () => {
  mockAuth({});

  expect((await getMap()).status).toBe(401);
  expect(getBreakdown).not.toHaveBeenCalled();
});

test('a share link without the breakdown section gets 401', async () => {
  mockAuth({
    shareToken: {
      shareType: ENTITY_TYPE.website,
      websiteId: 'website-1',
      parameters: { overview: true },
    },
  });

  expect((await getMap()).status).toBe(401);
  expect(getBreakdown).not.toHaveBeenCalled();
});

test('a share link for another website gets 401', async () => {
  mockAuth({
    shareToken: { shareType: ENTITY_TYPE.website, websiteId: 'website-2', parameters: {} },
  });

  expect((await getMap()).status).toBe(401);
  expect(getBreakdown).not.toHaveBeenCalled();
});

test('invalid parameters are refused before any check or read', async () => {
  vi.mocked(parseRequest).mockResolvedValue({
    error: () => new Response(null, { status: 400 }),
  } as any);

  expect((await getMap()).status).toBe(400);
  expect(canViewWebsite).not.toHaveBeenCalled();
  expect(getBreakdown).not.toHaveBeenCalled();
});

test('a user with access gets dots from the breakdown query by country and city', async () => {
  vi.mocked(canViewWebsite).mockResolvedValue(true);
  mockAuth({ user: { id: 'user-1' } });

  const response = await getMap();
  const body = await response.json();

  expect(response.status).toBe(200);
  expect(vi.mocked(getBreakdown).mock.calls).toEqual([
    ['website-1', { startDate, endDate, fields: ['country', 'city'] }, filters],
    ['website-1', { startDate, endDate, fields: ['country'] }, filters],
  ]);
  expect(body.visitors).toBe(4);
  expect(body.dots.map(({ type, city, visitors }) => [type, city, visitors])).toEqual([
    ['city', 'London', 3],
    ['country', null, 1],
  ]);
});
