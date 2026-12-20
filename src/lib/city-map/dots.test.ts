import { describe, expect, test } from 'vitest';
import data from './cities.json';
import { buildMapDots, MAX_MAP_DOTS } from './dots';
import { lookupCity, lookupCountry } from './lookup';

const sum = (dots: { visitors: number }[]) => dots.reduce((total, dot) => total + dot.visitors, 0);

describe('buildMapDots', () => {
  test('puts a found city on the city and an unknown one at its country centre', () => {
    const { dots, visitors, unplaced } = buildMapDots(
      [
        { country: 'GB', city: 'London', visitors: 5 },
        { country: 'GB', city: 'Fillongley', visitors: 2 },
        { country: 'GB', city: 'Nowhere Imaginary', visitors: 1 },
      ],
      [{ country: 'GB', visitors: 8 }],
    );

    expect(dots).toEqual([
      { type: 'city', country: 'GB', city: 'London', visitors: 5, ...coords('GB', 'London') },
      {
        type: 'city',
        country: 'GB',
        city: 'Fillongley',
        visitors: 2,
        ...coords('GB', 'Fillongley'),
      },
      {
        type: 'country',
        country: 'GB',
        city: null,
        visitors: 1,
        places: 1,
        sample: ['Nowhere Imaginary'],
        ...centre('GB'),
      },
    ]);
    expect(visitors).toBe(8);
    expect(unplaced).toBe(0);
  });

  test('visitors the city query left out go to their country dot', () => {
    const { dots, visitors } = buildMapDots(
      [{ country: 'GB', city: 'London', visitors: '5' }],
      [
        { country: 'GB', visitors: '9' },
        { country: 'FR', visitors: 3n },
      ],
    );

    expect(dots.filter(dot => dot.type === 'country')).toEqual([
      expect.objectContaining({ country: 'GB', visitors: 4, places: 0, sample: [] }),
      expect.objectContaining({ country: 'FR', visitors: 3, places: 0 }),
    ]);
    expect(sum(dots)).toBe(12);
    expect(visitors).toBe(12);
  });

  test('visitors without a known country are counted but not drawn', () => {
    const { dots, visitors, unplaced } = buildMapDots(
      [
        { country: null, city: null, visitors: 2 },
        { country: 'ZZ', city: 'London', visitors: 1 },
        { country: 'GB', city: 'London', visitors: 4 },
      ],
      [
        { country: null, visitors: 2 },
        { country: 'ZZ', visitors: 1 },
        { country: 'GB', visitors: 4 },
      ],
    );

    expect(dots).toHaveLength(1);
    expect(visitors).toBe(7);
    expect(unplaced).toBe(3);
  });

  test('a visit that lands between the two queries is still counted', () => {
    const { dots, visitors } = buildMapDots(
      [
        { country: 'GB', city: 'London', visitors: 3 },
        { country: 'DE', city: 'Berlin', visitors: 1 },
      ],
      [{ country: 'GB', visitors: 3 }],
    );

    expect(dots.map(dot => dot.city)).toEqual(['London', 'Berlin']);
    expect(visitors).toBe(4);
  });

  test('keeps at most 500 dots, grouping the smallest cities into their country', () => {
    const cityRows = cityNames('GB', 450).map((city, i) => ({
      country: 'GB',
      city,
      visitors: 1000 - i,
    }));
    const usRows = cityNames('US', 150).map((city, i) => ({
      country: 'US',
      city,
      visitors: 100 - Math.floor(i / 2),
    }));
    const rows = [...cityRows, ...usRows];
    const total = sum(rows);
    const { dots, visitors } = buildMapDots(rows, [
      { country: 'GB', visitors: sum(cityRows) },
      { country: 'US', visitors: sum(usRows) },
    ]);
    const cityDots = dots.filter(dot => dot.type === 'city');
    const countryDots = dots.filter(dot => dot.type === 'country');

    expect(dots).toHaveLength(MAX_MAP_DOTS);
    expect(countryDots.map(dot => dot.country)).toEqual(['US']);
    expect(cityDots).toHaveLength(MAX_MAP_DOTS - 1);
    expect(sum(dots)).toBe(total);
    expect(visitors).toBe(total);
    // Every drawn city is at least as big as every grouped one.
    const smallestDrawn = Math.min(...cityDots.map(dot => dot.visitors));
    const grouped = usRows.filter(
      row => !cityDots.some(dot => dot.country === row.country && dot.city === row.city),
    );
    expect(grouped).toHaveLength(countryDots[0].places);
    expect(Math.max(...grouped.map(row => row.visitors))).toBeLessThanOrEqual(smallestDrawn);
    expect(countryDots[0].sample).toHaveLength(3);
  });

  test('no dots for no visitors', () => {
    expect(buildMapDots([], [])).toEqual({ dots: [], visitors: 0, unplaced: 0 });
  });
});

function coords(country: string, city: string) {
  const { lat, lon } = lookupCity(country, city);

  return { lat, lon };
}

function centre(country: string) {
  const { lat, lon } = lookupCountry(country);

  return { lat, lon };
}

/** Real place names from the coordinates file, so every one is found. */
function cityNames(country: string, count: number) {
  const names = PLACES[country].slice(0, count);

  expect(names).toHaveLength(count);
  expect(names.every(name => lookupCity(country, name)?.exact)).toBe(true);

  return names;
}

const PLACES: Record<string, string[]> = Object.fromEntries(
  ['GB', 'US'].map(country => [
    country,
    Object.keys((data as any).countries[country].cities).filter(name => /^[a-z]+$/.test(name)),
  ]),
);
