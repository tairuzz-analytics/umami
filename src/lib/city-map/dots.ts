import { lookupCity, lookupCountry } from './lookup';

export const MAX_MAP_DOTS = 500;
const SAMPLE_PLACES = 3;

export interface CityVisitorsRow {
  country?: string | null;
  city?: string | null;
  visitors: number | string | bigint;
}

export interface CountryVisitorsRow {
  country?: string | null;
  visitors: number | string | bigint;
}

export interface MapDot {
  /** "city" sits on the city itself; "country" is drawn at the country's centre. */
  type: 'city' | 'country';
  country: string;
  /** The city name as Umami stored it; null on a country dot. */
  city: string | null;
  lat: number;
  lon: number;
  visitors: number;
  /** Country dots only: how many named places it holds that could not be drawn on their own. */
  places?: number;
  /** Country dots only: up to three of those place names, largest first. */
  sample?: string[];
}

export interface MapData {
  dots: MapDot[];
  /** Visitors in the range, including any that could not be placed. */
  visitors: number;
  /** Visitors with no known country, who are on no dot. */
  unplaced: number;
}

interface CountryGroup {
  visitors: number;
  places: { city: string; visitors: number }[];
}

function toCount(value: number | string | bigint) {
  const count = Number(value);

  return Number.isFinite(count) && count > 0 ? count : 0;
}

/**
 * Turns visitors by (country, city) and by country into map dots: one per city found in the
 * coordinates file, and one per country, at its centre, for everyone else there (cities not
 * found, no city recorded, rows past the query's row limit). Above `limit` dots, the smallest
 * cities are moved into their country's dot.
 */
export function buildMapDots(
  cityRows: CityVisitorsRow[],
  countryRows: CountryVisitorsRow[],
  limit = MAX_MAP_DOTS,
): MapData {
  const countryTotals = new Map<string, number>();
  let visitors = 0;
  let unplaced = 0;

  for (const row of countryRows) {
    const count = toCount(row.visitors);
    const country = row.country?.toUpperCase();

    visitors += count;

    if (!country || !lookupCountry(country)) {
      unplaced += count;
    } else {
      countryTotals.set(country, (countryTotals.get(country) ?? 0) + count);
    }
  }

  const cities: MapDot[] = [];
  const groups = new Map<string, CountryGroup>();
  const counted = new Map<string, number>();

  const addToGroup = (country: string, count: number, city?: string | null) => {
    if (count <= 0) return;

    let group = groups.get(country);

    if (!group) {
      group = { visitors: 0, places: [] };
      groups.set(country, group);
    }

    group.visitors += count;

    if (city) {
      group.places.push({ city, visitors: count });
    }
  };

  for (const row of cityRows) {
    const country = row.country?.toUpperCase();
    const count = toCount(row.visitors);

    if (!country || !lookupCountry(country) || count === 0) continue;

    counted.set(country, (counted.get(country) ?? 0) + count);

    const location = row.city ? lookupCity(country, row.city) : null;

    if (location?.exact) {
      cities.push({
        type: 'city',
        country,
        city: row.city,
        lat: location.lat,
        lon: location.lon,
        visitors: count,
      });
    } else {
      addToGroup(country, count, row.city);
    }
  }

  // The city query stops at its row limit; whatever it left out is still in the country total.
  for (const [country, total] of countryTotals) {
    addToGroup(country, total - (counted.get(country) ?? 0));
  }

  // The two queries are separate reads, so in live mode a visit can land between them.
  for (const [country, count] of counted) {
    visitors += Math.max(count - (countryTotals.get(country) ?? 0), 0);
  }

  cities.sort(
    (a, b) =>
      b.visitors - a.visitors || a.country.localeCompare(b.country) || a.city.localeCompare(b.city),
  );

  const maxDots = Math.max(limit, 0);

  while (cities.length && cities.length + groups.size > maxDots) {
    const smallest = cities.pop();

    addToGroup(smallest.country, smallest.visitors, smallest.city);
  }

  const countryDots: MapDot[] = [];

  for (const [country, group] of groups) {
    const centre = lookupCountry(country);
    const places = [...group.places].sort((a, b) => b.visitors - a.visitors);

    countryDots.push({
      type: 'country',
      country,
      city: null,
      lat: centre.lat,
      lon: centre.lon,
      visitors: group.visitors,
      places: places.length,
      sample: places.slice(0, SAMPLE_PLACES).map(({ city }) => city),
    });
  }

  countryDots.sort((a, b) => b.visitors - a.visitors || a.country.localeCompare(b.country));

  return { dots: [...cities, ...countryDots], visitors, unplaced };
}
