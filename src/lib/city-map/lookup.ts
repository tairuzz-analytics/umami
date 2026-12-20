import data from './cities.json';
import { normalizeCityName } from './normalize';

export interface CityLocation {
  lat: number;
  lon: number;
  /** False when the city was not found and the country's centre is returned instead. */
  exact: boolean;
}

interface CountryEntry {
  centre: [number, number];
  cities: Record<string, [number, number]>;
}

const countries = (data as unknown as { countries: Record<string, CountryEntry> }).countries;

export const CITY_COORDINATES_ATTRIBUTION = (data as unknown as { attribution: string })
  .attribution;

function getCountry(country: string | null | undefined): CountryEntry | undefined {
  const code = country?.toUpperCase();

  return code && Object.hasOwn(countries, code) ? countries[code] : undefined;
}

/** The country's centre (population-weighted), or null for an unknown country code. */
export function lookupCountry(country: string | null | undefined): CityLocation | null {
  const entry = getCountry(country);

  return entry ? { lat: entry.centre[0], lon: entry.centre[1], exact: false } : null;
}

/**
 * Finds a city by ISO 3166-1 alpha-2 country code and name. A city that is not in the file
 * falls back to its country's centre (exact: false). Returns null only when the country is
 * unknown too.
 */
export function lookupCity(
  country: string | null | undefined,
  city: string | null | undefined,
): CityLocation | null {
  const entry = getCountry(country);

  if (!entry) {
    return null;
  }

  const key = city ? normalizeCityName(city) : '';

  if (key && Object.hasOwn(entry.cities, key)) {
    const [lat, lon] = entry.cities[key];

    return { lat, lon, exact: true };
  }

  return { lat: entry.centre[0], lon: entry.centre[1], exact: false };
}
