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
});
