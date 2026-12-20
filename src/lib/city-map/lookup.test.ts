import { describe, expect, test } from 'vitest';
import { lookupCity, lookupCountry } from './lookup';
import { normalizeCityName } from './normalize';

describe('lookupCity', () => {
  test.each([
    ['London', 51.51, -0.13],
    ['Manchester', 53.48, -2.24],
    ['Fillongley', 52.48, -1.59],
  ])('finds %s, GB', (city, lat, lon) => {
    expect(lookupCity('GB', city)).toEqual({ lat, lon, exact: true });
  });

  // City names as Vercel's x-vercel-ip-city header sends them, URL-decoded.
  test.each([
    ['US', 'New York', 40.71, -74.01],
    ['DE', 'Cologne', 50.93, 6.95],
    ['ES', 'Seville', 37.38, -5.97],
    ['GB', 'St Albans', 51.75, -0.33],
    ['GB', 'Saint Albans', 51.75, -0.33],
    ['GB', 'London', 51.51, -0.13],
    ['GB', 'Manchester', 53.48, -2.24],
    ['DE', 'Munich', 48.14, 11.58],
    ['PT', 'Lisbon', 38.73, -9.15],
  ])('finds the header name %s %s', (country, city, lat, lon) => {
    expect(lookupCity(country, city)).toEqual({ lat, lon, exact: true });
  });

  test('an alternate name never replaces a place name', () => {
    // "Waterloo" is an alternate name of Austin, Texas, and the name of Waterloo, Iowa.
    expect(lookupCity('US', 'Waterloo')).toEqual({ lat: 42.49, lon: -92.34, exact: true });
    expect(lookupCity('US', 'Austin')).toEqual({ lat: 30.27, lon: -97.74, exact: true });
  });

  // English names GeoNames lists only as alternate names of the city.
  test.each([
    ['US', 'New York', 40.71, -74.01],
    ['DE', 'Cologne', 50.93, 6.95],
    ['ES', 'Seville', 37.38, -5.97],
    ['IT', 'Florence', 43.78, 11.25],
    ['IT', 'Naples', 40.85, 14.27],
    ['IT', 'Turin', 45.07, 7.69],
    ['DE', 'Nuremberg', 49.45, 11.08],
    ['DE', 'Hanover', 52.37, 9.73],
    ['PL', 'Warsaw', 52.23, 21.01],
    ['RU', 'St Petersburg', 59.94, 30.31],
    ['AT', 'Vienna', 48.21, 16.37],
    ['BE', 'Antwerp', 51.22, 4.4],
    ['DK', 'Copenhagen', 55.68, 12.57],
    ['CZ', 'Prague', 50.09, 14.42],
    ['IT', 'Venice', 45.44, 12.33],
    ['IT', 'Milan', 45.46, 9.19],
    ['MX', 'Mexico City', 19.43, -99.13],
  ])('finds the English name %s %s', (country, city, lat, lon) => {
    expect(lookupCity(country, city)).toEqual({ lat, lon, exact: true });
  });

  // Small towns not in the file whose name is also an alternate name of a big city far away.
  test.each([
    ['FR', 'Clermont'],
    ['DE', 'Aken'],
    ['US', 'Forest City'],
  ])('a small town %s %s is not placed at a big city that shares its name', (country, city) => {
    expect(lookupCity(country, city)).toEqual(lookupCountry(country));
  });

  test('saint and st find the same place, whichever GeoNames uses', () => {
    // GeoNames writes "Saint Paul" (US) but "St Albans" (GB).
    expect(lookupCity('US', 'St Paul')).toEqual({ lat: 44.94, lon: -93.09, exact: true });
    expect(lookupCity('US', 'St. Paul')).toEqual(lookupCity('US', 'Saint Paul'));
  });

  test('ignores case, accents and punctuation', () => {
    expect(lookupCity('gb', 'stoke-on-trent')).toEqual(lookupCity('GB', 'Stoke on Trent'));
    expect(lookupCity('gb', 'stoke-on-trent')?.exact).toBe(true);
    expect(lookupCity('BR', 'Sao Paulo')).toEqual(lookupCity('BR', 'São Paulo'));
    expect(lookupCity('BR', 'Sao Paulo')?.exact).toBe(true);
  });

  test('looks a city up in its own country only', () => {
    // There is a Manchester in the US too, far from the English one.
    expect(lookupCity('US', 'Manchester')?.lon).toBeLessThan(-60);
  });

  test('an unknown city falls back to its country centre', () => {
    const location = lookupCity('GB', 'Nowhere-on-Sea Imaginary');

    expect(location).toEqual({ ...lookupCountry('GB'), exact: false });
    // The centre of Great Britain's population lies in England.
    expect(location.lat).toBeGreaterThan(51);
    expect(location.lat).toBeLessThan(54);
    expect(location.lon).toBeGreaterThan(-3);
    expect(location.lon).toBeLessThan(0);
  });

  test('a missing city falls back to its country centre', () => {
    expect(lookupCity('FR', null)).toEqual(lookupCountry('FR'));
    expect(lookupCity('FR', '')).toEqual(lookupCountry('FR'));
  });

  test('an unknown country gives no location', () => {
    expect(lookupCity('ZZ', 'London')).toBeNull();
    expect(lookupCity(null, 'London')).toBeNull();
    expect(lookupCity('constructor', 'London')).toBeNull();
  });

  test('object keys are not cities', () => {
    expect(lookupCity('GB', 'constructor')?.exact).toBe(false);
    expect(lookupCity('GB', '__proto__')?.exact).toBe(false);
  });
});

describe('normalizeCityName', () => {
  test('folds names to one key', () => {
    expect(normalizeCityName('  Düsseldorf ')).toBe('dusseldorf');
    expect(normalizeCityName("King's Lynn")).toBe('king s lynn');
    expect(normalizeCityName('St. Albans')).toBe('st albans');
  });

  test('writes the word saint as st', () => {
    expect(normalizeCityName('Saint Albans')).toBe('st albans');
    expect(normalizeCityName('Saint-Étienne')).toBe('st etienne');
    expect(normalizeCityName('Saintes')).toBe('saintes');
    expect(normalizeCityName('Port Saint Lucie')).toBe('port st lucie');
  });
});
