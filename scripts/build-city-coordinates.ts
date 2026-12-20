/**
 * Builds src/lib/city-map/cities.json, the (country, city) -> coordinates lookup behind the
 * website Map page, from GeoNames (https://www.geonames.org/, CC BY 4.0).
 *
 *   pnpm exec tsx scripts/build-city-coordinates.ts
 *
 * - Cities: every place in cities15000 (population 15,000 or more), plus every place in
 *   cities500 (population 500 or more) for the countries in DETAILED_COUNTRIES.
 * - Country centre: the population-weighted centre of the country's places in cities500, used
 *   for visitors whose city is not in the file.
 * - Names: each place's `name` and `asciiname` first, then its `alternatenames` (so "Cologne"
 *   finds Köln and "Seville" finds Sevilla). An alternate name never replaces a key set from a
 *   `name` or `asciiname`. An alternate name that is the name of any place in cities500 for the
 *   same country is skipped, so a small town not in the file still falls back to the country
 *   centre instead of a big city far away. Only capitalised names in plain Latin letters are
 *   kept (the city names Umami stores are English), and only from places of
 *   ALTERNATE_MIN_POPULATION or more, to keep the file small.
 * - Where two places in a country share a name within the same pass, the larger one wins.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { normalizeCityName } from '../src/lib/city-map/normalize';

const BASE_URL = 'https://download.geonames.org/export/dump';
const DETAILED_COUNTRIES = new Set(['GB']);
const OUTPUT = path.join(process.cwd(), 'src', 'lib', 'city-map', 'cities.json');
const DECIMALS = 2;
const ALTERNATE_MIN_POPULATION = 100_000;

interface Place {
  name: string;
  asciiName: string;
  alternateNames: string[];
  lat: number;
  lon: number;
  country: string;
  population: number;
}

async function download(file: string): Promise<Buffer> {
  const url = `${BASE_URL}/${file}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

/** Reads one stored or deflated entry from a zip archive, using its central directory. */
function unzipEntry(zip: Buffer, entryName: string): string {
  let end = zip.length - 22;

  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) {
    end--;
  }

  if (end < 0) {
    throw new Error('Not a zip file');
  }

  const count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);

  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('Corrupt zip central directory');
    }

    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength);

    if (name === entryName) {
      const dataStart =
        localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
      const data = zip.subarray(dataStart, dataStart + compressedSize);

      if (method === 0) return data.toString('utf8');
      if (method === 8) return inflateRawSync(data).toString('utf8');

      throw new Error(`Unsupported zip compression method ${method}`);
    }

    offset += 46 + nameLength + extraLength + commentLength;
  }

  throw new Error(`${entryName} not found in zip`);
}

async function loadPlaces(dump: string): Promise<Place[]> {
  const text = unzipEntry(await download(`${dump}.zip`), `${dump}.txt`);

  return text
    .split('\n')
    .filter(Boolean)
    .map(line => {
      // https://download.geonames.org/export/dump/readme.txt, "geoname" table columns.
      const columns = line.split('\t');

      return {
        name: columns[1],
        asciiName: columns[2],
        alternateNames: columns[3] ? columns[3].split(',') : [],
        lat: Number(columns[4]),
        lon: Number(columns[5]),
        country: columns[8],
        population: Number(columns[14]) || 0,
      };
    })
    .filter(
      place =>
        /^[A-Z]{2}$/.test(place.country) &&
        Number.isFinite(place.lat) &&
        Number.isFinite(place.lon),
    );
}

function round(value: number) {
  const factor = 10 ** DECIMALS;

  return Math.round(value * factor) / factor;
}

/** Population-weighted mean on the sphere, so countries across the 180th meridian work. */
function weightedCentre(places: Place[]): [number, number] {
  let x = 0;
  let y = 0;
  let z = 0;

  for (const { lat, lon, population } of places) {
    const weight = Math.max(population, 1);
    const phi = (lat * Math.PI) / 180;
    const lambda = (lon * Math.PI) / 180;

    x += weight * Math.cos(phi) * Math.cos(lambda);
    y += weight * Math.cos(phi) * Math.sin(lambda);
    z += weight * Math.sin(phi);
  }

  const lat = (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI;
  const lon = (Math.atan2(y, x) * 180) / Math.PI;

  return [round(lat), round(lon)];
}

/**
 * Alternate names worth a key: capitalised words in plain Latin letters ("Cologne", "New York",
 * "Kolin nad Rynem"). This drops codes ("LON"), names with digits, other scripts and most
 * transliterations, which English city names never need.
 */
const ALTERNATE_NAME = /^[A-Z][a-z]+([ -][A-Z]?[a-z]+)*$/;

function alternateKeys(place: Place): string[] {
  if (place.population < ALTERNATE_MIN_POPULATION) {
    return [];
  }

  return place.alternateNames.filter(name => ALTERNATE_NAME.test(name)).map(normalizeCityName);
}

function groupByCountry(places: Place[]) {
  const groups = new Map<string, Place[]>();

  for (const place of places) {
    const group = groups.get(place.country);

    if (group) {
      group.push(place);
    } else {
      groups.set(place.country, [place]);
    }
  }

  return groups;
}

async function main() {
  const [large, small] = await Promise.all([loadPlaces('cities15000'), loadPlaces('cities500')]);
  const largeByCountry = groupByCountry(large);
  const smallByCountry = groupByCountry(small);
  const countries: Record<string, { centre: [number, number]; cities: Record<string, number[]> }> =
    {};
  let cityCount = 0;

  for (const country of [...smallByCountry.keys()].sort()) {
    const places = DETAILED_COUNTRIES.has(country)
      ? smallByCountry.get(country)
      : (largeByCountry.get(country) ?? []);
    const byPopulation = [...places].sort((a, b) => b.population - a.population);
    const keyed: Record<string, number[]> = {};

    const add = (key: string, place: Place) => {
      if (key && !Object.hasOwn(keyed, key)) {
        keyed[key] = [round(place.lat), round(place.lon)];
      }
    };

    for (const place of byPopulation) {
      for (const name of [place.name, place.asciiName]) {
        add(normalizeCityName(name ?? ''), place);
      }
    }

    // An alternate name that is also the name of a smaller place in the country (Clermont for
    // Clermont-Ferrand) would put that place's visitors at the big city, so it is skipped.
    const smallNames = new Set(
      smallByCountry
        .get(country)
        .flatMap(place => [place.name, place.asciiName].map(name => normalizeCityName(name ?? ''))),
    );

    for (const place of byPopulation) {
      for (const key of alternateKeys(place)) {
        if (!smallNames.has(key)) {
          add(key, place);
        }
      }
    }

    const cities: Record<string, number[]> = {};

    for (const key of Object.keys(keyed).sort()) {
      cities[key] = keyed[key];
    }

    cityCount += Object.keys(cities).length;
    countries[country] = { centre: weightedCentre(smallByCountry.get(country)), cities };
  }

  const output = {
    attribution:
      'City coordinates from GeoNames (https://www.geonames.org/), licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).',
    sources: ['cities15000', `cities500 (${[...DETAILED_COUNTRIES].join(', ')})`],
    countries,
  };
  const json = `${JSON.stringify(output)}\n`;

  await writeFile(OUTPUT, json);

  console.log(
    `Wrote ${path.relative(process.cwd(), OUTPUT)}: ${Object.keys(countries).length} countries, ` +
      `${cityCount} city names, ${(Buffer.byteLength(json) / 1024).toFixed(0)} KB`,
  );
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
