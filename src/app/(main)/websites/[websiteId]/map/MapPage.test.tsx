import { beforeEach, expect, test, vi } from 'vitest';
import type { MapData } from '@/lib/city-map/dots';
import { render, screen } from '@/test/render';
import { MapPage } from './MapPage';

const mocks = vi.hoisted(() => ({
  result: { data: undefined, isLoading: false, error: null } as {
    data?: MapData;
    isLoading: boolean;
    error: unknown;
  },
  live: [] as boolean[],
}));

vi.mock('./useCityMapQuery', () => ({
  useCityMapQuery: (_websiteId: string, live: boolean) => {
    mocks.live.push(live);
    return mocks.result;
  },
}));

// The controls need the website and its filters; the map's countries need a network fetch.
vi.mock('@/app/(main)/websites/[websiteId]/WebsiteControls', () => ({
  WebsiteControls: ({ allowDateFilter }: { allowDateFilter?: boolean }) => (
    <div data-test="controls" data-date-filter={String(allowDateFilter)} />
  ),
}));

vi.mock('react-simple-maps', async importOriginal => ({
  ...(await importOriginal<typeof import('react-simple-maps')>()),
  Geographies: () => null,
}));

beforeEach(() => {
  mocks.result = { data: undefined, isLoading: false, error: null };
  mocks.live = [];
});

test('renders the map with no data', () => {
  mocks.result.data = { dots: [], visitors: 0, unplaced: 0 };

  render(<MapPage websiteId="website-1" />);

  expect(screen.getByText('No data available.')).toBeInTheDocument();
  expect(screen.getByTestId('city-map')).toBeInTheDocument();
  expect(screen.queryAllByTestId(/^map-dot-/)).toHaveLength(0);
  expect(screen.getByRole('link', { name: 'GeoNames' })).toHaveAttribute(
    'href',
    'https://www.geonames.org/',
  );
  expect(screen.getByRole('link', { name: 'CC BY 4.0' })).toBeInTheDocument();
});

test('draws a filled dot per city and a hollow one per country centre', () => {
  mocks.result.data = {
    dots: [
      { type: 'city', country: 'GB', city: 'London', lat: 51.51, lon: -0.13, visitors: 5 },
      { type: 'city', country: 'GB', city: 'Fillongley', lat: 52.48, lon: -1.59, visitors: 2 },
      {
        type: 'country',
        country: 'GB',
        city: null,
        lat: 52.57,
        lon: -1.42,
        visitors: 1,
        places: 1,
        sample: ['Nowhere'],
      },
    ],
    visitors: 9,
    unplaced: 1,
  };

  render(<MapPage websiteId="website-1" />);

  expect(screen.queryByText('No data available.')).not.toBeInTheDocument();
  expect(screen.getAllByTestId('map-dot-city')).toHaveLength(2);
  const [countryDot] = screen.getAllByTestId('map-dot-country');
  expect(countryDot.querySelector('circle')).toHaveAttribute('fill', 'transparent');
  // A hollow country dot drawn over a city would take its hover, so cities are drawn last.
  const order = screen.getAllByTestId(/^map-dot-/).map(dot => dot.getAttribute('data-test'));
  expect(order).toEqual(['map-dot-country', 'map-dot-city', 'map-dot-city']);
  expect(screen.getByText(/1 visitor with no known country/)).toBeInTheDocument();
});

test('live mode asks for live data and hides the date filter', async () => {
  mocks.result.data = { dots: [], visitors: 0, unplaced: 0 };

  const { user } = render(<MapPage websiteId="website-1" />);

  expect(screen.getByTestId('controls')).toHaveAttribute('data-date-filter', 'true');
  expect(mocks.live.at(-1)).toBe(false);

  await user.click(screen.getByRole('button', { name: 'Live' }));

  expect(mocks.live.at(-1)).toBe(true);
  expect(screen.getByTestId('controls')).toHaveAttribute('data-date-filter', 'false');
  expect(screen.getByText('Last 30 minutes, updates every 30 seconds')).toBeInTheDocument();
});

test('shows an error instead of the map when the data call fails', () => {
  mocks.result.error = new Error('Unauthorized');

  render(<MapPage websiteId="website-1" />);

  expect(screen.queryByTestId('city-map')).not.toBeInTheDocument();
});
